import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import type { Project } from './types';

const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
let configured = false;

function configure() {
  if (configured) return;
  GoogleSignin.configure({ scopes: [SCOPE] });
  configured = true;
}

export async function youtubeAccount(): Promise<string | null> {
  configure();
  return GoogleSignin.getCurrentUser()?.user.email ?? null;
}

export async function signOutYouTube() {
  configure();
  await GoogleSignin.signOut();
}

async function accessToken(): Promise<string> {
  configure();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  if (GoogleSignin.hasPreviousSignIn()) {
    await GoogleSignin.signInSilently();
  } else {
    const r = await GoogleSignin.signIn();
    if (!isSuccessResponse(r)) throw new Error('Sign-in was cancelled');
  }
  const { accessToken } = await GoogleSignin.getTokens();
  return accessToken;
}

export type UploadOptions = { title: string; description: string; tags: string[]; madeForKids: boolean; privacy: 'private' | 'unlisted' | 'public' };

/** Resumable upload to the signed-in user's own channel. Returns the YouTube video id. */
export async function uploadToYouTube(p: Project, o: UploadOptions): Promise<string> {
  const token = await accessToken();
  const file = new File(p.file);
  const isShort = p.format === 'short';
  const description = isShort && !/#shorts/i.test(o.description) ? `${o.description}\n#shorts` : o.description;
  const meta = {
    snippet: { title: o.title.slice(0, 100), description: description.slice(0, 4900), tags: o.tags.slice(0, 15), categoryId: '1' },
    status: { privacyStatus: o.privacy, selfDeclaredMadeForKids: o.madeForKids, embeddable: true },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4',
      'X-Upload-Content-Length': String(file.size),
    },
    body: JSON.stringify(meta),
  });
  if (!init.ok) {
    if (init.status === 401) await GoogleSignin.clearCachedAccessToken(token);
    throw new Error(`YouTube refused the upload (${init.status}): ${(await init.text()).slice(0, 300)}`);
  }
  const location = init.headers.get('location');
  if (!location) throw new Error('YouTube did not return an upload address');
  const put = await expoFetch(location, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: file });
  const body = await put.json();
  if (!put.ok || !body?.id) throw new Error(`Upload failed (${put.status}): ${JSON.stringify(body).slice(0, 300)}`);
  return body.id as string;
}
