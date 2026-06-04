import 'react-native-reanimated';
import '../i18n';
import React, { useEffect } from 'react';
import mobileAds from 'react-native-google-mobile-ads';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SystemBars } from 'react-native-edge-to-edge';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useColorScheme } from 'react-native';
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
    console.log('[AdMob] Initializing Google Mobile Ads SDK');
    mobileAds()
      .initialize()
      .then((adapterStatuses) => {
        console.log('[AdMob] SDK initialized', adapterStatuses);
      })
      .catch((err) => {
        console.log('[AdMob] SDK initialization error', err);
      });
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
