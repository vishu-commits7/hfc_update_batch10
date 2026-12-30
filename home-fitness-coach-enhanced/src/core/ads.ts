/**
 * Google AdMob integration for APEX PULSE (Android / Capacitor 8).
 *
 * Production App ID (configured in android/app/src/main/AndroidManifest.xml):
 *   ca-app-pub-7855577302738454~7437572004
 *
 * Production Ad Unit IDs (can be overridden via VITE_ADMOB_* env vars).
 * To test safely on your own phone without risking invalid ad clicks, build
 * with `VITE_ADMOB_USE_TEST_ADS=1`.
 */
import { Capacitor } from "@capacitor/core";
import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPosition,
  BannerAdSize,
  MaxAdContentRating,
  RewardAdPluginEvents,
} from "@capacitor-community/admob";
import { DEMO } from "./demo";

export const ADMOB_APP_ID = "ca-app-pub-7855577302738454~7437572004";

// Live production Ad Unit IDs for APEX PULSE
const DEFAULT_BANNER_ID = "ca-app-pub-7855577302738454/3070229776";
const DEFAULT_INTERSTITIAL_ID = "ca-app-pub-7855577302738454/9633291209";
const DEFAULT_REWARDED_ID = "ca-app-pub-7855577302738454/5696393116";

// Official Google AdMob Android test unit IDs (used when VITE_ADMOB_USE_TEST_ADS=1)
const TEST_BANNER_ID = "ca-app-pub-3940256099942544/6300978111";
const TEST_INTERSTITIAL_ID = "ca-app-pub-3940256099942544/1033173712";
const TEST_REWARDED_ID = "ca-app-pub-3940256099942544/5224354917";

const FORCE_TEST_ADS = (import.meta.env.VITE_ADMOB_USE_TEST_ADS as string | undefined) === "1";

const BANNER_ID = FORCE_TEST_ADS
  ? TEST_BANNER_ID
  : ((import.meta.env.VITE_ADMOB_BANNER_ID as string | undefined)?.trim() || DEFAULT_BANNER_ID);
const INTERSTITIAL_ID = FORCE_TEST_ADS
  ? TEST_INTERSTITIAL_ID
  : ((import.meta.env.VITE_ADMOB_INTERSTITIAL_ID as string | undefined)?.trim() || DEFAULT_INTERSTITIAL_ID);
const REWARDED_ID = FORCE_TEST_ADS
  ? TEST_REWARDED_ID
  : ((import.meta.env.VITE_ADMOB_REWARDED_ID as string | undefined)?.trim() || DEFAULT_REWARDED_ID);

// Respectful interstitial guardrails: skip workout #1, every 2nd workout, 4-min minimum cooldown.
const INTERSTITIAL_COOLDOWN_MS = 4 * 60 * 1000;

export const adsSupported = () =>
  !DEMO && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

export type RewardedAdState = "idle" | "loading" | "ready" | "unavailable";

let initPromise: Promise<boolean> | null = null;
let ready = false;
let canRequestAds = false;
let useNpa = false;
let bannerShown = false;
let bannerMargin = -1;
let interstitialLoaded = false;
let lastInterstitialAt = 0;

let rewardedLoaded = false;
let rewardedLoading = false;
let rewardedInFlight = false;
let rewardedRetries = 0;
let rewardedRetryTimer: number | null = null;
let rewardedState: RewardedAdState = "idle";
const rewardedListeners = new Set<(s: RewardedAdState) => void>();
const MAX_REWARDED_RETRIES = 4;

function setRewardedState(next: RewardedAdState) {
  if (rewardedState === next) return;
  rewardedState = next;
  rewardedListeners.forEach((cb) => cb(next));
}

export function getRewardedState(): RewardedAdState {
  return rewardedState;
}

export function subscribeRewardedState(cb: (s: RewardedAdState) => void): () => void {
  rewardedListeners.add(cb);
  cb(rewardedState);
  return () => {
    rewardedListeners.delete(cb);
  };
}

function scheduleRewardedRetry() {
  if (rewardedRetryTimer !== null || rewardedRetries >= MAX_REWARDED_RETRIES) return;
  const delayMs = 15_000 * Math.pow(2, rewardedRetries); // 15s, 30s, 60s, 120s
  rewardedRetries += 1;
  rewardedRetryTimer = window.setTimeout(() => {
    rewardedRetryTimer = null;
    void preloadRewarded();
  }, delayMs);
}

export async function preloadRewarded(): Promise<boolean> {
  if (!adsSupported() || !canRequestAds) return false;
  if (rewardedLoaded) {
    setRewardedState("ready");
    return true;
  }
  if (rewardedLoading) return false;
  rewardedLoading = true;
  setRewardedState("loading");
  try {
    await AdMob.prepareRewardVideoAd({
      adId: REWARDED_ID,
      isTesting: FORCE_TEST_ADS,
      npa: useNpa,
      immersiveMode: true,
    });
    rewardedLoaded = true;
    rewardedRetries = 0;
    setRewardedState("ready");
    return true;
  } catch {
    rewardedLoaded = false;
    setRewardedState("unavailable");
    scheduleRewardedRetry();
    return false;
  } finally {
    rewardedLoading = false;
  }
}

/**
 * Initializes the Google Mobile Ads SDK and runs UMP user consent (required for EEA/UK).
 * Safe to call multiple times; returns true if ads may be requested.
 */
export function initAds(): Promise<boolean> {
  if (!adsSupported()) return Promise.resolve(false);
  if (ready) return Promise.resolve(canRequestAds);
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await AdMob.initialize({
        maxAdContentRating: MaxAdContentRating.General,
      });

      try {
        let info = await AdMob.requestConsentInfo();
        if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
          info = await AdMob.showConsentForm();
        }
        canRequestAds = info.canRequestAds !== false;
        useNpa = info.status === AdmobConsentStatus.UNKNOWN || info.status === AdmobConsentStatus.REQUIRED;
      } catch {
        // Offline or region without GDPR message configured: fall back to non-personalized ads.
        canRequestAds = true;
        useNpa = true;
      }

      ready = true;
      if (canRequestAds) {
        void preloadInterstitial();
        void preloadRewarded();
      }
      return canRequestAds;
    } catch {
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

/** Shows or removes the anchored adaptive banner ad above the mobile dock. */
export async function setBannerVisible(visible: boolean, bottomMarginDp = 76): Promise<void> {
  if (!adsSupported()) return;

  if (!visible) {
    if (!bannerShown) return;
    bannerShown = false;
    bannerMargin = -1;
    try {
      await AdMob.removeBanner();
    } catch {
      /* ignore if already removed */
    }
    return;
  }

  const allowed = await initAds();
  if (!allowed) return;
  if (bannerShown && bannerMargin === bottomMarginDp) return;

  try {
    if (bannerShown) {
      await AdMob.removeBanner().catch(() => {});
    }
    await AdMob.showBanner({
      adId: BANNER_ID,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: bottomMarginDp,
      isTesting: FORCE_TEST_ADS,
      npa: useNpa,
    });
    bannerShown = true;
    bannerMargin = bottomMarginDp;
  } catch {
    bannerShown = false;
  }
}

async function preloadInterstitial(): Promise<void> {
  if (!adsSupported() || !canRequestAds || interstitialLoaded) return;
  try {
    await AdMob.prepareInterstitial({
      adId: INTERSTITIAL_ID,
      isTesting: FORCE_TEST_ADS,
      npa: useNpa,
      immersiveMode: true,
    });
    interstitialLoaded = true;
  } catch {
    interstitialLoaded = false;
  }
}

/**
 * Shows a respectful post-workout interstitial ad only if:
 * - ads are allowed and user is not ad-free (Pro)
 * - not blocked by a Level-Up / Trophy / Review overlay
 * - workout count >= 2 and even (every 2nd finished workout)
 * - at least 4 minutes have passed since the last interstitial
 */
export async function showPostWorkoutInterstitial(
  totalWorkoutsAfterLog: number,
  adFree: boolean,
  hasActiveOverlay = false,
): Promise<boolean> {
  if (adFree || hasActiveOverlay || !adsSupported()) return false;
  if (totalWorkoutsAfterLog < 2 || totalWorkoutsAfterLog % 2 !== 0) return false;
  if (Date.now() - lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) return false;

  const allowed = await initAds();
  if (!allowed) return false;

  try {
    if (!interstitialLoaded) {
      await preloadInterstitial();
    }
    if (!interstitialLoaded) return false;
    await AdMob.showInterstitial();
    lastInterstitialAt = Date.now();
    interstitialLoaded = false;
    void preloadInterstitial();
    return true;
  } catch {
    interstitialLoaded = false;
    void preloadInterstitial();
    return false;
  }
}

/**
 * Presents an opt-in rewarded video ad and resolves `true` only if the user earns the reward.
 * Returns `true` automatically for ad-free Pro users and on non-native web preview so the
 * recovery routine remains testable without breaking UX.
 */
export async function showRewardedAd(adFree = false): Promise<{ earned: boolean; reason?: string }> {
  if (adFree) return { earned: true };
  if (!adsSupported()) return { earned: true };
  if (rewardedInFlight) {
    return { earned: false, reason: "Reward video is already open." };
  }

  const allowed = await initAds();
  if (!allowed) {
    return { earned: false, reason: "Reward video is preparing — try again in a moment." };
  }

  // Use preloaded ad when ready; otherwise make one fresh load attempt right now.
  if (!rewardedLoaded) {
    const loadedNow = await preloadRewarded();
    if (!loadedNow) {
      return { earned: false, reason: "Reward video is preparing — try again in a moment." };
    }
  }

  rewardedInFlight = true;
  let earned = false;
  let rewardedListener: { remove: () => Promise<void> } | null = null;
  let dismissedListener: { remove: () => Promise<void> } | null = null;
  let failedListener: { remove: () => Promise<void> } | null = null;
  let timeoutId: number | null = null;

  let settle!: () => void;
  const finished = new Promise<void>((resolve) => {
    settle = resolve;
  });

  try {
    rewardedListener = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
      earned = true;
    });
    dismissedListener = await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => settle());
    failedListener = await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => settle());

    rewardedLoaded = false;
    setRewardedState("loading");
    const showPromise = AdMob.showRewardVideoAd().then(() =>
      Promise.race([
        finished,
        new Promise<void>((resolve) => { window.setTimeout(resolve, 1200); }),
      ]),
    );
    const hardTimeout = new Promise<void>((_, reject) => {
      timeoutId = window.setTimeout(() => reject(new Error("ad_timeout")), 90_000);
    });
    await Promise.race([showPromise, hardTimeout]);
    return earned
      ? { earned: true }
      : { earned: false, reason: "Watch the full video to unlock this pack for today." };
  } catch {
    return { earned: false, reason: "Reward video is preparing — try again in a moment." };
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    rewardedInFlight = false;
    await rewardedListener?.remove().catch(() => {});
    await dismissedListener?.remove().catch(() => {});
    await failedListener?.remove().catch(() => {});
    // Preload the next rewarded video immediately so follow-up unlocks feel instant.
    rewardedRetries = 0;
    void preloadRewarded();
  }
}

/** Opens Google's UMP privacy/consent options form (e.g., from Settings for EEA/UK users). */
export async function showAdPrivacyOptions(): Promise<void> {
  if (!adsSupported()) return;
  try {
    await AdMob.showPrivacyOptionsForm();
  } catch {
    /* not required / unavailable in current region */
  }
}

export function getAdConfigSummary() {
  return {
    appId: ADMOB_APP_ID,
    supported: adsSupported(),
    forceTestAds: FORCE_TEST_ADS,
    bannerId: BANNER_ID,
    interstitialId: INTERSTITIAL_ID,
    rewardedId: REWARDED_ID,
  };
}
