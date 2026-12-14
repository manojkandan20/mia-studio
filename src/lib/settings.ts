import * as SecureStore from 'expo-secure-store';

export type Settings = {
  geminiKey: string;
  geminiModel: string;
  pollinationsToken: string;
  language: string;
  hd: boolean;
  subtitles: boolean;
  madeForKids: boolean;
  privacy: 'private' | 'unlisted' | 'public';
};

export const DEFAULT_SETTINGS: Settings = {
  geminiKey: '',
  geminiModel: 'gemini-flash-latest',
  pollinationsToken: '',
  language: 'en-IN',
  hd: false,
  subtitles: true,
  madeForKids: true,
  privacy: 'private',
};

const KEY = 'mia_studio_settings';

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(s));
}
