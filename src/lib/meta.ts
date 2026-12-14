import { generateJson } from './ai';
import type { Settings } from './settings';
import { languageName, type Project } from './types';

export type Meta = { titles: string[]; description: string; hashtags: string[]; tags: string[] };

/** Better titles, description and hashtags for YouTube / Instagram, written from the video's own script. */
export async function writeMeta(p: Project, s: Settings): Promise<Meta> {
  const script = (p.story?.scenes.flatMap((sc) => sc.beats.map((b) => b.text)) ?? p.clips?.map((c) => c.text) ?? []).join(' ').slice(0, 3500);
  const prompt = `Write YouTube and Instagram metadata for this ${p.mode === 'puppet' ? "children's puppet show" : 'video'}.
Working title: "${p.title}"
Script: """${script}"""
Rules: honest (no clickbait lies), searchable, ${languageName(p.language)} or English as fits the audience.
- titles: 5 options, max 60 characters each, one emoji at most.
- description: 3 short sentences, then a blank line, then 5 hashtags.
- hashtags: 8 hashtags without spaces, starting with #.
- tags: 12 search keywords.
${p.mode === 'puppet' ? '- This is for children: no "shocking", no fear, no pressure to buy.' : ''}
Return ONLY JSON: {"titles":[""],"description":"","hashtags":[""],"tags":[""]}`;
  const { data } = await generateJson<Meta>(prompt, s, 60_000);
  return {
    titles: (data.titles ?? []).map(String).filter(Boolean).slice(0, 5),
    description: String(data.description ?? ''),
    hashtags: (data.hashtags ?? []).map((h) => String(h).replace(/\s+/g, '')).map((h) => (h.startsWith('#') ? h : `#${h}`)).slice(0, 10),
    tags: (data.tags ?? []).map(String).slice(0, 15),
  };
}
