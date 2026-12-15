import { generateJson, type AiSource } from './ai';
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
      if (existing && (HOST_IDS.has(c.id) || c.id.startsWith('custom'))) { map[c.id] = c.id; continue; }
      const id = existing ? `${c.id}_${i + 1}` : c.id;
      map[c.id] = id;
      chars.push({ ...c, id });
    }
    idMap.push(map);
  });
  const scenes = parts.flatMap((p, i) => p.scenes.map((s, k) => ({
    ...s,
    title: k === 0 ? `${i + 1}. ${p.title.replace(/[^\p{L}\p{N}\s'!?,.-]/gu, '').trim()}`.slice(0, 40) : s.title,
    beats: s.beats.map((b) => ({
      ...b,
      speaker: idMap[i][b.speaker] ?? b.speaker,
      actions: Object.fromEntries(Object.entries(b.actions).map(([k, v]) => [idMap[i][k] ?? k, v])),
    })),
  })));
  const name = req.useHosts ? 'Mia & Arjun Story Time' : 'Story Time';
  return {
    title: `${name}: ${parts.length} stories 🎭`.slice(0, 90),
    description: `${parts.map((p, i) => `${i + 1}. ${p.title}`).join('\n')}\n\n${parts[0].description}`,
    tags: Array.from(new Set(parts.flatMap((p) => p.tags))).slice(0, 15),
    music: parts[0].music,
    characters: chars,
    scenes,
  };
}

/**
 * Writes a whole puppet show. Each part is written online when possible (following the idea),
 * otherwise by the offline writer, so it always finishes.
 */
export async function writePuppetShow(req: PuppetRequest, s: Settings, onStep: (label: string) => void): Promise<{ story: Story; sources: (AiSource | 'offline')[] }> {
  const lengths = planParts(req.minutes);
  const stories: Story[] = [];
  const sources: (AiSource | 'offline')[] = [];
  for (let i = 0; i < lengths.length; i++) {
    onStep(lengths.length > 1 ? `Writing story ${i + 1} of ${lengths.length}…` : 'Writing the story…');
    try {
      const { data, source } = await generateJson(puppetPrompt(req, i, lengths.length, lengths[i], stories.map((x) => x.title)), s);
      stories.push(sanitize(data, req));
      sources.push(source);
    } catch {
      stories.push(writeOffline(req, i, lengths.length, lengths[i]));
      sources.push('offline');
    }
  }
  return { story: merge(stories, req), sources };
}

// ---------------------------------------------------------------- offline writer

const ANIMALS: [RegExp, string, string][] = [
  [/pupp|dog|doggy|कुत्त|पिल्ल|நாய்/i, 'dog', 'Bholu the Puppy'],
  [/kitt|cat|बिल्ली|பூனை/i, 'cat', 'Minnie the Kitten'],
  [/rabbit|bunny|खरगोश|முயல்/i, 'bunny', 'Chiku the Bunny'],
  [/bear|भालू|கரடி/i, 'bear', 'Bablu the Bear'],
  [/lion|शेर|சிங்க/i, 'lion', 'Sheru the Lion'],
  [/elephant|हाथी|யானை/i, 'elephant', 'Gajju the Elephant'],
  [/monkey|बंदर|குரங்கு/i, 'monkey', 'Mintu the Monkey'],
  [/owl|उल्लू|ஆந்தை/i, 'owl', 'Ollie the Owl'],
  [/parrot|sparrow|bird|चिड़िया|तोता|பறவை|கிளி/i, 'bird', 'Tweety the Bird'],
  [/panda/i, 'panda', 'Pip the Panda'],
  [/fox|लोमड़ी|நரி/i, 'fox', 'Foxy the Fox'],
  [/pig|सूअर/i, 'pig', 'Pinku the Piglet'],
  [/cow|calf|गाय|பசு/i, 'cow', 'Gauri the Cow'],
  [/mouse|rat|चूहा|எலி/i, 'mouse', 'Chinku the Mouse'],
  [/frog|मेंढक|தவளை/i, 'frog', 'Tinku the Frog'],
  [/duck|बत्तख|வாத்து/i, 'duck', 'Dolly the Duck'],
];
const PLACES: [RegExp, string, string][] = [
  [/moon|space|star|rocket|planet|चाँद|चंद्र|நிலா/i, 'space', 'stars'],
  [/rain|बारिश|மழை/i, 'park', 'rain'],
  [/sea|beach|ocean|समुद्र|கடல்/i, 'beach', 'bubbles'],
  [/underwater|fish|मछली|மீன்/i, 'underwater', 'bubbles'],
  [/jungle|जंगल|காடு/i, 'jungle', 'none'],
  [/forest|tree|पेड़|மரம்/i, 'forest', 'none'],
  [/school|class|teacher|स्कूल|பள்ளி/i, 'classroom', 'none'],
  [/farm|village|गाँव|गांव|கிராம/i, 'farm', 'none'],
  [/snow|winter|बर्फ|பனி/i, 'snow', 'snow'],
  [/night|sleep|bed|dark|रात|இரவு/i, 'night', 'zzz'],
  [/city|road|market|bus|शहर|நகர/i, 'city', 'none'],
  [/home|house|room|घर|வீடு/i, 'room', 'none'],
  [/race|run|sport|game|दौड़|ஓட்ட/i, 'track', 'none'],
];
const LESSONS: [RegExp, string][] = [
  [/share|sharing|बाँट|பகிர்/i, 'sharing makes everyone happy'],
  [/angry|anger|गुस्सा|கோப/i, 'taking a deep breath when we feel angry'],
  [/lost|help|मदद|உதவ/i, 'always helping someone who needs us'],
  [/scared|afraid|dark|brave|डर|பய/i, 'being brave even when we feel scared'],
  [/lie|truth|honest|सच|உண்மை/i, 'always telling the truth'],
  [/clean|wash|साफ|சுத்த/i, 'keeping ourselves and our home clean'],
  [/friend|दोस्त|நண்ப/i, 'being a good friend'],
  [/win|lose|race|हार|ஜெய/i, 'doing our best is what really matters'],
];
const FALLBACK_ANIMALS: [string, string][] = [['bunny', 'Chiku the Bunny'], ['elephant', 'Gajju the Elephant'], ['monkey', 'Mintu the Monkey'], ['owl', 'Ollie the Owl'], ['duck', 'Dolly the Duck'], ['lion', 'Sheru the Lion']];
const COLORS: Record<string, string> = { dog: '#C8915A', cat: '#F4A261', bunny: '#F2E8DC', bear: '#8B5A2B', lion: '#E9A23B', elephant: '#9AA5B1', monkey: '#9C6B3E', owl: '#A0703C', bird: '#4CC9F0', panda: '#F5F5F5', fox: '#E76F51', pig: '#F4ACB7', cow: '#FFFFFF', mouse: '#B0B0B0', frog: '#70C25A', duck: '#FFD23F' };
const PITCH: Record<string, number> = { dog: 1.4, cat: 1.45, bunny: 1.6, bear: 0.7, lion: 0.65, elephant: 0.7, monkey: 1.5, owl: 0.85, bird: 1.75, panda: 1.2, fox: 1.25, pig: 1.4, cow: 0.8, mouse: 1.8, frog: 1.3, duck: 1.7 };

/** A complete little puppet show built from the idea's own animals, place and lesson — no internet needed. */
export function writeOffline(req: PuppetRequest, part = 0, parts = 1, minutes = 3): Story {
  const idea = req.idea.trim().replace(/[.!?]+$/, '');
  const found = ANIMALS.filter(([re]) => re.test(idea)).map(([, k, n]) => [k, n] as [string, string]);
  const pool = [...found, ...FALLBACK_ANIMALS.filter(([k]) => !found.some(([f]) => f === k))];
  const shift = found.length ? 0 : part * 2;
  const ai = shift % pool.length;
  let bi = (shift + 1 + part) % pool.length;
  if (bi === ai) bi = (bi + 1) % pool.length;
  const [aKind, aName0] = pool[ai];
  const [bKind, bName0] = pool[bi];
  // names the user gave ("a rabbit called Rosy") win over the built-in ones
  const given = [...idea.matchAll(/\b(?:called|named)\s+([A-Z][\p{L}]+)/gu)].map((m) => m[1]);
  const rename = (n: string, i: number) => (given[i] && found.length > i ? `${given[i]} the ${n.split(' the ')[1] ?? n}` : n);
  const aName = rename(aName0, ai === 0 ? 0 : -1);
  const bName = rename(bName0, bi === 1 ? 1 : -1);
  const place = PLACES.find(([re]) => re.test(idea));
  const bg = place?.[1] ?? ['park', 'forest', 'farm', 'beach', 'jungle', 'room'][part % 6];
  const fx = place?.[2] ?? 'none';
  const lesson = LESSONS.find(([re]) => re.test(idea))?.[1] ?? ['being kind to everyone', 'sharing makes everyone happy', 'never giving up', 'working together'][part % 4];

  const hostCast = req.useHosts ? HOSTS.map((h) => ({ ...h })) : [];
  const custom = req.customCharacters.map((c, i) => ({ id: `custom${i + 1}`, name: c.name, look: c.name, image: c.image, voice: { pitch: 1.1, rate: 1 } }));
  const A: StoryCharacter = { id: aKind, name: aName, look: aName, builtin: aKind, color: COLORS[aKind], voice: { pitch: PITCH[aKind], rate: 1 } };
  const B: StoryCharacter = { id: bKind === aKind ? `${bKind}2` : bKind, name: bName, look: bName, builtin: bKind, color: COLORS[bKind], voice: { pitch: PITCH[bKind] ?? 1.1, rate: 1 } };
  const a = A.id, b = B.id, an = aName.split(' ')[0], bn = bName.split(' ')[0];
  const helper = custom[0]?.id ?? b;
  const hn = custom[0]?.name ?? bn;
  // narration lines are told by the hosts in turn (or a narrator)
  let turn = 0;
  const N = () => (req.useHosts ? HOSTS[turn++ % 2].id : 'narrator');
  const beat = (speaker: string, text: string, actions: Record<string, string> = {}, effect = 'none'): StoryBeat => ({ speaker, text, actions, effect });

  const intro: StoryBeat[] = req.useHosts
    ? (part === 0
      ? [beat('mia', 'Hello, hello, my little friends! I am Mia, and welcome to our puppet show!', { mia: 'wave' }, 'stars'),
         beat('arjun', 'And I am Arjun! Are you ready for a wonderful story today? Let us clap our hands together!', { arjun: 'hop' }),
         beat('mia', `Today's story is about this: ${idea}. Let us watch and find out what happens!`, { mia: 'think' })]
      : [beat('arjun', 'Wow, that was such a lovely story! Are you ready for another one, friends?', { arjun: 'hop' }),
         beat('mia', `Here is our next story. It is about ${an} and ${bn}. Let us watch!`, { mia: 'wave' })])
    : [beat('narrator', `Once upon a time, ${idea}.`)];

  const s1: StoryBeat[] = [
    beat(N(), `Once upon a time, in a lovely ${bg === 'room' ? 'little house' : bg}, there lived a happy little friend called ${aName}.`, { [a]: 'walk_in' }),
    beat(a, `Hello everyone! I am ${an}. Today is going to be a special day, I can feel it!`, { [a]: 'hop' }),
    beat(N(), `${an}'s best friend, ${bName}, came along to play.`, { [b]: 'walk_in' }),
    beat(b, `Good morning, ${an}! What shall we do today? Shall we go on a little adventure?`, { [b]: 'wave' }),
    beat(a, `Yes! Let us go! ${idea.length < 70 ? `I want to see what happens when ${idea.toLowerCase()}.` : 'I am so excited!'}`, { [a]: 'dance' }, 'stars'),
  ];
  const s2: StoryBeat[] = [
    beat(N(), 'But then, something unexpected happened. Oh no! Can you guess what it was, friends?', { [a]: 'surprised', [b]: 'surprised' }, fx === 'none' ? 'wind' : fx),
    beat(b, `Oh dear, ${an}! What do we do now? I feel a little worried.`, { [b]: 'scared' }),
    beat(a, 'Hmm, let me think. When we have a problem, we stay calm and think together.', { [a]: 'think' }),
    beat(N(), `${an} and ${bn} took a deep breath. In, and out. Let us do it with them, friends! In, and out.`, { [a]: 'idle', [b]: 'idle' }),
    beat(helper, `Hello! I heard you need help. I am ${hn}. Maybe we can solve this together?`, { [helper]: helper === b ? 'hop' : 'walk_in' }),
    beat(a, 'Oh, thank you so much! Together we are stronger.', { [a]: 'hop' }),
  ];
  const s3: StoryBeat[] = [
    beat(N(), 'They tried one way. It did not work. They tried another way. Still it did not work!', { [a]: 'run', [b]: 'think' }),
    beat(b, 'Should we give up?', { [b]: 'sad' }),
    beat(a, 'No way! Let us try one more time, and this time we will help each other.', { [a]: 'hop' }),
    beat(N(), 'And guess what, friends? This time, it worked!', { [a]: 'dance', [b]: 'dance' }, 'confetti'),
    beat(b, `Hooray! We did it, ${an}! You are the best friend ever.`, { [b]: 'hop' }, 'hearts'),
    beat(a, `We did it together! That is the best part.`, { [a]: 'wave' }, 'hearts'),
  ];
  const outro: StoryBeat[] = req.useHosts
    ? [beat('mia', `Wasn't that wonderful? ${an} and ${bn} learned about ${lesson}.`, { mia: 'hop' }, 'stars'),
       beat('arjun', `Friends, will you remember that too? ${lesson.charAt(0).toUpperCase() + lesson.slice(1)}!`, { arjun: 'think' }),
       ...(part === parts - 1
         ? [beat('mia', 'Thank you for watching our puppet show today!', { mia: 'wave' }),
            beat('arjun', 'Bye bye, friends! See you in the next story!', { arjun: 'wave', mia: 'wave' }, 'confetti')]
         : [])]
    : [beat('narrator', `And that is how ${an} and ${bn} learned about ${lesson}. The end!`, {}, 'hearts')];

  // longer parts repeat the adventure with a new twist so the timing fits
  const extra: StoryBeat[] = minutes >= 4 ? [
    beat(N(), `Later that day, ${an} and ${bn} found a little friend who was sad and alone.`, { [a]: 'walk_in', [b]: 'walk_in' }),
    beat(b, 'Do not be sad! Would you like to play with us?', { [b]: 'wave' }),
    beat(a, `Remember what we learned today? ${lesson.charAt(0).toUpperCase() + lesson.slice(1)}!`, { [a]: 'hop' }, 'stars'),
    beat(N(), 'And so the three friends played together until the sun went down.', { [a]: 'dance', [b]: 'dance' }, 'hearts'),
  ] : [];

  const scenes: StoryScene[] = [
    { background: bg, title: part === 0 ? 'Story time!' : `Story ${part + 1}`, beats: [...intro, ...s1] },
    { background: bg, title: 'Uh oh!', beats: s2 },
    { background: bg, title: 'Together!', beats: [...s3, ...extra, ...outro] },
  ];
  const chars = [...hostCast, ...custom, A, B];
  const title = `${an} and ${bn}: ${idea.slice(0, 36)} 🌟`;
  return {
    title,
    description: `A gentle puppet story about ${lesson}! ${req.useHosts ? 'Mia and Arjun tell the story. ' : ''}#kidsstories #puppetshow #storiesforkids #moralstories`,
    tags: ['kids stories', 'puppet show', 'moral stories', 'bedtime stories', lesson],
    music: fx === 'zzz' ? 'sleepy' : 'happy',
    characters: chars,
    scenes,
  };
}
