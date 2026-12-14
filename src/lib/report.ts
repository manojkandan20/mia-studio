import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import { backendUrl, deviceId } from './ai';
import type { Settings } from './settings';
import type { Project } from './types';

/** Address for reports when no server is set up. Fill in before publishing on Play. */
export const SUPPORT_EMAIL = (Constants.expoConfig?.extra as { supportEmail?: string } | undefined)?.supportEmail ?? '';

/**
 * In-app report for AI-made content (required by Google Play's AI-generated content policy).
 * Sends to the app's server if there is one, otherwise opens an email.
 */
export async function reportContent(p: Project, reason: string, s: Settings): Promise<'sent' | 'email'> {
  const body = { reason, projectId: p.id, mode: p.mode, title: p.title, idea: p.idea ?? '', device: await deviceId() };
  const base = backendUrl(s);
  if (base) {
    try {
      const r = await fetch(`${base}/v1/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) return 'sent';
    } catch {}
  }
  const subject = encodeURIComponent('Mia Studio content report');
  const text = encodeURIComponent(`Reason: ${reason}\nVideo: ${p.title}\nIdea: ${p.idea ?? ''}\nID: ${p.id}`);
  await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${text}`);
  return 'email';
}
