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

// Fullscreen placements share a cooldown so a sponsor video never leads into another ad.
const INTERSTITIAL_COOLDOWN_MS = 4 * 60 * 1000;

export const adsSupported = () =>
  !DEMO && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

export type RewardedAdState = "idle" | "loading" | "ready" | "unavailable";

let initPromise: Promise<boolean> | null = null;
let ready = false;
let canRequestAds = false;
let privacyRequired = false;
export const needsAdPrivacyOptions = () => privacyRequired;
let useNpa = false;
let bannerShown = false;
let bannerMargin = -1;
let interstitialLoaded = false;
let interstitialInFlight = false;
let rewardedAt = 0;
const FRESH_FOR = 55 * 60_000;
let lastInterstitialAt = 0;
let interstitialAt = 0;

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
  if (rewardedInFlight) return false;
  if (rewardedLoaded && Date.now() - rewardedAt < FRESH_FOR) {
    setRewardedState("ready");
    return true;
  }
  if (rewardedLoading) return false;
  rewardedLoaded = false;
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
    rewardedAt = Date.now();
    if (rewardedRetryTimer !== null) window.clearTimeout(rewardedRetryTimer);
    rewardedRetryTimer = null;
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
        privacyRequired = info.privacyOptionsRequirementStatus === "REQUIRED";
        canRequestAds = info.canRequestAds === true;
        useNpa = info.status === AdmobConsentStatus.UNKNOWN || info.status === AdmobConsentStatus.REQUIRED;
      } catch {
        // No ad request until UMP explicitly allows it. An offline launch may retry.
        canRequestAds = false;
        initPromise = null;
        return false;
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
let bannerTask = Promise.resolve();
let bannerRevision = 0;
export function setBannerVisible(visible: boolean, bottomMarginDp = 76): Promise<void> {
  const revision = ++bannerRevision;
  // Serialize native calls: hiding during a slow load must leave the banner hidden.
  bannerTask = bannerTask.then(async () => {
    if (revision === bannerRevision) await updateBanner(visible, bottomMarginDp, revision);
  }).catch(() => {});
  return bannerTask;
}

async function updateBanner(visible: boolean, bottomMarginDp: number, revision: number) {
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
  if (!allowed || revision !== bannerRevision) return;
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
    interstitialAt = Date.now();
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

  if (!canRequestAds || rewardedInFlight || interstitialInFlight || document.hidden) return false;
  if (!interstitialLoaded || Date.now() - interstitialAt >= FRESH_FOR) {
    interstitialLoaded = false;
    void preloadInterstitial();
    return false; // Never wait for a network request at a navigation boundary.
  }
  interstitialLoaded = false;
  interstitialInFlight = true;
  try {
    await AdMob.showInterstitial();
    lastInterstitialAt = Date.now();
    return true;
  } catch {
    return false;
  } finally {
    interstitialInFlight = false;
    void preloadInterstitial();
  }
}

type VideoResult = { earned: boolean; reason?: string };
const unavailable = { earned: false, reason: "No video available. Try again later." };
export const REWARD_CONFIRM_MS = 60_000;
const unconfirmed = { earned: false, reason: "No reward confirmation after 60 seconds. Check your connection and try again." };
interface RewardHooks {
  scope: string;
  prize: string;
  onEarned: (earnedAt: number) => void;
  onWaiting: (deadline: number) => void;
}
type RewardSignal = { apexAttempt?: string; amount?: number; earnedAt?: number; closedAt?: number };

// Android can send the earn callback before or after dismissal. Save at the first
// valid confirmation and keep the full-screen lock until the video is closed.
export async function showRewardedAd(stillHere: () => boolean, hooks?: RewardHooks): Promise<VideoResult> {
  if (!adsSupported() || document.hidden || rewardedInFlight || interstitialInFlight) return unavailable;
  if (!await initAds() || !stillHere() || rewardedInFlight || interstitialInFlight) return unavailable;
  if (!rewardedLoaded || Date.now() - rewardedAt >= FRESH_FOR) {
    void preloadRewarded();
    return { earned: false, reason: "Video loading. Tap again when ready." };
  }
  rewardedInFlight = true;
  const listeners: {remove(): Promise<void>}[] = [];
  let timer: number | undefined;
  let earned = false, settled = false, shown = false;
  let deadline = 0;
  try {
    const attempt = crypto.randomUUID();
    let finish!: (result: VideoResult) => void;
    const done = new Promise<VideoResult>(resolve => { finish = resolve; });
    const settle = (fallback: VideoResult) => {
      if (settled) return;
      settled = true;
      finish(earned ? {earned:true} : fallback);
    };
    const confirm = (reward: RewardSignal, direct = false) => {
      if (!shown || settled || earned || !reward) return;
      // Only the per-show promise may carry an untagged result from an older plugin.
      if (reward.apexAttempt !== attempt && !(direct && reward.apexAttempt === undefined)) return;
      if (typeof reward.amount !== "number" || !Number.isFinite(reward.amount) || reward.amount <= 0) return;
      const now = Date.now();
      const time = reward.earnedAt && reward.earnedAt > 0 && reward.earnedAt <= now ? reward.earnedAt : now;
      if (deadline && time >= deadline) { settle(unconfirmed); return; }
      earned = true;
      hooks?.onEarned(time);
      if (deadline) settle(unavailable);
    };
    const close = (closedAt = Date.now()) => {
      if (deadline || settled || !shown) return;
      if (earned) { settle(unavailable); return; }
      const now = Date.now();
      deadline = (closedAt > 0 && closedAt <= now ? closedAt : now) + REWARD_CONFIRM_MS;
      window.clearTimeout(timer);
      hooks?.onWaiting(deadline);
      timer = window.setTimeout(() => settle(unconfirmed), Math.max(0, deadline - now));
    };
    listeners.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, reward => confirm(reward)));
    listeners.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, (event?: RewardSignal) => {
      if (!event?.apexAttempt || event.apexAttempt === attempt) close(event?.closedAt);
    }));
    listeners.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, error => {
      const tag = (error as RewardSignal)?.apexAttempt;
      if (shown && (!tag || tag === attempt)) settle(unavailable);
    }));
    if (!stillHere() || document.hidden || !canRequestAds) return unavailable;
    rewardedLoaded = false;
    shown = true;
    setRewardedState("loading");
    timer = window.setTimeout(() => settle(unavailable), 180_000);
    const options = {adId:REWARDED_ID, apexAttempt:attempt, apexScope:hooks?.scope, apexPrize:hooks?.prize};
    void AdMob.showRewardVideoAd(options).then(reward => confirm(reward, true), error => {
      if (error?.code === "REWARDED_AD_CANCELLED") close();
      else settle(error?.code === "APEX_REWARD_TIMEOUT" ? unconfirmed : unavailable);
    });
    return await done;
  } catch {
    return earned ? {earned:true} : unavailable;
  } finally {
    settled = true;
    window.clearTimeout(timer);
    await Promise.all(listeners.map(l => l.remove().catch(() => {})));
    rewardedInFlight = false;
    if (shown) {
      lastInterstitialAt = Date.now();
      rewardedRetries = 0;
      void preloadRewarded();
    }
  }
}

/** Opens Google's UMP privacy/consent options form (e.g., from Settings for EEA/UK users). */
export async function showAdPrivacyOptions(): Promise<boolean> {
  if (!adsSupported()) return false;
  try {
    await AdMob.showPrivacyOptionsForm();
    canRequestAds = false;
    ready = false;
    initPromise = null;
    rewardedLoaded = interstitialLoaded = false;
    setRewardedState("idle");
    await initAds();
    return true;
  } catch {
    return false;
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
