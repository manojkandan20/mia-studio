import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { getLocales } from 'expo-localization';

export type Settings = {
  /** app text language */
  uiLanguage: 'en' | 'hi';
  /** default voice + caption language for new videos */
  language: string;
  hd: boolean;
  subtitles: boolean;
  captionStyle: 'box' | 'bold';
  madeForKids: boolean;
  /** optional: own Gemini key (advanced). Normally the app's server writes stories. */
  geminiKey: string;
  geminiModel: string;
  /** optional override of the app's server address */
  backendUrl: string;
  onboarded: boolean;
  /** user confirmed they are 18+ (required by the AI services' terms) */
  adult: boolean;
};

const deviceHindi = (() => {
  try { return getLocales()[0]?.languageCode === 'hi'; } catch { return false; }
})();

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: deviceHindi ? 'hi' : 'en',
  language: deviceHindi ? 'hi-IN' : 'en-IN',
  hd: false,
  subtitles: true,
  captionStyle: 'box',
  madeForKids: true,
  geminiKey: '',
  geminiModel: 'gemini-flash-latest',
  backendUrl: '',
  onboarded: false,
  adult: false,
};

const KEY = 'mia_studio_settings';

async function read(): Promise<Settings> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

async function write(s: Settings) {
  const raw = JSON.stringify(s);
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, raw);
  else await SecureStore.setItemAsync(KEY, raw);
}

/** Non-React access (pipelines). */
export const loadSettings = read;

type Ctx = { settings: Settings; ready: boolean; update: (patch: Partial<Settings>) => Promise<void> };
const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, ready: false, update: async () => {} });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  useEffect(() => { read().then((s) => { setSettings(s); setReady(true); }); }, []);
  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings((cur) => ({ ...cur, ...patch }));
    await write({ ...(await read()), ...patch });
  }, []);
  return <SettingsContext.Provider value={{ settings, ready, update }}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
