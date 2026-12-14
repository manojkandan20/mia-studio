import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import PuppetRenderer from '@modules/puppet-renderer';
import { backendUrl, deviceId } from './ai';
import { workDir } from './projects';
import type { Settings } from './settings';

/** Downloads an AI picture to the phone. Uses the app's server if set, else the free Pollinations service. */
export async function aiImage(prompt: string, w: number, h: number, s: Settings, name: string): Promise<string | null> {
  const seed = Math.floor(Math.random() * 1e6);
  const base = backendUrl(s);
  try {
    const res = base
      ? await expoFetch(`${base}/v1/image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-device-id': await deviceId() },
          body: JSON.stringify({ prompt, width: w, height: h, seed }),
        })
      : await expoFetch(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&nologo=true&seed=${seed}`);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 5000) return null;
    const f = new File(workDir(), `${name}_${seed}.jpg`);
    if (f.exists) f.delete();
    f.create();
    await f.write(bytes);
    return f.uri;
  } catch {
    return null;
  }
}

/** A cartoon character picture with the background removed (transparent PNG). */
export async function characterPicture(look: string, s: Settings, id: string): Promise<string | null> {
  const prompt = `${look}, full body, standing, facing the viewer, cute 2D children's cartoon puppet character, flat bright colors, thick clean outlines, plain pure white background, no shadow, no text`;
  const raw = await aiImage(prompt, 640, 896, s, `raw_${id}`);
  if (!raw) return null;
  try {
    const out = new File(workDir(), `char_${id}_${Date.now()}.png`);
    return 'file://' + (await PuppetRenderer.removeBackground(raw, out.uri));
  } catch {
    return null;
  }
}
