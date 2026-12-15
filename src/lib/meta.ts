import { generateJson, hasAi } from './ai';
import type { Settings } from './settings';
import { languageName, type Project } from './types';

export type Meta = { titles: string[]; description: string; hashtags: string[]; tags: string[] };

/** Better titles, description and hashtags for YouTube / Instagram, written from the video's own script. */
export async function writeMeta(p: Project, s: Settings): Promise<Meta> {
  if (!hasAi(s)) return metaOnPhone(p);
  try { return await metaWithAi(p, s); } catch { return metaOnPhone(p); }
}

const fit = (t: string, n = 60) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1) > 20 ? t.lastIndexOf(' ', n - 1) : n - 1).trim());
const tagify = (w: string) => '#' + w.replace(/[^\p{L}\p{N}]/gu, '');
const uniq = (a: string[]) => a.filter((x, i) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);

/** Titles, description and hashtags made from the video itself, on the phone (no AI). */
export function metaOnPhone(p: Project): Meta {
  const base = p.title.replace(/\s*[|:]\s*.*$/, '').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim() || p.title;
  const cast = (p.story?.characters ?? []).filter((c) => c.id !== 'mia' && c.id !== 'arjun').map((c) => c.name.split(' ')[0]);
  if (p.mode === 'puppet') {
    const lesson = p.story?.tags?.[p.story.tags.length - 1] ?? 'kindness';
    const mins = Math.round(p.minutes);
    return {
      titles: uniq([
        fit(`${base} | Puppet Show for Kids`),
        fit(`${base} 🎭 ${cast[0] ? cast[0] + "'s Story" : 'Kids Story'}`),
        fit(`${lesson.charAt(0).toUpperCase() + lesson.slice(1)} | Moral Story for Kids`),
        fit(`${base} | Mia & Arjun Puppet Theatre`),
        fit(`${mins} Minute Story for Kids: ${base}`),
      ]),
      description: `${p.story?.description ?? ''}\n\nMia and Arjun open the curtain on a new puppet story${cast.length ? ` with ${cast.join(', ')}` : ''}. Little ones can sing, count and answer questions along the way. Made for children aged 3 to 8.`.trim(),
      hashtags: uniq(['#kidsstories', '#puppetshow', '#moralstories', '#storiesforkids', '#MiaAndArjun', '#bedtimestories', ...cast.slice(0, 2).map(tagify)]).slice(0, 10),
      tags: uniq(['kids stories', 'puppet show', 'moral stories for kids', 'stories for kids in english', 'bedtime stories', 'mia and arjun', lesson, ...cast, ...(p.tags ?? [])]).slice(0, 15),
    };
  }
  const subject = p.idea?.trim() || base;
  const short = p.aspect === '9:16';
  return {
    titles: uniq([
      fit(p.title),
      fit(`${base}: Facts You Didn't Know 🤯`),
      fit(`Did You Know This About ${subject}?`),
      fit(`${subject} Explained Simply`),
      fit(`${subject} in ${p.minutes < 1 ? Math.round(p.minutes * 60) + ' Seconds' : Math.round(p.minutes) + ' Minutes'}`),
    ]),
    description: `${p.description || p.story?.description || subject}`.trim(),
    hashtags: uniq([...(short ? ['#shorts', '#reels'] : []), '#facts', '#didyouknow', tagify(subject), '#learnontiktok'.replace('tiktok', 'youtube'), '#trending']).slice(0, 8),
    tags: uniq([subject, base, 'facts', 'did you know', 'explained', ...(p.tags ?? [])]).slice(0, 15),
  };
}

async function metaWithAi(p: Project, s: Settings): Promise<Meta> {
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
