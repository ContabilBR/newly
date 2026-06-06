import React from 'react';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { usePremium } from '@/hooks/usePremium';

// Real banner Ad Unit ID (Android). Used only in production builds.
// `__DEV__` ensures dev builds continue to serve Google's test banner so we
// never risk invalid traffic / policy strikes during development.
const BANNER_AD_UNIT_ID = 'ca-app-pub-6430096391858828/3211380050';

export default function AdBanner() {
  const { isPremium } = usePremium();

  if (isPremium) {
    return null;
  }

  return (
    <BannerAd
      unitId={__DEV__ ? TestIds.BANNER : BANNER_AD_UNIT_ID}
      size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
    />
  );
}
