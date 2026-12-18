import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enTranslation from '../locales/en/translation.json';
import hiTranslation from '../locales/hi/translation.json';
import rajTranslation from '../locales/raj/translation.json';
import type { SupportedLanguage } from '../types/auth';

export const LANGUAGE_STORAGE_KEY = 'kisansathi:preferred_language';

export function normalizeLanguage(value: string | null | undefined): SupportedLanguage {
  if (value === 'hi' || value === 'raj' || value === 'en') {
    return value;
  }
  return 'en';
}

function getInitialLanguage(): SupportedLanguage {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      en: { translation: enTranslation },
      hi: { translation: hiTranslation },
      raj: { translation: rajTranslation },
    },
    lng: getInitialLanguage(),
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
