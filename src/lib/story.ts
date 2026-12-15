import { generateJson, hasAi, type AiSource } from './ai';
import { writeWithEngine } from './storyEngine';
import type { Settings } from './settings';
import {
  ACTIONS, BACKGROUNDS, CRITTERS, EFFECTS, MOODS, languageName,
  type PuppetRequest, type Story, type StoryBeat, type StoryCharacter, type StoryScene,
} from './types';

/** The channel's storytellers. They present every puppet show and narrate the story to the children. */
export const HOSTS: StoryCharacter[] = [
  { id: 'mia', name: 'Mia', look: 'Mia, a 6-year-old Indian girl with black pigtails and a yellow dress', voice: { pitch: 1.35, rate: 1.0 }, color: '#FFD60A' },
  { id: 'arjun', name: 'Arjun', look: 'Arjun, a 7-year-old Indian boy with spiky black hair, blue T-shirt, red shorts', voice: { pitch: 1.12, rate: 1.03 }, color: '#3A86FF' },
];
const HOST_IDS = new Set(HOSTS.map((h) => h.id));
const HOST_ACTIONS = ['idle', 'wave', 'hop', 'dance', 'think', 'surprised', 'sad', 'scared'];

/** Spoken words per minute at a calm storytelling pace for children. */
const WORDS_PER_MIN = 130;

/** Long shows are made of several linked stories (one AI call each), ~5 minutes apiece. */
export function planParts(minutes: number): number[] {
  if (minutes <= 5) return [minutes];
  const parts = Math.round(minutes / 5);
  return Array.from({ length: parts }, () => minutes / parts);
}

function puppetPrompt(req: PuppetRequest, part: number, parts: number, minutes: number, previous: string[]) {
  const words = Math.round(minutes * WORDS_PER_MIN);
  const beats = Math.max(14, Math.round(minutes * 11));
  const hosts = req.useHosts;
  const custom = req.customCharacters.map((c, i) => `- id "custom${i + 1}": ${c.name} (the creator's own character, must act in the story)`).join('\n');
  const role = hosts
    ? `This is a PUPPET SHOW for children aged 3-8, presented by two puppet storytellers who stand in front of the stage:
- id "mia": Mia, a cheerful 6-year-old Indian girl.
- id "arjun": Arjun, her curious 7-year-old friend.
Mia and Arjun TELL the story to the children watching: they narrate ("Once upon a time…"), ask the children questions ("Can you guess what happened next?"), react ("Oh no!") and explain the lesson. Use speaker "mia" or "arjun" for ALL narration — never "narrator". They take turns.
The story itself is acted on the puppet stage by OTHER characters (animals, children, creatures) who speak their own lines.
${part === 0 ? '- Start with Mia and Arjun greeting the children warmly and introducing today\'s story.' : `- This is story ${part + 1} of ${parts} in one long show. Start with Mia and Arjun linking from the previous story ("That was fun! Now let us hear another story…").`}
${part === parts - 1 ? '- End with Mia and Arjun recapping the lesson in one simple sentence and saying a happy goodbye to the children.' : '- End this story with Mia and Arjun saying what we learned. Do NOT say goodbye yet; more stories follow.'}
- Host actions may only be: ${HOST_ACTIONS.join(', ')}.`
    : 'This is an animated puppet story for children aged 3-8. A "narrator" tells the story; characters speak their own lines.';
  return `You write scripts for a children's YouTube puppet show. Write ${parts > 1 ? `story ${part + 1} of ${parts}` : 'the script'} for this idea from the creator:
"${req.idea}"

${role}

Rules:
- The story MUST be about the creator's idea above: use exactly the animals, people, places and events it mentions.
- Clear beginning, a small problem, and a warm ending with one gentle lesson. Kind, safe, simple words. No scary violence, no brands.
- About ${words} spoken words in total, about ${beats} beats, ${Math.max(2, Math.round(minutes))} to ${Math.max(3, Math.round(minutes * 1.5))} scenes.
- Every beat is ONE line (1-3 short sentences) spoken by one character id${hosts ? '' : ' or "narrator"'}.
- Language of all spoken text: ${languageName(req.language)}.
- Give every story character a distinct voice: pitch 0.6-1.8 (big animals low, small animals and children high), rate 0.85-1.15.
- background is one of: ${BACKGROUNDS.join(', ')} (pick what matches the place in the idea).
- actions map character ids to one of: ${ACTIONS.join(', ')}. Use "walk_in" when a story character first arrives, "walk_out" when leaving, and expressive actions that match the line.
- effect is one of: ${EFFECTS.join(', ')} (e.g. "rain" when it rains, "stars" for magic, "confetti" for celebrations).
- music is one of: ${MOODS.join(', ')}.
- For each story character give "look": a short visual description for a cartoon puppet picture, and "builtin": the closest of ${CRITTERS.join(', ')} or "none" for people.
${custom ? `- Characters that must act in the story:\n${custom}` : ''}
- Invent 2 to 4 story characters with friendly names.
${previous.length ? `- Must be clearly different from these earlier stories: ${previous.map((t) => `"${t}"`).join(', ')}.` : ''}
- title: catchy, max 60 characters, one emoji. description: 2 friendly sentences plus 4-6 hashtags. tags: 8-12 search keywords.

Return ONLY JSON in this exact shape:
{"title":"","description":"","tags":[""],"music":"happy",
 "characters":[{"id":"","name":"","look":"","builtin":"","color":"#RRGGBB","voice":{"pitch":1.0,"rate":1.0}}],
 "scenes":[{"background":"park","title":"short scene title","beats":[{"speaker":"${hosts ? 'mia' : 'narrator'}","text":"","actions":{"id":"walk_in"},"effect":"none"}]}]}`;
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === 'number' && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);

/** Never trust AI output blindly: keep only values the renderer understands. */
export function sanitize(raw: any, req: PuppetRequest): Story {
  const chars: StoryCharacter[] = [];
  const seen = new Set<string>();
  const add = (c: StoryCharacter) => { if (!seen.has(c.id)) { seen.add(c.id); chars.push(c); } };
  if (req.useHosts) HOSTS.forEach((c) => add({ ...c }));
  req.customCharacters.forEach((c, i) => add({ id: `custom${i + 1}`, name: c.name, look: c.name, image: c.image, voice: { pitch: 1.1, rate: 1 } }));
  for (const c of Array.isArray(raw?.characters) ? raw.characters : []) {
    const id = String(c?.id ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!id || id === 'narrator' || seen.has(id)) continue;
    if (chars.length >= 8) continue;
    add({
      id,
      name: String(c?.name ?? id).slice(0, 24),
      look: String(c?.look ?? c?.name ?? id).slice(0, 200),
      builtin: String(c?.builtin ?? '') === 'none' ? undefined : pick(c?.builtin, CRITTERS, 'bear'),
      color: /^#[0-9a-f]{6}$/i.test(c?.color ?? '') ? c.color : '#F4A261',
      voice: { pitch: clamp(c?.voice?.pitch, 0.5, 2, 1), rate: clamp(c?.voice?.rate, 0.7, 1.3, 1) },
    });
  }
  const ids = new Set(chars.map((c) => c.id));
  let turn = 0;
  const scenes: StoryScene[] = (Array.isArray(raw?.scenes) ? raw.scenes : []).slice(0, 16).map((s: any) => ({
    background: pick(s?.background, BACKGROUNDS, 'park'),
    title: s?.title ? String(s.title).slice(0, 40) : undefined,
    beats: (Array.isArray(s?.beats) ? s.beats : []).slice(0, 60).map((b: any): StoryBeat => {
      const actions: Record<string, string> = {};
      for (const [k, v] of Object.entries(b?.actions ?? {})) {
        if (!ids.has(k)) continue;
        actions[k] = HOST_IDS.has(k) && req.useHosts ? pick(v, HOST_ACTIONS as any, 'idle') : pick(v, ACTIONS, 'idle');
      }
      let speaker = ids.has(b?.speaker) ? String(b.speaker) : 'narrator';
      if (speaker === 'narrator' && req.useHosts) speaker = HOSTS[turn++ % 2].id;   // hosts tell the story
      return { speaker, text: String(b?.text ?? '').trim().slice(0, 320), actions, effect: pick(b?.effect, EFFECTS, 'none') };
    }).filter((b: StoryBeat) => b.text.length > 0),
  })).filter((s: StoryScene) => s.beats.length > 0);
  if (!scenes.length) throw new Error('The AI returned an empty story.');
  return {
    title: String(raw?.title ?? req.idea).slice(0, 90),
    description: String(raw?.description ?? '').slice(0, 4000),
    tags: (Array.isArray(raw?.tags) ? raw.tags : []).map(String).slice(0, 15),
    music: pick(raw?.music, MOODS, 'happy'),
    characters: chars,
    scenes,
  };
}

/** Joins the stories of a long show into one, keeping every character once. */
function merge(parts: Story[], req: PuppetRequest): Story {
  if (parts.length === 1) return parts[0];
  const chars: StoryCharacter[] = [];
  const idMap: Record<string, string>[] = [];
  parts.forEach((p, i) => {
    const map: Record<string, string> = {};
    for (const c of p.characters) {
      const existing = chars.find((x) => x.id === c.id);
      if (existing && (HOST_IDS.has(c.id) || c.id.startsWith('custom') || existing.name === c.name)) { map[c.id] = c.id; continue; }
      const id = existing ? `${c.id}_${i + 1}` : c.id;
      map[c.id] = id;
      chars.push({ ...c, id });
    }
    idMap.push(map);
  });
  const scenes = parts.flatMap((p, i) => p.scenes.map((s, k) => ({
    ...s,
    title: k === 0 ? `${i + 1}. ${p.title.split(' | ')[0].replace(/[^\p{L}\p{N}\s'!?,.-]/gu, '').trim()}`.slice(0, 40) : s.title,
    beats: s.beats.map((b) => ({
      ...b,
      speaker: idMap[i][b.speaker] ?? b.speaker,
      actions: Object.fromEntries(Object.entries(b.actions).map(([k, v]) => [idMap[i][k] ?? k, v])),
    })),
  })));
  const name = req.useHosts ? 'Mia & Arjun Story Time' : 'Story Time';
  return {
    title: `${parts[0].title.split(' | ')[0]} + ${parts.length - 1} more | ${name}`.slice(0, 90),
    description: `${parts.map((p, i) => `${i + 1}. ${p.title}`).join('\n')}\n\n${parts[0].description}`,
    tags: Array.from(new Set(parts.flatMap((p) => p.tags))).slice(0, 15),
    music: parts[0].music,
    characters: chars,
    scenes,
  };
}

/**
 * Writes a whole puppet show. The built-in story engine writes it on the phone (free, no internet).
 * If the creator added their own Gemini key or a server, that AI is tried first.
 */
export async function writePuppetShow(req: PuppetRequest, s: Settings, onStep: (label: string) => void): Promise<{ story: Story; sources: (AiSource | 'engine')[] }> {
  const lengths = planParts(req.minutes);
  const stories: Story[] = [];
  const plots: string[] = [];
  const sources: (AiSource | 'engine')[] = [];
  const useAi = hasAi(s);
  for (let i = 0; i < lengths.length; i++) {
    onStep(lengths.length > 1 ? `Writing story ${i + 1} of ${lengths.length}…` : 'Writing the story…');
    if (useAi) {
      try {
        const { data, source } = await generateJson(puppetPrompt(req, i, lengths.length, lengths[i], stories.map((x) => x.title)), s);
        stories.push(sanitize(data, req));
        sources.push(source);
        continue;
      } catch { /* fall through to the engine */ }
    }
    const st = writeWithEngine(req, i, lengths.length, lengths[i], plots as any);
    plots.push(st.plot);
    stories.push(st);
    sources.push('engine');
  }
  return { story: merge(stories, req), sources };
}
