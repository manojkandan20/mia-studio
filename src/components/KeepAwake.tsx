import { useKeepAwake } from 'expo-keep-awake';

/** Keeps the screen on while a video is being made (Android). */
export function KeepAwake() { useKeepAwake(); return null; }
