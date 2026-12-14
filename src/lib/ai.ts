import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Settings } from './settings';

/**
 * Text AI with automatic fallbacks, so stories follow the user's idea even with no key:
 *   1. the app's own server (holds the paid Gemini key; set "backendUrl")
 *   2. the user's own Gemini key (advanced setting)
 *   3. a free public writer (Pollinations, no key, rate-limited)
 * Callers fall back to the offline writer if all of these fail.
 */

export function backendUrl(s: Settings): string {
  const fromConfig = (Constants.expoConfig?.extra as { backendUrl?: string } | undefined)?.backendUrl ?? '';
  return (s.backendUrl || fromConfig).replace(/\/+$/, '');
}

let cachedId: string | null = null;
export async function deviceId(): Promise<string> {
  if (cachedId) return cachedId;
  const k = 'mia_device_id';
  let id = Platform.OS === 'web' ? globalThis.localStorage?.getItem(k) ?? null : await SecureStore.getItemAsync(k);
  if (!id) {
    id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(k, id); else await SecureStore.setItemAsync(k, id);
  }
  cachedId = id;
  return id;
}

/** Pulls the JSON object out of a model reply (handles ```json fences and chatter around it). */
export function parseJson<T = any>(text: string): T {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const a = cleaned.indexOf('{'); const b = cleaned.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('The AI reply was not JSON.');
  return JSON.parse(cleaned.slice(a, b + 1));
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error('The AI took too long.')), ms); })]);
  } finally { if (timer) clearTimeout(timer); }
}

async function viaBackend(base: string, prompt: string): Promise<string> {
  const res = await fetch(`${base}/v1/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-device-id': await deviceId() },
    body: JSON.stringify({ prompt, json: true }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Server error ${res.status}`);
  return String(body.text ?? '');
}

async function viaGemini(s: Settings, prompt: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.geminiModel || 'gemini-flash-latest')}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.geminiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 1.0 },
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `Gemini error ${res.status}`);
  return body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function viaFreeWriter(prompt: string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [
          { role: 'system', content: 'You are a careful writer. Reply with one JSON object only, no other text.' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
        seed: Math.floor(Math.random() * 1e6),
        private: true,
      }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(8000 * (attempt + 1)); continue; }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) throw new Error(`Free writer error ${res.status}`);
    const text = body?.choices?.[0]?.message?.content;
    if (typeof text === 'string' && text.includes('{')) return text;
    throw new Error('Free writer returned nothing.');
  }
  throw new Error('The free writer is busy. Please try again in a minute.');
}

export type AiSource = 'server' | 'gemini' | 'free';

/** Asks for a JSON answer. Throws only if every online writer failed. */
export async function generateJson<T = any>(prompt: string, s: Settings, timeoutMs = 120_000): Promise<{ data: T; source: AiSource }> {
  const errors: string[] = [];
  const base = backendUrl(s);
  if (base) {
    try { return { data: parseJson<T>(await withTimeout(viaBackend(base, prompt), timeoutMs)), source: 'server' }; }
    catch (e) { errors.push(`server: ${(e as Error).message}`); }
  }
  if (s.geminiKey) {
    try { return { data: parseJson<T>(await withTimeout(viaGemini(s, prompt), timeoutMs)), source: 'gemini' }; }
    catch (e) { errors.push(`gemini: ${(e as Error).message}`); }
  }
  try { return { data: parseJson<T>(await withTimeout(viaFreeWriter(prompt), timeoutMs)), source: 'free' }; }
  catch (e) { errors.push(`free: ${(e as Error).message}`); }
  throw new Error(errors.join(' | '));
}
