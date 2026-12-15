// Web version. In the browser preview the video engine is not available; in Mia Studio for
// Windows (window.MIA_DESKTOP) the same calls go to the video maker running on the PC.
import type { ProgressEvent } from './index';

const desktop = typeof window !== 'undefined' && !!(window as any).MIA_DESKTOP;
const unsupported = () => Promise.reject(new Error('Video making runs in the Android app.'));

async function call<T = any>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Mia': '1' },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  const data = await res.json().catch(() => ({ error: `Error ${res.status}` }));
  if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
  return data as T;
}

const listeners = new Set<(e: ProgressEvent) => void>();

async function runJob(kind: 'video' | 'clips', specJson: string): Promise<string> {
  const { job } = await call<{ job: string }>('render', { kind, spec: JSON.parse(specJson) });
  for (;;) {
    await new Promise((r) => setTimeout(r, 500));
    const st = await call<{ stage: ProgressEvent['stage']; progress: number; done: boolean; error?: string; result?: string }>(`job/${job}`, undefined, 'GET');
    listeners.forEach((l) => l({ stage: st.stage, progress: st.progress }));
    if (st.done) {
      if (st.error) throw new Error(st.error);
      return st.result!;
    }
  }
}

const PuppetRenderer = desktop
  ? {
      renderVideo: (specJson: string) => runJob('video', specJson),
      renderClips: (specJson: string) => runJob('clips', specJson),
      cancel() { call('cancel').catch(() => {}); },
      removeBackground: async (inPath: string, outPath: string) => (await call('cutout', { input: inPath, output: outPath })).ref as string,
      drawCritter: async (kind: string, color: string, outPath: string) => (await call('critter', { kind, color, output: outPath })).ref as string,
      listVoices: () => Promise.resolve([]),
      frameAt: async (video: string, sec: number, outPath: string) => (await call('frame', { video, sec, output: outPath })).ref as string,
      duration: async (video: string) => (await call('duration', { video })).seconds as number,
      makeThumbnail: async (specJson: string) => (await call('thumbnail', { spec: JSON.parse(specJson) })).ref as string,
      isInstalled: () => false,
      shareVideo: () => 'not_installed',
      askNotifications() {},
      addListener: (_e: 'onProgress', cb: (e: ProgressEvent) => void) => { listeners.add(cb); return { remove() { listeners.delete(cb); } }; },
    }
  : {
      renderVideo: unsupported,
      renderClips: unsupported,
      cancel() {},
      removeBackground: unsupported,
      drawCritter: unsupported,
      listVoices: () => Promise.resolve([]),
      frameAt: unsupported,
      duration: () => Promise.resolve(0),
      makeThumbnail: unsupported,
      isInstalled: () => false,
      shareVideo: () => 'not_installed',
      askNotifications() {},
      addListener: () => ({ remove() {} }),
    };

export default PuppetRenderer;
