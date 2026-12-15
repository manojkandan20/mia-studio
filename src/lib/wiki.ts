/**
 * Free facts for faceless videos from Wikipedia (no key, no AI). Text is CC BY-SA, so every
 * script carries a "Source: Wikipedia" line with the article link.
 */

const UA = { 'Api-User-Agent': 'MiaStudio/1.0 (video maker app)' };

/** "5 surprising facts about the moon" → "moon". */
export function subjectOf(topic: string) {
  const s = topic.toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\b(amazing|surprising|interesting|incredible|fun|cool|crazy|weird|shocking|unknown|top|best|real|true|simple|quick|easy|important)\b/g, ' ')
    .replace(/\b(facts?|things|tips|secrets|reasons|ways|truth|story|history|explained|everyone|should|you|didn'?t|did|know|need|to|about|of|the|a|an|on|in|for|with|and|that|this|these|why|how|what|is|are|do|does|minute|minutes|seconds?|video|short|shorts)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return s || topic.trim();
}

const wikiCode = (language: string) => {
  const c = language.toLowerCase().split('-')[0];
  return c === 'hinglish' ? 'en' : c;
};

type Page = { title: string; extract: string; url: string; lang: string };

async function api(lang: string, params: Record<string, string>) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${q}`, { headers: UA });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return res.json();
}

async function search(lang: string, text: string): Promise<string | null> {
  const r = await api(lang, { action: 'query', list: 'search', srsearch: text, srlimit: '1', srnamespace: '0' });
  return r?.query?.search?.[0]?.title ?? null;
}

async function page(lang: string, title: string): Promise<Page | null> {
  const r = await api(lang, { action: 'query', prop: 'extracts|info|langlinks', titles: title, explaintext: '1', exsectionformat: 'plain', inprop: 'url', lllimit: '500', redirects: '1' });
  const p = r?.query?.pages?.[0];
  if (!p || p.missing || !p.extract) return null;
  return { title: p.title, extract: p.extract, url: p.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title)}`, lang, ...{ links: p.langlinks } } as Page & { links?: { lang: string; title: string }[] };
}

/** True when the article is really about the topic ("my morning routine" must not become a coffee company). */
function relevant(subject: string, text: string) {
  const t = text.toLowerCase();
  const words = subject.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && !/^(my|our|your|his|her|their|day|life|best|good)$/.test(w));
  if (!words.length) return true;
  const hits = words.filter((w) => t.includes(w.length > 5 ? w.slice(0, w.length - 2) : w)).length;
  return hits >= Math.ceil(words.length / 2);
}

/** Finds the best article for the topic, in the video's language when Wikipedia has it. */
export async function findArticle(topic: string, language: string): Promise<Page | null> {
  const want = wikiCode(language);
  const subject = subjectOf(topic);
  // English search is the most forgiving; then follow the language link to the creator's language
  const enTitle = (await search('en', subject).catch(() => null)) ?? (await search('en', topic).catch(() => null));
  let en = enTitle ? await page('en', enTitle).catch(() => null) : null;
  if (en && !relevant(subject, `${en.title} ${en.extract.slice(0, 400)}`)) en = null;
  if (want === 'en') return en;
  const link = (en as any)?.links?.find((l: { lang: string }) => l.lang === want)?.title as string | undefined;
  const localTitle = link ?? (await search(want, topic).catch(() => null)) ?? (await search(want, subject).catch(() => null));
  const local = localTitle ? await page(want, localTitle).catch(() => null) : null;
  return local ?? en;
}

/** Clean, caption-sized sentences from an article. */
export function sentences(extract: string): string[] {
  return extract
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 40 && /[.!?।]$/.test(l))   // drop headings and list fragments
    .join(' ')
    .replace(/\s*\([^()]*\)/g, '')                       // (pronunciations, dates in brackets)
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/(\d)\.(\d)/g, '$1\u2024$2')                  // keep 29.5 and 3.14 in one sentence
    .replace(/\b(Mr|Mrs|Dr|St|Jr|Sr|vs|etc|e\.g|i\.e|approx|c|ca)\./gi, '$1\u2024')
    .match(/[^.!?।]+[.!?।]+/g)
    ?.map((s) => s.trim().replace(/\u2024/g, '.'))
    .filter((s) => { const w = s.split(' ').length; return w >= 5 && w <= 34 && !/^(see also|references|external links)/i.test(s); }) ?? [];
}

const HOOK: Record<string, [string, string]> = {
  en: ['Did you know these amazing facts about {x}?', 'Which fact surprised you the most? Tell me in the comments!'],
  hinglish: ['Kya aap jaante ho {x} ke baare mein ye amazing facts?', 'Aapko kaunsa fact sabse zyada pasand aaya? Comment mein batao!'],
  hi: ['क्या आप जानते हैं {x} के बारे में ये रोचक बातें?', 'आपको कौन-सी बात सबसे अच्छी लगी? कमेंट में बताइए!'],
  ta: ['{x} பற்றிய இந்த சுவாரஸ்யமான தகவல்கள் உங்களுக்குத் தெரியுமா?', 'உங்களுக்கு எந்த தகவல் மிகவும் பிடித்தது? கமெண்ட்டில் சொல்லுங்கள்!'],
  te: ['{x} గురించి ఈ ఆసక్తికరమైన విషయాలు మీకు తెలుసా?', 'మీకు ఏ విషయం బాగా నచ్చింది? కామెంట్‌లో చెప్పండి!'],
  kn: ['{x} ಬಗ್ಗೆ ಈ ಆಸಕ್ತಿಕರ ವಿಷಯಗಳು ನಿಮಗೆ ಗೊತ್ತೇ?', 'ನಿಮಗೆ ಯಾವ ವಿಷಯ ಹೆಚ್ಚು ಇಷ್ಟವಾಯಿತು? ಕಾಮೆಂಟ್‌ನಲ್ಲಿ ತಿಳಿಸಿ!'],
  ml: ['{x}-നെക്കുറിച്ചുള്ള ഈ രസകരമായ കാര്യങ്ങൾ നിങ്ങൾക്കറിയാമോ?', 'ഏത് കാര്യമാണ് നിങ്ങൾക്ക് ഏറ്റവും ഇഷ്ടപ്പെട്ടത്? കമന്റിൽ പറയൂ!'],
  mr: ['{x} बद्दलच्या या रंजक गोष्टी तुम्हाला माहीत आहेत का?', 'तुम्हाला कोणती गोष्ट सर्वात जास्त आवडली? कमेंटमध्ये सांगा!'],
  bn: ['{x} সম্পর্কে এই মজার তথ্যগুলো কি আপনি জানেন?', 'কোন তথ্যটি আপনার সবচেয়ে ভালো লেগেছে? কমেন্টে জানান!'],
  gu: ['{x} વિશેની આ રસપ્રદ વાતો શું તમે જાણો છો?', 'તમને કઈ વાત સૌથી વધુ ગમી? કોમેન્ટમાં જણાવો!'],
};

export function hookFor(language: string, articleLang: string, subject: string): [string, string] {
  const key = language === 'hinglish' ? 'hinglish' : articleLang;
  const [a, b] = HOOK[key] ?? HOOK.en;
  return [a.replace('{x}', subject), b];
}
