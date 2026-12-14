import { useCallback } from 'react';
import { useSettings } from './settings';
import { hi } from './i18n-hi';

/**
 * App text in English (the keys) and Hindi. Use t('English text', { n: 3 }) for "{n}" placeholders.
 * Missing translations fall back to English, so nothing is ever blank.
 */
export function translate(lang: 'en' | 'hi', key: string, vars?: Record<string, string | number>) {
  let s = lang === 'hi' ? hi[key] ?? key : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function useT() {
  const { settings } = useSettings();
  return useCallback((key: string, vars?: Record<string, string | number>) => translate(settings.uiLanguage, key, vars), [settings.uiLanguage]);
}
