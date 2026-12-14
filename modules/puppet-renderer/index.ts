import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

export type ProgressEvent = { stage: 'voices' | 'music' | 'frames' | 'done'; progress: number };

type NativeModule = {
  renderVideo(specJson: string): Promise<string>;
  cancel(): void;
  removeBackground(inPath: string, outPath: string): Promise<string>;
  drawCritter(kind: string, color: string, outPath: string): Promise<string>;
  listVoices(language: string): Promise<{ name: string; locale: string }[]>;
  addListener(event: 'onProgress', cb: (e: ProgressEvent) => void): EventSubscription;
};

const PuppetRenderer = requireNativeModule<NativeModule>('PuppetRenderer');

export default PuppetRenderer;
