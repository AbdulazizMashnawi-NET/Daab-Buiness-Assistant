// Number, money and date formatting that matches the Figma screens: Latin digits with grouping in
// both languages («12,400 ر.س» / «SAR 12,400»), Gregorian month names.
import type { AppLanguage } from '../i18n/translations';

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const DATE_LOCALE: Record<AppLanguage, string> = { ar: 'ar-SA-u-ca-gregory-nu-latn', en: 'en-US' };

export function formatNumber(value: number): string {
  return NUMBER.format(Math.round(value));
}

/**
 * «12,400 ر.س» in Arabic, «SAR 12,400» in English. Render it in an element with dir={moneyDir(lang)}
 * so the number and currency keep their reading order next to text in the other direction.
 */
export function formatMoney(amount: number, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  const unit = labels[currency] ?? currency;
  return lang === 'ar' ? `${formatNumber(amount)} ${unit}` : `${unit} ${formatNumber(amount)}`;
}

const DECIMAL = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «2,160.00»: invoice documents show halalas. */
export function formatDecimal(value: number): string {
  return DECIMAL.format(Number.isFinite(value) ? value : 0);
}

/** «4,200.00 ر.س» / «SAR 4,200.00»: formatMoney with halalas, for invoices. */
export function formatMoneyExact(amount: number, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  const unit = labels[currency] ?? currency;
  return lang === 'ar' ? `${formatDecimal(amount)} ${unit}` : `${unit} ${formatDecimal(amount)}`;
}

/**
 * Direction for an amount: Arabic reads «12,400 ر.س» right-to-left (number, then currency), as in Figma;
 * English stays left-to-right («SAR 12,400») even inside Arabic text.
 */
export function moneyDir(lang: AppLanguage): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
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

/** «10:42 ص» / «10:42 AM» from a Date or ISO timestamp. */
export function formatTime(value: Date | string, lang: AppLanguage): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], { hour: 'numeric', minute: '2-digit' }).format(typeof value === 'string' ? new Date(value) : value);
}

/** «27 مايو 2027» / «May 27, 2027» from an ISO date. */
export function formatFullDate(iso: string, lang: AppLanguage): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], { day: 'numeric', month: lang === 'ar' ? 'long' : 'short', year: 'numeric' }).format(new Date(y, m - 1, d));
}
