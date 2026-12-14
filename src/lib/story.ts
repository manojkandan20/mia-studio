import { ACTIONS, BACKGROUNDS, CRITTERS, EFFECTS, MOODS, type CreateRequest, type Story, type StoryCharacter } from './types';
import type { Settings } from './settings';

export const MAIN_CAST: StoryCharacter[] = [
  { id: 'mia', name: 'Mia', look: 'Mia, a 6-year-old Indian girl with black pigtails and a yellow dress', voice: { pitch: 1.35, rate: 1.0 }, color: '#FFD60A' },
  { id: 'arjun', name: 'Arjun', look: 'Arjun, a 7-year-old Indian boy with spiky black hair, blue T-shirt, red shorts', voice: { pitch: 1.15, rate: 1.05 }, color: '#3A86FF' },
];

/** Words of narration per minute of video, at a calm kids' pace. */
const WORDS_PER_MIN = 135;

function buildPrompt(req: CreateRequest, index: number, previousTitles: string[]) {
  const cast = [
    ...(req.useMainCast ? MAIN_CAST.map((c) => `- id "${c.id}": ${c.look} (must appear)`) : []),
    ...req.customCharacters.map((c, i) => `- id "custom${i + 1}": ${c.name} (the user's own character, must appear)`),
  ].join('\n');
  const words = Math.round(req.minutes * WORDS_PER_MIN);
  const beats = Math.max(6, Math.round(req.minutes * 13));
  return `You write short animated stories for a YouTube channel. Write episode ${index + 1} of ${req.count} for this idea:
"${req.idea}"

Rules:
- Original story with a clear beginning, a small problem, and a warm ending with one gentle lesson. Kind, safe, simple words for children aged 3-8.
- About ${words} spoken words in total, about ${beats} beats, 2 to 5 scenes.
- Every beat is ONE line spoken by one character (speaker = character id) or by "narrator". Characters talk to each other with dialogue, not only narration.
- Language of all spoken text: ${req.language.startsWith('hi') ? 'Hindi (Devanagari script)' : req.language.startsWith('ta') ? 'Tamil' : 'English'}.
- Give every character a distinct voice: pitch 0.6-1.8 (deep animals low, small animals and children high), rate 0.85-1.15.
- background must be one of: ${BACKGROUNDS.join(', ')}.
- actions map character ids to one of: ${ACTIONS.join(', ')}. Use "walk_in" when a character first arrives, "walk_out" when leaving, and expressive actions that match the line. Characters not listed keep standing.
- effect is one of: ${EFFECTS.join(', ')}.
- music is one of: ${MOODS.join(', ')}.
- For each NEW character give "look": a short visual description for a cartoon picture, and "builtin": the closest of ${CRITTERS.join(', ')} (or "none" for people).
${cast ? `- Characters that must be used:\n${cast}\n- You may add up to 3 more characters (animals, friends, creatures).` : '- Invent 2 to 4 characters (children, animals, creatures).'}
${previousTitles.length ? `- Must be clearly different from these episodes: ${previousTitles.map((t) => `"${t}"`).join(', ')}.` : ''}
- title: catchy, max 60 characters, with one emoji. description: 2 friendly sentences plus 4-6 hashtags. tags: 8-12 search keywords.

Return ONLY JSON in this exact shape:
{"title":"","description":"","tags":[""],"music":"happy",
 "characters":[{"id":"","name":"","look":"","builtin":"","color":"#RRGGBB","voice":{"pitch":1.0,"rate":1.0}}],
 "scenes":[{"background":"park","title":"short scene title","beats":[{"speaker":"narrator","text":"","actions":{"id":"walk_in"},"effect":"none"}]}]}`;
}

export async function writeStoryWithGemini(req: CreateRequest, index: number, previousTitles: string[], s: Settings): Promise<Story> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.geminiModel || 'gemini-flash-latest')}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.geminiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildPrompt(req, index, previousTitles) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 1.0 },
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `Gemini error ${res.status}`);
  const text: string = body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  const json = JSON.parse(text.replace(/^```(json)?/m, '').replace(/```\s*$/m, ''));
  return sanitize(json, req);
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === 'number' && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);

/** Never trust AI output blindly: keep only values the renderer understands. */
export function sanitize(raw: any, req: CreateRequest): Story {
  const chars: StoryCharacter[] = [];
  const seen = new Set<string>();
  const add = (c: StoryCharacter) => { if (!seen.has(c.id)) { seen.add(c.id); chars.push(c); } };
  if (req.useMainCast) MAIN_CAST.forEach((c) => add({ ...c }));
  req.customCharacters.forEach((c, i) => add({ id: `custom${i + 1}`, name: c.name, look: c.name, image: c.image, voice: { pitch: 1.1, rate: 1 } }));
  for (const c of Array.isArray(raw?.characters) ? raw.characters : []) {
    const id = String(c?.id ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!id || id === 'narrator') continue;
    const existing = chars.find((x) => x.id === id);
    if (existing) { if (!existing.image && !MAIN_CAST.some((m) => m.id === id)) existing.voice = { pitch: clamp(c?.voice?.pitch, 0.5, 2, 1), rate: clamp(c?.voice?.rate, 0.7, 1.3, 1) }; continue; }
    if (chars.length >= 6) continue;
    add({
      id,
      name: String(c?.name ?? id).slice(0, 24),
      look: String(c?.look ?? c?.name ?? id).slice(0, 200),
      builtin: pick(c?.builtin, CRITTERS, 'bear'),
      color: /^#[0-9a-f]{6}$/i.test(c?.color ?? '') ? c.color : '#F4A261',
      voice: { pitch: clamp(c?.voice?.pitch, 0.5, 2, 1), rate: clamp(c?.voice?.rate, 0.7, 1.3, 1) },
    });
    if (String(c?.builtin ?? '') === 'none') chars[chars.length - 1].builtin = undefined;
  }
  const ids = new Set(chars.map((c) => c.id));
  const scenes = (Array.isArray(raw?.scenes) ? raw.scenes : []).slice(0, 8).map((s: any) => ({
    background: pick(s?.background, BACKGROUNDS, 'park'),
    title: s?.title ? String(s.title).slice(0, 40) : undefined,
    beats: (Array.isArray(s?.beats) ? s.beats : []).slice(0, 40).map((b: any) => {
      const actions: Record<string, string> = {};
      for (const [k, v] of Object.entries(b?.actions ?? {})) if (ids.has(k)) actions[k] = pick(v, ACTIONS, 'idle');
      const speaker = ids.has(b?.speaker) ? b.speaker : 'narrator';
      return { speaker, text: String(b?.text ?? '').slice(0, 300), actions, effect: pick(b?.effect, EFFECTS, 'none') };
    }).filter((b: { text: string }) => b.text.trim().length > 0),
  })).filter((s: { beats: unknown[] }) => s.beats.length > 0);
  if (!scenes.length) throw new Error('The AI returned an empty story. Please try again.');
  return {
    title: String(raw?.title ?? req.idea).slice(0, 90),
    description: String(raw?.description ?? '').slice(0, 4000),
    tags: (Array.isArray(raw?.tags) ? raw.tags : []).map(String).slice(0, 15),
    music: pick(raw?.music, MOODS, 'happy'),
    characters: chars,
    scenes,
  };
}

/** Works with no internet and no key: a simple but varied story built from the idea. */
export function writeStoryOffline(req: CreateRequest, index: number): Story {
  const animals = ['bunny', 'cat', 'elephant', 'owl', 'monkey', 'panda', 'duck', 'lion'] as const;
  const names: Record<string, string> = { bunny: 'Bobo the Bunny', cat: 'Kiki the Cat', elephant: 'Ellie the Elephant', owl: 'Ollie the Owl', monkey: 'Momo the Monkey', panda: 'Pip the Panda', duck: 'Dolly the Duck', lion: 'Leo the Lion' };
  const colors: Record<string, string> = { bunny: '#F2E8DC', cat: '#F4A261', elephant: '#9AA5B1', owl: '#A0703C', monkey: '#9C6B3E', panda: '#F5F5F5', duck: '#FFD23F', lion: '#E9A23B' };
  const pitch: Record<string, number> = { bunny: 1.6, cat: 1.45, elephant: 0.7, owl: 0.85, monkey: 1.5, panda: 1.2, duck: 1.7, lion: 0.65 };
  const a = animals[index % animals.length];
  const b = animals[(index + 3) % animals.length];
  const cast: StoryCharacter[] = [
    ...(req.useMainCast ? MAIN_CAST.map((c) => ({ ...c })) : []),
    ...req.customCharacters.map((c, i) => ({ id: `custom${i + 1}`, name: c.name, look: c.name, image: c.image, voice: { pitch: 1.1, rate: 1 } })),
    { id: a, name: names[a], look: names[a], builtin: a, color: colors[a], voice: { pitch: pitch[a], rate: 1 } },
    { id: b, name: names[b], look: names[b], builtin: b, color: colors[b], voice: { pitch: pitch[b], rate: 1 } },
  ];
  const hero = cast[0].id; const friend = cast[1].id; const helper = cast[cast.length - 1].id;
  const H = cast[0].name.split(' ')[0]; const F = cast[1].name.split(' ')[0]; const P = cast[cast.length - 1].name.split(' ')[0];
  const bgs = ['park', 'forest', 'beach', 'farm', 'snow', 'jungle'];
  const bg = bgs[index % bgs.length];
  const idea = req.idea.trim().replace(/[.!?]+$/, '');
  const lessons = ['being kind', 'sharing', 'never giving up', 'working together', 'telling the truth', 'being brave'];
  const lesson = lessons[index % lessons.length];
  const scenes = [
    { background: bg, title: 'A New Day', beats: [
      { speaker: 'narrator', text: `Once upon a time, ${H} and ${F} went out to play.`, actions: { [hero]: 'walk_in', [friend]: 'walk_in' }, effect: 'none' },
      { speaker: hero, text: `Today is going to be a fun day! ${idea}!`, actions: { [hero]: 'hop' }, effect: 'none' },
      { speaker: friend, text: 'Yay! Let us go and find an adventure!', actions: { [friend]: 'dance' }, effect: 'stars' },
    ] },
    { background: bg, title: 'Uh oh!', beats: [
      { speaker: 'narrator', text: `But then, something went wrong.`, actions: { [hero]: 'surprised', [friend]: 'surprised' }, effect: 'wind' },
      { speaker: friend, text: `Oh no! What do we do now?`, actions: { [friend]: 'scared' }, effect: 'none' },
      { speaker: helper, text: `Hello friends! I am ${P}. Can I help you?`, actions: { [helper]: 'walk_in' }, effect: 'none' },
      { speaker: hero, text: `Yes please! Let us try together.`, actions: { [hero]: 'think' }, effect: 'none' },
    ] },
    { background: bg, title: 'Together!', beats: [
      { speaker: 'narrator', text: `They tried, and tried, and tried again.`, actions: { [hero]: 'run', [helper]: 'hop' }, effect: 'none' },
      { speaker: helper, text: 'Look! We did it!', actions: { [helper]: 'dance', [hero]: 'hop', [friend]: 'hop' }, effect: 'confetti' },
      { speaker: friend, text: `Thank you, ${P}! You are a great friend.`, actions: { [friend]: 'wave' }, effect: 'hearts' },
      { speaker: 'narrator', text: `And that is how ${H} and friends learned about ${lesson}. Bye bye!`, actions: { [hero]: 'wave', [friend]: 'wave', [helper]: 'wave' }, effect: 'hearts' },
    ] },
  ];
  return { title: `${H} and ${P}: ${idea.slice(0, 40)} 🌟`, description: `${H} and friends learn about ${lesson}! #kidsstories #cartoon #storiesforkids`,
    tags: ['kids stories', 'cartoon', 'moral stories', lesson], music: 'happy', characters: cast, scenes };
}
