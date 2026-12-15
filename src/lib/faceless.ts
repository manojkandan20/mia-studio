import { generateJson, hasAi, type AiSource } from './ai';
import { findArticle, hookFor, sentences, subjectOf } from './wiki';
import type { Settings } from './settings';
import { MOODS, languageName, type FacelessRequest, type Story, type StoryBeat } from './types';

const WORDS_PER_MIN = 150;

function prompt(req: FacelessRequest) {
  const words = Math.round(req.minutes * WORDS_PER_MIN);
  const lines = Math.max(6, Math.round(req.minutes * 14));
  return `You write scripts for faceless short videos (YouTube Shorts, Instagram Reels, long YouTube videos).
Topic from the creator: "${req.topic}"
Tone: ${req.tone}.

Rules:
- Original, accurate, useful or entertaining. No made-up statistics, no medical/financial advice, no hate, no brands' logos.
- First line is a strong hook (a question or surprising fact) that makes people keep watching.
- About ${words} spoken words in total, about ${lines} lines. Each line is 1-2 short sentences (max 22 words).
- Last line is a friendly ending (e.g. ask viewers a question to comment). Do not beg for likes.
- Language of all spoken text: ${languageName(req.language)}.
- For each line give "visual": a short English description of a picture that matches the line (photo or illustration, no text in the picture).
- music is one of: ${MOODS.join(', ')}.
- title: max 60 characters, curiosity-driven, honest (no clickbait lies), one emoji. description: 2 sentences plus 4-6 hashtags. tags: 8-12 search keywords.

Return ONLY JSON:
{"title":"","description":"","tags":[""],"music":"calm","lines":[{"text":"","visual":""}]}`;
}

function toStory(title: string, description: string, tags: string[], music: string, lines: { text: string; visual: string }[]): Story {
  const beats: StoryBeat[] = lines
    .map((l) => ({ speaker: 'narrator', text: String(l.text ?? '').trim().slice(0, 300), actions: {}, effect: 'none', imagePrompt: String(l.visual ?? l.text ?? '').slice(0, 300) }))
    .filter((b) => b.text.length > 0);
  if (!beats.length) throw new Error('The script is empty.');
  // scenes of ~5 lines keep the editor tidy; the renderer treats faceless lines one by one
  const scenes = [];
  for (let i = 0; i < beats.length; i += 5) scenes.push({ background: 'city', beats: beats.slice(i, i + 5) });
  return { title: title.slice(0, 90), description: description.slice(0, 4000), tags: tags.slice(0, 15), music, characters: [], scenes };
}

/** Splits the creator's own script into caption-sized lines. */
export function scriptFromText(text: string, title: string): Story {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?।]+[.!?।]*/g) ?? [text];
  const lines: { text: string; visual: string }[] = [];
  let cur = '';
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
    if ((cur + ' ' + s).trim().split(' ').length > 22 && cur) { lines.push({ text: cur, visual: cur }); cur = s; }
    else cur = (cur + ' ' + s).trim();
  }
  if (cur) lines.push({ text: cur, visual: cur });
  return toStory(title || lines[0]?.text.slice(0, 60) || 'My video', '', [], 'calm', lines);
}

export type FacelessSource = AiSource | 'own' | 'wikipedia' | 'outline';

/**
 * Script for a faceless video. Free by default: facts from Wikipedia in the video's language.
 * The creator's own Gemini key or server is used first when set up.
 * `language` is returned when the script had to be written in another language.
 */
export async function writeFaceless(req: FacelessRequest, s: Settings): Promise<{ story: Story; source: FacelessSource; language?: string }> {
  if (req.ownScript.trim()) return { story: scriptFromText(req.ownScript, req.topic), source: 'own' };
  if (hasAi(s)) {
    try {
      const { data, source } = await generateJson(prompt(req), s);
      const music = (MOODS as readonly string[]).includes(data?.music) ? data.music : 'calm';
      const story = toStory(String(data?.title ?? req.topic), String(data?.description ?? ''), (data?.tags ?? []).map(String), music,
        Array.isArray(data?.lines) ? data.lines : []);
      return { story, source };
    } catch { /* free writer below */ }
  }
  const t = req.topic.trim();
  try {
    const art = await findArticle(t, req.language);
    const facts = art ? sentences(art.extract) : [];
    if (art && facts.length >= 3) {
      const want = Math.max(5, Math.round(req.minutes * 10));
      const chosen = facts.slice(0, want);
      const localSubject = art.lang === 'en' ? subjectOf(t).replace(/^./, (m) => m.toUpperCase()) : art.title;
      const [hook, close] = hookFor(req.language, art.lang, localSubject);
      const visual = art.lang === 'en' ? art.title : subjectOf(t);
      const lines = [
        { text: hook, visual: `${visual}, beautiful wide shot` },
        ...chosen.map((f) => ({ text: f, visual: `${visual}, ${f.slice(0, 120)}` })),
        { text: close, visual: `${visual}, close-up` },
      ];
      const music = req.tone === 'calm' ? 'calm' : req.tone === 'dramatic' ? 'adventure' : 'happy';
      const tags = [art.title, subjectOf(t), 'facts', 'shorts', 'did you know', 'education'];
      const story = toStory(
        (art.lang === "en" ? `${art.title}: ${chosen.length} facts 🤯` : `${art.title} 🤯`).slice(0, 90),
        `${chosen[0]}\n\nSource: Wikipedia — ${art.url} (CC BY-SA 4.0)\n\n#facts #didyouknow #shorts #${art.title.replace(/[^\p{L}\p{N}]/gu, '')}`,
        tags, music, lines,
      );
      const wanted = req.language.toLowerCase().split('-')[0];
      const language = wanted !== 'hinglish' && wanted !== art.lang ? (art.lang === 'en' ? 'en-IN' : undefined) : undefined;
      return { story, source: 'wikipedia', language };
    }
  } catch { /* outline below */ }
  // nothing found (e.g. a personal topic): an honest outline the creator fills in
  const lines = [
    { text: `Did you know this about ${t}?`, visual: t },
    { text: `Here are a few things everyone should know about ${t}.`, visual: t },
    { text: 'First, write your most interesting point here.', visual: t },
    { text: 'Second, add a surprising fact or a quick tip.', visual: t },
    { text: 'Third, share a real example people can relate to.', visual: t },
    { text: `What do you think about ${t}? Tell me in the comments!`, visual: t },
  ];
  return { story: toStory(`${t} 🤔`, `${t} explained simply. #shorts #facts`, [t, 'shorts', 'facts'], 'calm', lines), source: 'outline' };
}
