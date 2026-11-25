// Number, money and date formatting that matches the Figma screens: Latin digits with grouping in
// both languages («12,400 ر.س» / «SAR 12,400»), Gregorian month names.
import type { AppLanguage } from '../i18n/translations';

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const DATE_LOCALE: Record<AppLanguage, string> = { ar: 'ar-SA-u-ca-gregory-nu-latn', en: 'en-US' };

export function formatNumber(value: number): string {
  return NUMBER.format(Math.round(value));
}

/**
 * «12,400 ر.س» in Arabic, «SAR 12,400» in English. Wrap the result in an LTR isolate when it sits
 * inside running Arabic text (the helpers return plain strings; components add dir="ltr" where needed).
 */
export function formatMoney(amount: number, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  const unit = labels[currency] ?? currency;
  return lang === 'ar' ? `${formatNumber(amount)} ${unit}` : `${unit} ${formatNumber(amount)}`;
}

/** 48,200 → «48.2k», 43,000 → «43k». */
export function formatCompact(value: number): string {
  if (Math.abs(value) < 1000) return formatNumber(value);
  const k = value / 1000;
  return `${k >= 100 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

export function formatMonth(date: Date, lang: AppLanguage): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], { month: 'long' }).format(date);
}

/** «14 نوفمبر» / «Nov 14» from an ISO date. */
export function formatDayMonth(iso: string, lang: AppLanguage): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], lang === 'ar' ? { day: 'numeric', month: 'long' } : { month: 'short', day: 'numeric' }).format(date);
}
