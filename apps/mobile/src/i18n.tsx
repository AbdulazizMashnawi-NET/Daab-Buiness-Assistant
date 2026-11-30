import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nManager, Platform } from 'react-native';
import { TRANSLATIONS, type AppLanguage, type Translations } from '../../web/src/i18n/translations';

const KEY = 'daab-lang';

interface LanguageValue {
  lang: AppLanguage;
  t: Translations;
  setLang: (lang: AppLanguage) => void;
}

const LanguageContext = createContext<LanguageValue | null>(null);

// Browser preview follows the document direction; Android applies a change on the next launch.
function applyDirection(lang: AppLanguage) {
  const rtl = lang === 'ar';
  if (Platform.OS === 'web') {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  } else {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<AppLanguage>('ar');

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((saved) => saved === 'en' && setLang('en'), () => {});
  }, []);
  useEffect(() => applyDirection(lang), [lang]);

  const value = useMemo(
    () => ({
      lang,
      t: TRANSLATIONS[lang],
      setLang: (next: AppLanguage) => {
        setLang(next);
        AsyncStorage.setItem(KEY, next).catch(() => {});
      },
    }),
    [lang],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage needs LanguageProvider');
  return value;
}
