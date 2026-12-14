/** The story format the AI (or the offline writer) produces, and the renderer consumes. */

export const BACKGROUNDS = ['park', 'room', 'classroom', 'beach', 'forest', 'jungle', 'night', 'space', 'underwater', 'snow', 'farm', 'city', 'track'] as const;
export const ACTIONS = ['idle', 'walk_in', 'walk_out', 'hop', 'dance', 'sad', 'angry', 'scared', 'surprised', 'run', 'fall', 'wave', 'spin', 'sleep', 'grow', 'shrink', 'think', 'hidden'] as const;
export const EFFECTS = ['none', 'confetti', 'hearts', 'rain', 'snow', 'stars', 'bubbles', 'zzz', 'wind'] as const;
export const MOODS = ['happy', 'calm', 'adventure', 'spooky', 'sleepy'] as const;
export const CRITTERS = ['cat', 'dog', 'bunny', 'bear', 'lion', 'bird', 'owl', 'elephant', 'monkey', 'panda', 'fox', 'pig', 'cow', 'mouse', 'frog', 'duck'] as const;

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
  scale?: number;
};

export type StoryBeat = { speaker: string; text: string; actions: Record<string, string>; effect: string };
export type StoryScene = { background: string; title?: string; beats: StoryBeat[] };

export type Story = {
  title: string;
  description: string;
  tags: string[];
  music: string;
  characters: StoryCharacter[];
  scenes: StoryScene[];
};

export type Format = 'short' | 'long';

export type Project = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  file: string;          // file:// uri of the mp4
  thumbnailTime?: number;
  format: Format;
  createdAt: number;
  story: Story;
  youtubeId?: string;
};

export type CreateRequest = {
  idea: string;
  count: number;          // how many different videos
  minutes: number;        // target length of each
  format: Format;
  useMainCast: boolean;   // include Mia & Arjun
  customCharacters: { name: string; image: string }[];
  language: string;
};
