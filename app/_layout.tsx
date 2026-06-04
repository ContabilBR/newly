import 'react-native-reanimated';
import '../i18n';
import React, { useEffect } from 'react';
import mobileAds, { AdsConsent, AdsConsentDebugGeography } from 'react-native-google-mobile-ads';
import { requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SystemBars } from 'react-native-edge-to-edge';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useColorScheme, Platform } from 'react-native';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { ToastProvider } from '@/components/Toast';
import { ErrorBoundary } from '@/components/ErrorBoundary';

SplashScreen.preventAutoHideAsync();

const DevErrorBoundary = __DEV__
  ? ErrorBoundary
  : ({ children }: { children: React.ReactNode }) => <>{children}</>;

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    async function initAds() {
      // 1. iOS App Tracking Transparency prompt — must run BEFORE consent gathering
      //    so the user's tracking choice flows into the consent decision on iOS 14.5+.
      try {
        if (Platform.OS === 'ios') {
          console.log('[AdMob] Requesting ATT permission');
          const attResult = await requestTrackingPermissionsAsync();
          console.log('[AdMob] ATT result:', attResult.status);
        }
      } catch (err) {
        console.warn('[AdMob] ATT request failed:', err);
      }

      // 2. UMP / GDPR / LGPD consent. Use debug params ONLY in __DEV__ so we can
      //    force the form to appear outside the EEA (e.g. testing in Brazil).
      //    To find your test device hash: run the app once, look in the device log
      //    for a line like "Use RequestConfiguration.Builder.setTestDeviceIds(...)"
      //    and paste that hash into the array below.
      try {
        console.log('[AdMob] Gathering UMP consent');
        if (__DEV__) {
          await AdsConsent.gatherConsent({
            debugGeography: AdsConsentDebugGeography.EEA,
            testDeviceIdentifiers: ['TEST_DEVICE_HASH_AQUI'],
          });
        } else {
          await AdsConsent.gatherConsent();
        }
        console.log('[AdMob] Consent gathered');
      } catch (err) {
        console.warn('[AdMob] Consent gathering failed:', err);
      }

      // 3. Always initialize the SDK — even if ATT or consent failed. This is
      //    Google's documented guidance: ad serving will respect whatever
      //    consent state was actually captured (or defaults).
      try {
        console.log('[AdMob] Initializing Google Mobile Ads SDK');
        const adapterStatuses = await mobileAds().initialize();
        console.log('[AdMob] SDK initialized', adapterStatuses);
      } catch (err) {
        console.warn('[AdMob] SDK initialization error:', err);
      }
    }

    initAds();
  }, []);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) return null;

  return (
    <DevErrorBoundary>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <SafeAreaProvider>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <ToastProvider>
              <StatusBar style="auto" animated />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="teleprompter/[id]" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
                <Stack.Screen name="teleprompter/review/[takeId]" options={{ headerShown: false }} />
                <Stack.Screen name="teleprompter/takes/[scriptId]" options={{ headerShown: false }} />
                <Stack.Screen name="teleprompter/settings" options={{ headerShown: false }} />
                <Stack.Screen name="privacy" options={{ headerShown: true }} />
                <Stack.Screen name="+not-found" />
              </Stack>
              <SystemBars style="auto" />
            </ToastProvider>
          </GestureHandlerRootView>
        </SafeAreaProvider>
      </ThemeProvider>
    </DevErrorBoundary>
  );
}
