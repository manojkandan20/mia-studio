import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import PuppetRenderer from '@modules/puppet-renderer';
import { isDesktop, openInBrowser, revealFile } from './desktop';
import type { Project } from './types';

export type Target = { id: string; label: string; pkg: string | null; icon: string; color: string; web?: string };

/** Apps we can hand a finished video to. No sign-in or API quota needed. */
export const TARGETS: Target[] = [
  { id: 'youtube', label: 'YouTube', pkg: 'com.google.android.youtube', icon: 'youtube', color: '#FF0000', web: 'https://www.youtube.com/upload' },
  { id: 'instagram', label: 'Instagram', pkg: 'com.instagram.android', icon: 'instagram', color: '#C13584', web: 'https://www.instagram.com/' },
  { id: 'whatsapp', label: 'WhatsApp', pkg: 'com.whatsapp', icon: 'whatsapp', color: '#25D366', web: 'https://web.whatsapp.com/' },
  { id: 'facebook', label: 'Facebook', pkg: 'com.facebook.katana', icon: 'facebook', color: '#1877F2', web: 'https://www.facebook.com/' },
  { id: 'more', label: 'More apps', pkg: null, icon: 'share-variant', color: '#6B7280' },
];

export function shareText(p: Project) {
  return `${p.title}\n\n${p.description}`.trim();
}

/**
 * Copies the title + description (so the user can paste them in the upload screen),
 * then opens the chosen app with the video attached.
 */
export async function shareTo(p: Project, t: Target): Promise<'ok' | 'not_installed'> {
  if (!p.file) throw new Error('Make the video first.');
  await Clipboard.setStringAsync(shareText(p));
  if (isDesktop) {
    // the PC has no share screen: show the video in File Explorer and open the site's upload page
    await revealFile(p.file);
    if (t.web) await openInBrowser(t.web);
    return 'ok';
  }
  if (Platform.OS !== 'android') {
    await Sharing.shareAsync(p.file, { mimeType: 'video/mp4', dialogTitle: p.title });
    return 'ok';
  }
  return PuppetRenderer.shareVideo(p.file, t.pkg, p.title, shareText(p)) as 'ok' | 'not_installed';
}
