import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

export type ProgressEvent = { stage: 'voices' | 'music' | 'frames' | 'done'; progress: number };

type NativeModule = {
  /** Cartoon / puppet show / faceless video from a JSON spec. Resolves with the MP4 path. */
  renderVideo(specJson: string): Promise<string>;
  /** Trim + join the user's own clips. Resolves with the MP4 path. */
  renderClips(specJson: string): Promise<string>;
  cancel(): void;
  removeBackground(inPath: string, outPath: string): Promise<string>;
  drawCritter(kind: string, color: string, outPath: string): Promise<string>;
  listVoices(language: string): Promise<{ name: string; locale: string }[]>;
  frameAt(video: string, sec: number, outPath: string): Promise<string>;
  duration(video: string): Promise<number>;
  makeThumbnail(specJson: string): Promise<string>;
  isInstalled(pkg: string): boolean;
  /** Opens the app's share screen with the video. Returns "ok" or "not_installed". */
  shareVideo(path: string, pkg: string | null, title: string, text: string): string;
  askNotifications(): void;
  addListener(event: 'onProgress', cb: (e: ProgressEvent) => void): EventSubscription;
};

const PuppetRenderer = requireNativeModule<NativeModule>('PuppetRenderer');

export default PuppetRenderer;
