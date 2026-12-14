import { Directory, File, Paths } from 'expo-file-system';
import type { Project } from './types';

const dbFile = () => new File(Paths.document, 'projects.json');

export function videosDir() {
  const d = new Directory(Paths.document, 'videos');
  if (!d.exists) d.create();
  return d;
}

export function workDir() {
  const d = new Directory(Paths.cache, 'work');
  if (!d.exists) d.create();
  return d;
}

export function mediaDir() {
  const d = new Directory(Paths.document, 'media');
  if (!d.exists) d.create();
  return d;
}

/** Older versions saved projects without mode/status. */
function upgrade(p: any): Project {
  return {
    mode: 'puppet', status: p.file ? 'done' : 'draft', aspect: p.format === 'long' ? '16:9' : '9:16', minutes: 1,
    language: 'en-IN', updatedAt: p.createdAt ?? Date.now(), tags: [], description: '', ...p,
  };
}

let cache: Project[] | null = null;

export async function listProjects(): Promise<Project[]> {
  if (cache) return cache;
  const f = dbFile();
  if (!f.exists) return (cache = []);
  try {
    const list = (JSON.parse(await f.text()) as any[]).map(upgrade)
      .filter((p) => p.status !== 'done' || (p.file && new File(p.file).exists));
    // a render cannot survive the app being killed: mark it so the user can retry
    for (const p of list) if (p.status === 'rendering') { p.status = 'failed'; p.error = 'The app was closed while making this video. Tap "Make video" to try again.'; }
    return (cache = list.sort((a, b) => b.updatedAt - a.updatedAt));
  } catch {
    return (cache = []);
  }
}

const listeners = new Set<() => void>();
export function onProjectsChanged(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }

async function writeAll(list: Project[]) {
  cache = list;
  const f = dbFile();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(list));
  listeners.forEach((l) => l());
}

export async function saveProject(p: Project) {
  p.updatedAt = Date.now();
  const list = (await listProjects()).filter((x) => x.id !== p.id);
  list.unshift(p);
  await writeAll(list);
}

export async function getProject(id: string) {
  return (await listProjects()).find((p) => p.id === id);
}

export async function deleteProject(id: string) {
  const list = await listProjects();
  const p = list.find((x) => x.id === id);
  for (const uri of [p?.file, p?.thumbnail]) {
    if (!uri) continue;
    try { const f = new File(uri); if (f.exists) f.delete(); } catch {}
  }
  await writeAll(list.filter((x) => x.id !== id));
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
