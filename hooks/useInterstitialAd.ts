import { useCallback, useEffect, useRef } from 'react';
import { InterstitialAd, AdEventType, TestIds } from 'react-native-google-mobile-ads';
import { usePremium } from './usePremium';

const SAVES_BETWEEN_ADS = 3;

// Real interstitial Ad Unit ID (Android). Used only in production builds.
// `__DEV__` ensures dev builds keep serving Google's test interstitial so we
// never risk invalid traffic / policy strikes during development.
const INTERSTITIAL_AD_UNIT_ID = 'ca-app-pub-6430096391858828/2211566686';

// Module-level singleton — the InterstitialAd instance, load state, and save counter
// must persist across screen mounts/unmounts. If we re-create the ad on every mount,
// we never get past the first load and the counter resets.
let interstitial: InterstitialAd | null = null;
let isLoaded = false;
let isLoading = false;
let saveCount = 0;

function ensureInterstitial() {
  if (interstitial) return interstitial;
  interstitial = InterstitialAd.createForAdRequest(
    __DEV__ ? TestIds.INTERSTITIAL : INTERSTITIAL_AD_UNIT_ID,
  );
  return interstitial;
}

function loadAd() {
  const ad = ensureInterstitial();
  if (isLoaded || isLoading) return;
  isLoading = true;
  try {
    ad.load();
  } catch (err) {
    isLoading = false;
    console.warn('[useInterstitialAd] load() threw:', err);
  }
}

export function useInterstitialAd() {
  const { isPremium } = usePremium();
  const listenersAttached = useRef(false);

  useEffect(() => {
    const ad = ensureInterstitial();

    if (!listenersAttached.current) {
      listenersAttached.current = true;

      ad.addAdEventListener(AdEventType.LOADED, () => {
        console.log('[useInterstitialAd] LOADED');
        isLoaded = true;
        isLoading = false;
      });

      ad.addAdEventListener(AdEventType.CLOSED, () => {
        console.log('[useInterstitialAd] CLOSED — preloading next');
        isLoaded = false;
        loadAd();
      });

      ad.addAdEventListener(AdEventType.ERROR, (error) => {
        console.warn('[useInterstitialAd] ERROR:', error);
        isLoaded = false;
        isLoading = false;
      });
    }

    // Kick off initial load
    loadAd();
  }, []);

  const maybeShowInterstitial = useCallback(() => {
    saveCount += 1;
    console.log('[useInterstitialAd] save #', saveCount, 'isPremium:', isPremium, 'isLoaded:', isLoaded);

    if (isPremium) return;
    if (saveCount % SAVES_BETWEEN_ADS !== 0) return;
    if (!isLoaded) {
      console.log('[useInterstitialAd] ad not ready, skipping');
      return;
    }

    try {
      const ad = ensureInterstitial();
      ad.show();
      isLoaded = false; // CLOSED listener will preload the next one
    } catch (err) {
      console.warn('[useInterstitialAd] show() threw:', err);
    }
  }, [isPremium]);

  return { maybeShowInterstitial };
}
