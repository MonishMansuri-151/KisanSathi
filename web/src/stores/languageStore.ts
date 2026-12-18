import { create } from 'zustand';
import i18n, {
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
} from '../i18n';
import type { SupportedLanguage } from '../types/auth';

interface LanguageState {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
}

function readStoredLanguage(): SupportedLanguage {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: readStoredLanguage(),

  setLanguage: (lang) => {
    const normalized = normalizeLanguage(lang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota errors gracefully.
    }
    void i18n.changeLanguage(normalized);
    set({ language: normalized });
  },
}));
