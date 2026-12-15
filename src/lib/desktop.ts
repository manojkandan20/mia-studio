import { Platform } from 'react-native';

/**
 * Mia Studio for Windows: the same app in a desktop window, with a small program on the PC
 * (desktop/server.py) that makes the videos. It marks the page with window.MIA_DESKTOP.
 */
export const isDesktop = Platform.OS === 'web' && typeof window !== 'undefined' && !!(window as any).MIA_DESKTOP;

/** Videos can be made here: on the phone, or in the desktop app. */
export const canMakeVideos = Platform.OS !== 'web' || isDesktop;

export async function desk<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Mia': '1' },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({ error: `Error ${res.status}` }));
  if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
  return data as T;
}

/**
 * Pictures and videos picked in the desktop window arrive as temporary browser links:
 * copy them to the PC so projects keep working after the window is closed.
 */
export async function keepFile(uri: string, name = 'file'): Promise<string> {
  if (!isDesktop || !/^(blob:|data:)/.test(uri)) return uri;
  const blob = await (await fetch(uri)).blob();
  const ext = (blob.type.split('/')[1] ?? 'bin').replace('jpeg', 'jpg').replace('quicktime', 'mov').split(';')[0];
  const res = await fetch(`/api/upload?name=${encodeURIComponent(`${name}.${ext}`)}`, {
    method: 'POST', headers: { 'X-Mia': '1' }, body: blob,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Could not save the file.');
  return data.ref as string;
}

/** Shows the file in File Explorer. */
export const revealFile = (ref?: string) => desk('reveal', { ref });
/** Opens a web page in the normal browser (YouTube Studio, Instagram, ...). */
export const openInBrowser = (url: string) => desk('open', { url });

let beating = false;
/** Tells the PC program the window is still open (it closes itself a few minutes after). */
export function startHeartbeat() {
  if (!isDesktop || beating) return;
  beating = true;
  const beat = () => { desk('ping').catch(() => {}); };
  beat();
  setInterval(beat, 30_000);
}
