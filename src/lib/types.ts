/** Shared data shapes: what the writers produce, what the renderer consumes, what we save. */

export const BACKGROUNDS = ['park', 'room', 'classroom', 'beach', 'forest', 'jungle', 'night', 'space', 'underwater', 'snow', 'farm', 'city', 'track'] as const;
export const ACTIONS = ['idle', 'walk_in', 'walk_out', 'hop', 'dance', 'sad', 'angry', 'scared', 'surprised', 'run', 'fall', 'wave', 'spin', 'sleep', 'grow', 'shrink', 'think', 'hidden'] as const;
export const EFFECTS = ['none', 'confetti', 'hearts', 'rain', 'snow', 'stars', 'bubbles', 'zzz', 'wind'] as const;
export const MOODS = ['happy', 'calm', 'adventure', 'spooky', 'sleepy'] as const;
export const CRITTERS = ['cat', 'dog', 'bunny', 'bear', 'lion', 'bird', 'owl', 'elephant', 'monkey', 'panda', 'fox', 'pig', 'cow', 'mouse', 'frog', 'duck'] as const;

/** Video lengths offered for puppet shows (minutes). Long ones become several linked stories. */
export const PUPPET_LENGTHS = [3, 5, 10, 15, 20, 30] as const;
export const FACELESS_LENGTHS = [0.5, 1, 2, 3, 5, 10] as const;

export type Mode = 'puppet' | 'faceless' | 'clips';
export type Aspect = '9:16' | '16:9' | '1:1';

export type Voice = { pitch: number; rate: number; voiceName?: string };

export type StoryCharacter = {
  id: string;
  name: string;
  /** what to draw, e.g. "a small orange kitten with big green eyes" */
  look: string;
  /** closest built-in animal, used when no picture can be made */
  builtin?: string;
  color?: string;
  voice: Voice;
  /** filled in later: transparent PNG path on the phone */
  image?: string;
  /** the creator's own photo, before the puppet was cut out of it */
  photo?: string;
  scale?: number;
};

export type StoryBeat = {
  speaker: string;
  text: string;
  actions: Record<string, string>;
  effect: string;
  /** faceless: picture behind this line (file uri), and what it should show */
  image?: string;
  imagePrompt?: string;
};
export type StoryScene = { background: string; title?: string; beats: StoryBeat[] };

export type Story = {
  title: string;
  description: string;
  tags: string[];
  music: string;
  characters: StoryCharacter[];
  scenes: StoryScene[];
};

export type ClipItem = { uri: string; duration: number; start: number; end: number; text: string; volume: number };

export type ProjectStatus = 'draft' | 'rendering' | 'done' | 'failed';

export type Project = {
  id: string;
  mode: Mode;
  status: ProjectStatus;
  title: string;
  description: string;
  tags: string[];
  aspect: Aspect;
  minutes: number;
  language: string;
  createdAt: number;
  updatedAt: number;
  /** puppet + faceless */
  story?: Story;
  /** clips */
  clips?: ClipItem[];
  music?: string;
  musicVolume?: number;
  fit?: 'cover' | 'fit';
  captionStyle?: 'box' | 'bold';
  /** faceless: where pictures come from, and the user's own photos */
  visuals?: 'ai' | 'photos' | 'colors';
  photos?: string[];
  /** puppet: Mia & Arjun present the show */
  useHosts?: boolean;
  /** caption highlight colour */
  accent?: string;
  /** finished video (file:// uri) and optional custom thumbnail */
  file?: string;
  thumbnail?: string;
  error?: string;
  /** what the user asked for, so a draft can be re-written */
  idea?: string;
  youtubeId?: string;
};

export type PuppetRequest = {
  idea: string;
  minutes: number;
  aspect: Aspect;
  language: string;
  useHosts: boolean;          // Mia & Arjun present the show
  customCharacters: { name: string; image: string }[];
};

export type FacelessRequest = {
  topic: string;
  ownScript: string;          // if filled, used as-is (split into lines)
  minutes: number;
  aspect: Aspect;
  language: string;
  tone: 'fun' | 'calm' | 'dramatic' | 'informative';
  visuals: 'ai' | 'photos' | 'colors';
  photos: string[];
};

/** Voice / caption languages. Android's built-in voices cover all of these when installed. */
export const LANGUAGES: { code: string; label: string; native: string }[] = [
  { code: 'en-IN', label: 'English (India)', native: 'English' },
  { code: 'hi-IN', label: 'Hindi', native: 'हिन्दी' },
  { code: 'hinglish', label: 'Hinglish', native: 'Hinglish' },
  { code: 'ta-IN', label: 'Tamil', native: 'தமிழ்' },
  { code: 'te-IN', label: 'Telugu', native: 'తెలుగు' },
  { code: 'kn-IN', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'mr-IN', label: 'Marathi', native: 'मराठी' },
  { code: 'bn-IN', label: 'Bengali', native: 'বাংলা' },
  { code: 'gu-IN', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'en-US', label: 'English (US)', native: 'English (US)' },
];

/** The locale Android TTS should use for a language choice. */
export const ttsLocale = (code: string) => (code === 'hinglish' ? 'hi-IN' : code);

export const languageName = (code: string) => {
  const l = LANGUAGES.find((x) => x.code === code);
  if (!l) return 'English';
  if (code === 'hinglish') return 'Hinglish (Hindi words written in English letters, casual Indian style)';
  return `${l.label} (${l.native} script)`;
};

export const aspectSize = (a: Aspect, hd: boolean): [number, number] => {
  const base = hd ? 1080 : 720;
  if (a === '9:16') return [base, Math.round((base * 16) / 9)];
  if (a === '16:9') return [Math.round((base * 16) / 9), base];
  return [base, base];
};
