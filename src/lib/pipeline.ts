import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import PuppetRenderer from '../../modules/puppet-renderer';
import { newId, saveProject, videosDir, workDir } from './projects';
import type { Settings } from './settings';
import { writeStoryOffline, writeStoryWithGemini } from './story';
import type { CreateRequest, Project, Story, StoryCharacter } from './types';

export type Step = { video: number; of: number; label: string; progress: number };

const bundled: Record<string, number> = {
  mia: require('../../assets/characters/mia.png'),
  arjun: require('../../assets/characters/arjun.png'),
};

async function bundledPath(id: string) {
  const a = Asset.fromModule(bundled[id]);
  await a.downloadAsync();
  return a.localUri!;
}

/** Free picture generator (Pollinations). Returns null if it fails, so we can fall back. */
async function aiPicture(c: StoryCharacter, s: Settings): Promise<string | null> {
  const prompt = `${c.look}, full body, standing, facing the viewer, cute 2D children's cartoon character, flat bright colors, thick clean outlines, plain pure white background, no shadow, no text`;
  const seed = Math.floor(Math.random() * 1e6);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=640&height=896&nologo=true&seed=${seed}`;
  try {
    const res = await expoFetch(url, { headers: s.pollinationsToken ? { Authorization: `Bearer ${s.pollinationsToken}` } : {} });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 5000) return null;
    const raw = new File(workDir(), `raw_${c.id}_${seed}.jpg`);
    if (raw.exists) raw.delete();
    raw.create();
    await raw.write(bytes);
    const out = new File(workDir(), `char_${c.id}_${seed}.png`);
    return 'file://' + (await PuppetRenderer.removeBackground(raw.uri, out.uri));
  } catch {
    return null;
  }
}

async function prepareCharacters(story: Story, s: Settings, online: boolean, onStep: (l: string) => void) {
  for (const c of story.characters) {
    if (c.image) continue;
    if (bundled[c.id]) { c.image = await bundledPath(c.id); continue; }
    if (online) {
      onStep(`Drawing ${c.name}…`);
      const img = await aiPicture(c, s);
      if (img) { c.image = img; continue; }
    }
    // offline / failed: a built-in cartoon animal, or Mia/Arjun-style kid for people
    if (c.builtin) {
      const out = new File(workDir(), `critter_${c.id}.png`);
      c.image = 'file://' + (await PuppetRenderer.drawCritter(c.builtin, c.color ?? '#F4A261', out.uri));
    } else {
      c.image = await bundledPath(/girl|she|her/i.test(c.look) ? 'mia' : 'arjun');
    }
  }
}

export async function generateVideos(req: CreateRequest, s: Settings, onStep: (st: Step) => void): Promise<Project[]> {
  const done: Project[] = [];
  const titles: string[] = [];
  for (let i = 0; i < req.count; i++) {
    const step = (label: string, progress = 0) => onStep({ video: i + 1, of: req.count, label, progress });
    // 1. story
    step('Writing the story…');
    let story: Story;
    let online = true;
    if (s.geminiKey) {
      try {
        story = await writeStoryWithGemini(req, i, titles, s);
      } catch (e) {
        step(`AI writer failed (${(e as Error).message.slice(0, 60)}), using offline writer…`);
        story = writeStoryOffline(req, i); online = false;
      }
    } else {
      story = writeStoryOffline(req, i);
    }
    titles.push(story.title);
    // 2. characters
    await prepareCharacters(story, s, online, (l) => step(l));
    // 3. render
    const portrait = req.format === 'short';
    const [w, h] = s.hd ? (portrait ? [1080, 1920] : [1920, 1080]) : (portrait ? [720, 1280] : [1280, 720]);
    const out = new File(videosDir(), `${newId()}.mp4`);
    const spec = {
      width: w, height: h, fps: 24, output: out.uri.replace('file://', ''), title: story.title,
      subtitles: s.subtitles, music: story.music, language: req.language,
      narrator: { pitch: 1.0, rate: 0.95 },
      characters: story.characters.map((c) => ({ id: c.id, name: c.name, image: c.image?.replace('file://', ''), builtin: c.builtin, color: c.color, voice: c.voice, scale: c.scale ?? 1 })),
      scenes: story.scenes,
    };
    const sub = PuppetRenderer.addListener('onProgress', (e) => {
      const label = e.stage === 'voices' ? 'Recording voices…' : e.stage === 'music' ? 'Mixing music…' : e.stage === 'frames' ? 'Animating…' : 'Finishing…';
      const base = e.stage === 'voices' ? 0 : e.stage === 'music' ? 0.15 : e.stage === 'frames' ? 0.2 : 1;
      const span = e.stage === 'voices' ? 0.15 : e.stage === 'frames' ? 0.8 : 0.05;
      step(label, Math.min(1, base + e.progress * span));
    });
    try {
      await PuppetRenderer.renderVideo(JSON.stringify(spec));
    } finally {
      sub.remove();
    }
    const project: Project = {
      id: newId(), title: story.title, description: story.description, tags: story.tags,
      file: out.uri, format: req.format, createdAt: Date.now(), story,
    };
    await saveProject(project);
    done.push(project);
  }
  return done;
}
