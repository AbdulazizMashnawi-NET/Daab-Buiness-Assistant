import { useColorScheme } from 'react-native';
import type { AppLanguage } from '../../../web/src/i18n/translations';
import { dark, light } from './tokens';

export * from './tokens';
export type Colors = Record<keyof typeof light, string>;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

const WEIGHT = { regular: '400Regular', medium: '500Medium', semibold: '600SemiBold', bold: '700Bold' } as const;

/** Family names as registered by @expo-google-fonts (one family per weight on native). */
export function fontFamily(lang: AppLanguage, role: 'display' | 'body', weight: Weight = 'regular') {
  const family =
    role === 'display' ? (lang === 'ar' ? 'Alexandria' : 'Sora') : lang === 'ar' ? 'NotoSansArabic' : 'IBMPlexSans';
  return `${family}_${WEIGHT[weight]}`;
}
