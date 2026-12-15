import { Asset } from 'expo-asset';
import PuppetRenderer from '@modules/puppet-renderer';
import { afterExportAd } from './ads';
import { writeFaceless } from './faceless';
import { isDesktop } from './desktop';
import { aiImage, characterPicture } from './images';
import { deleteFile, enginePath, fromEngine, getProject, hasFile, newFilePath, newId, saveProject } from './projects';
import type { Settings } from './settings';
import { HOSTS, writePuppetShow } from './story';
import { aspectSize, ttsLocale, type ClipItem, type FacelessRequest, type Project, type PuppetRequest, type Story } from './types';

export type Step = { label: string; progress: number };

const bundled: Record<string, number> = {
  mia: require('../../assets/characters/mia.png'),
  arjun: require('../../assets/characters/arjun.png'),
};

async function bundledPath(id: string) {
  const a = Asset.fromModule(bundled[id]);
  await a.downloadAsync();
  return a.localUri ?? a.uri;
}


// ---------------------------------------------------------------- drafts

export async function createPuppetDraft(req: PuppetRequest, s: Settings, onStep: (st: Step) => void): Promise<Project> {
  const { story, sources } = await writePuppetShow(req, s, (label) => onStep({ label, progress: 0 }));
  // the built-in story engine writes English (Hinglish voices read it well too)
  const english = /^en|^hinglish/.test(req.language);
  const language = sources.includes('engine') && !english ? 'en-IN' : req.language;
  const p: Project = {
    id: newId(), mode: 'puppet', status: 'draft', title: story.title, description: story.description, tags: story.tags,
    aspect: req.aspect, minutes: req.minutes, language, createdAt: Date.now(), updatedAt: Date.now(),
    story, idea: req.idea, useHosts: req.useHosts, captionStyle: s.captionStyle,
    error: language !== req.language ? 'The built-in story writer writes in English for now, so this show is in English. You can rewrite any line in your language before making the video.' : undefined,
  };
  await saveProject(p);
  return p;
}

export async function createFacelessDraft(req: FacelessRequest, s: Settings, onStep: (st: Step) => void): Promise<Project> {
  onStep({ label: req.ownScript.trim() ? 'Preparing your script…' : 'Writing the script…', progress: 0 });
  const { story, source, language } = await writeFaceless(req, s);
  const p: Project = {
    id: newId(), mode: 'faceless', status: 'draft', title: story.title, description: story.description, tags: story.tags,
    aspect: req.aspect, minutes: req.minutes, language: language ?? req.language, createdAt: Date.now(), updatedAt: Date.now(),
    story, idea: req.topic, visuals: req.visuals, photos: req.photos, captionStyle: 'bold', accent: '#FFD60A',
    error: source === 'outline'
      ? 'No facts were found for this topic, so here is an outline. Write your own lines, or try a clearer topic such as "the moon" or "honey bees".'
      : language ? 'Wikipedia has no article on this in your language, so the script is in English.' : undefined,
  };
  await saveProject(p);
  return p;
}

export async function createClipsDraft(clips: ClipItem[], opts: { title: string; aspect: Project['aspect']; music: string; musicVolume: number; fit: 'cover' | 'fit' }): Promise<Project> {
  const p: Project = {
    id: newId(), mode: 'clips', status: 'draft', title: opts.title || 'My video', description: '', tags: [],
    aspect: opts.aspect, minutes: clips.reduce((a, c) => a + (c.end - c.start), 0) / 60, language: 'en-IN',
    createdAt: Date.now(), updatedAt: Date.now(), clips, music: opts.music, musicVolume: opts.musicVolume, fit: opts.fit,
    accent: '#FFD60A', captionStyle: 'bold',
  };
  await saveProject(p);
  return p;
}

// ---------------------------------------------------------------- pictures

/** Cut-outs made by the new method carry this mark; older ones (often torn) are made again. */
const CUT = 'puppet2_';
const oldAiPicture = (uri: string) => /(^|[/\\])(char|cutout)_/.test(uri) && !uri.includes(CUT);

async function drawn(c: Story['characters'][number]) {
  const out = newFilePath('work', `critter_${c.id}_${Date.now()}.png`);
  return fromEngine(await PuppetRenderer.drawCritter(c.builtin ?? 'bear', c.color ?? '#F4A261', enginePath(out)));
}

async function prepareCharacters(story: Story, s: Settings, onStep: (l: string) => void) {
  for (const c of story.characters) {
    // the creator's own photo: cut the puppet out of its background once (the photo is kept)
    if (c.id.startsWith('custom') && (c.photo || c.image)) {
      const photo = c.photo ?? c.image!;
      if (c.image && c.image.includes(CUT) && hasFile(c.image)) continue;
      c.photo = photo;
      onStep(`Cutting out ${c.name}…`);
      try {
        const out = newFilePath('work', `${CUT}${c.id}_${Date.now()}.png`);
        c.image = fromEngine(await PuppetRenderer.removeBackground(enginePath(photo), enginePath(out)));
      } catch { c.image = photo; }
      continue;
    }
    if (c.image && !oldAiPicture(c.image) && hasFile(c.image)) continue;
    c.image = undefined;
    if (bundled[c.id]) { c.image = await bundledPath(c.id); continue; }
    onStep(`Drawing ${c.name}…`);
    // Phone: animals are drawn by the app (always clean). The PC has an AI cut-out model, so it can
    // use AI pictures; anywhere the picture fails, the drawn animal is used.
    if (c.builtin && !isDesktop) { c.image = await drawn(c); continue; }
    const img = await characterPicture(c.look, s, c.id).catch(() => null);
    if (img) { c.image = img; continue; }
    c.image = c.builtin ? await drawn(c) : await bundledPath(/girl|she|her|लड़की/i.test(c.look) ? 'mia' : 'arjun');
  }
}

async function prepareFacelessPictures(p: Project, s: Settings, onStep: (st: Step) => void) {
  const beats = p.story!.scenes.flatMap((sc) => sc.beats);
  const [w, h] = aspectSize(p.aspect, false);
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if (b.image && hasFile(b.image)) continue;
    if (p.visuals === 'photos' && p.photos?.length) { b.image = p.photos[i % p.photos.length]; continue; }
    if (p.visuals === 'ai') {
      onStep({ label: `Creating picture ${i + 1} of ${beats.length}…`, progress: (i / beats.length) * 0.15 });
      const style = 'high quality, vivid colors, cinematic lighting, no text, no watermark';
      b.image = (await aiImage(`${b.imagePrompt || b.text}, ${style}`, Math.min(w, 768), Math.min(h, 1344), s, `beat_${p.id}_${i}`)) ?? undefined;
    }
  }
}

// ---------------------------------------------------------------- render

/** A readable file name part from the title (desktop users see the files in their Videos folder). */
const safeName = (t: string) => t.split(' | ')[0].replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'video';

let cancelled = false;
export function cancelRender() { cancelled = true; PuppetRenderer.cancel(); }

function listen(onStep: (st: Step) => void, base: number) {
  return PuppetRenderer.addListener('onProgress', (e) => {
    const label = e.stage === 'voices' ? 'Recording voices…' : e.stage === 'music' ? 'Mixing music…' : e.stage === 'frames' ? 'Animating…' : 'Finishing…';
    const local = e.stage === 'voices' ? e.progress * 0.15 : e.stage === 'music' ? 0.16 : e.stage === 'frames' ? 0.2 + e.progress * 0.79 : 1;
    onStep({ label, progress: base + (1 - base) * local });
  });
}

/** Makes (or re-makes) the video for a draft. The project is saved at every step, so nothing is lost. */
export async function makeVideo(id: string, s: Settings, onStep: (st: Step) => void): Promise<Project> {
  const p = await getProject(id);
  if (!p) throw new Error('Project not found.');
  cancelled = false;
  PuppetRenderer.askNotifications();
  p.status = 'rendering'; p.error = undefined;
  await saveProject(p);
  const [w, h] = aspectSize(p.aspect, s.hd);
  const out = newFilePath('videos', `${safeName(p.title)}_${p.id}_${Date.now()}.mp4`);
  let base = 0;
  try {
    if (p.mode === 'clips') {
      const spec = {
        width: w, height: h, fps: 30, output: enginePath(out), title: p.title, subtitles: s.subtitles,
        music: p.music ?? 'none', musicVolume: p.musicVolume ?? 0.6, fit: p.fit ?? 'cover', accent: p.accent ?? '#FFD60A',
        clips: (p.clips ?? []).map((c) => ({ path: c.uri, start: c.start, end: c.end, text: c.text, volume: c.volume })),
      };
      const sub = listen(onStep, 0);
      try { await PuppetRenderer.renderClips(JSON.stringify(spec)); } finally { sub.remove(); }
    } else {
      const story = p.story!;
      if (p.mode === 'puppet') {
        await prepareCharacters(story, s, (label) => onStep({ label, progress: 0.02 }));
      } else {
        await prepareFacelessPictures(p, s, onStep);
        base = p.visuals === 'ai' ? 0.15 : 0;
      }
      if (cancelled) throw new Error('cancelled');
      await saveProject(p);   // keep drawn pictures for re-renders
      const hosts = p.mode === 'puppet' && p.useHosts !== false ? HOSTS.map((x) => x.id) : [];
      const spec = {
        width: w, height: h, fps: p.minutes > 12 ? 20 : 24, output: enginePath(out), title: p.title,
        subtitles: s.subtitles, music: story.music, language: ttsLocale(p.language),
        style: p.mode === 'faceless' ? 'faceless' : 'cartoon',
        captionStyle: p.captionStyle ?? s.captionStyle, accent: p.accent ?? '#FFD60A',
        theatre: p.mode === 'puppet', hosts,
        narrator: { pitch: 1.0, rate: p.mode === 'faceless' ? 1.0 : 0.95 },
        characters: story.characters.map((c) => ({ id: c.id, name: c.name, image: c.image, builtin: c.builtin, color: c.color, voice: c.voice, scale: c.scale ?? 1 })),
        scenes: story.scenes,
      };
      const sub = listen(onStep, base);
      try { await PuppetRenderer.renderVideo(JSON.stringify(spec)); } finally { sub.remove(); }
    }
    // replace the old video file, if any
    if (p.file && p.file !== out) await deleteFile(p.file);
    p.file = out; p.status = 'done'; p.error = undefined;
    await saveProject(p);
    afterExportAd();
    return p;
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    p.status = cancelled || /cancel/i.test(msg) ? 'draft' : 'failed';
    p.error = p.status === 'draft' ? undefined : msg;
    await saveProject(p);
    throw e;
  }
}
