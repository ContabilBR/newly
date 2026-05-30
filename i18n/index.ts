import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';

import en from './locales/en';
import pt from './locales/pt';
import es from './locales/es';
import fr from './locales/fr';
import zh from './locales/zh';

const LANGUAGE_KEY = 'promptroll_language';
const OLD_LANGUAGE_KEY = 'promptflow_language';

export async function getStoredLanguage(): Promise<string | null> {
  try {
    // Migrate from old key on first access
    const val = await AsyncStorage.getItem(LANGUAGE_KEY);
    if (val) return val;
    const oldVal = await AsyncStorage.getItem(OLD_LANGUAGE_KEY);
    if (oldVal) {
      await AsyncStorage.setItem(LANGUAGE_KEY, oldVal);
      await AsyncStorage.removeItem(OLD_LANGUAGE_KEY);
      return oldVal;
    }
    return null;
  } catch {
    return null;
  }
}

export async function setStoredLanguage(lang: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LANGUAGE_KEY, lang);
  } catch {}
}

const deviceLocale = Localization.getLocales()[0]?.languageCode ?? 'en';
const supportedLocales = ['en', 'pt', 'es', 'fr', 'zh'];
const fallbackLng = supportedLocales.includes(deviceLocale) ? deviceLocale : 'en';

i18n
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, pt: { translation: pt }, es: { translation: es }, fr: { translation: fr }, zh: { translation: zh } },
    lng: fallbackLng,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });

// Restore persisted language
getStoredLanguage().then((lang) => {
  if (lang && supportedLocales.includes(lang)) {
    i18n.changeLanguage(lang);
  }
});

export default i18n;
