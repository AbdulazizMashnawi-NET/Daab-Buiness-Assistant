import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { TRANSLATIONS, type AppLanguage, type Translations } from '../i18n/translations';

const STORAGE_KEY = 'cadence-lang';

export type VoiceRecognitionLocale = 'en-US' | 'ar-SA';

interface LanguageContextValue {
  lang: AppLanguage;
  isRtl: boolean;
  speechLocale: VoiceRecognitionLocale;
  t: Translations;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') {
    return 'ar';
  }
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access failures
  }
  return 'ar';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<AppLanguage>(getInitialLanguage);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    // Default tab title; screens refine it with useDocumentTitle(pageName).
    document.title = TRANSLATIONS[lang].ui.pageTitle();
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage access failures
    }
  }, [lang]);

  const toggleLang = () => {
    setLang((prev) => (prev === 'en' ? 'ar' : 'en'));
  };

  const value: LanguageContextValue = {
    lang,
    isRtl: lang === 'ar',
    speechLocale: lang === 'ar' ? 'ar-SA' : 'en-US',
    t: TRANSLATIONS[lang],
    setLang,
    toggleLang,
  };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider.');
  }
  return ctx;
}
