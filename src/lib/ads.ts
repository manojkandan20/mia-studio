import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import mobileAds, {
  AdEventType, AdsConsent, InterstitialAd, MaxAdContentRating, RewardedAd, RewardedAdEventType,
} from 'react-native-google-mobile-ads';

/**
 * Ads policy (from the market research):
 * - never during editing, never before the first video is finished;
 * - rewarded ads are always the user's choice, and only for costly AI extras (AI pictures);
 * - a free daily allowance of AI extras before any ad is asked for;
 * - at most one interstitial after a finished export, spaced at least 4 minutes apart;
 * - if an ad fails to load, the user is never blocked.
 */
const units = (Constants.expoConfig?.extra as any)?.admob ?? {};
const REWARDED: string = units.rewarded ?? 'ca-app-pub-3940256099942544/5224354917';
const INTERSTITIAL: string = units.interstitial ?? 'ca-app-pub-3940256099942544/1033173712';
const FREE_AI_PER_DAY = 2;

let started: Promise<void> | null = null;
export function startAds() {
  if (!started) {
    started = (async () => {
      try { await AdsConsent.gatherConsent(); } catch {}
      await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.G, tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
      await mobileAds().initialize();
    })().catch(() => {});
  }
  return started;
}

const today = () => new Date().toISOString().slice(0, 10);
async function counter(key: string) {
  const raw = await SecureStore.getItemAsync(key);
  const v = raw ? JSON.parse(raw) : null;
  return v?.day === today() ? (v.n as number) : 0;
}
async function bump(key: string) {
  await SecureStore.setItemAsync(key, JSON.stringify({ day: today(), n: (await counter(key)) + 1 }));
}

/** How many AI-picture videos are still free today. */
export async function freeAiLeft() {
  return Math.max(0, FREE_AI_PER_DAY - (await counter('mia_ai_uses')));
}

export async function consumeFreeAi() { await bump('mia_ai_uses'); }

/** Shows a rewarded ad. Resolves true if the reward was earned, or if no ad could be shown (never blocks). */
export async function showRewarded(): Promise<boolean> {
  await startAds();
  return new Promise((resolve) => {
    let earned = false; let done = false;
    const finish = (v: boolean) => { if (!done) { done = true; subs.forEach((u) => u()); resolve(v); } };
    const ad = RewardedAd.createForAdRequest(REWARDED);
    const subs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => { ad.show().catch(() => finish(true)); }),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true; }),
      ad.addAdEventListener(AdEventType.CLOSED, () => finish(earned)),
      ad.addAdEventListener(AdEventType.ERROR, () => finish(true)),
    ];
    setTimeout(() => finish(true), 15_000);   // slow network: don't keep the user waiting
    ad.load();
  });
}

let lastInterstitial = 0;
/** After a finished export only. Skipped for the very first video and if one was shown recently. */
export async function afterExportAd() {
  try {
    const total = Number((await SecureStore.getItemAsync('mia_exports_ever')) ?? '0') + 1;
    await SecureStore.setItemAsync('mia_exports_ever', String(total));
    if (total < 2 || Date.now() - lastInterstitial < 4 * 60_000) return;
    await startAds();
    const ad = InterstitialAd.createForAdRequest(INTERSTITIAL);
    const unsub = ad.addAdEventListener(AdEventType.LOADED, () => { lastInterstitial = Date.now(); ad.show().catch(() => {}); unsub(); });
    ad.load();
  } catch {}
}
