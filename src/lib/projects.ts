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

export async function listProjects(): Promise<Project[]> {
  const f = dbFile();
  if (!f.exists) return [];
  try {
    const list = JSON.parse(await f.text()) as Project[];
    return list.filter((p) => new File(p.file).exists).sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

async function writeAll(list: Project[]) {
  const f = dbFile();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(list));
}

export async function saveProject(p: Project) {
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
  if (p) {
    const f = new File(p.file);
    if (f.exists) f.delete();
  }
  await writeAll(list.filter((x) => x.id !== id));
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
