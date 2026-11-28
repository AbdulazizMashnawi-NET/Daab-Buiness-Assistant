// Number, money and date formatting that matches the brand guide: Latin digits with grouping in
// both languages, the official riyal symbol for SAR («⃁ 12,400»), Gregorian month names.
import type { AppLanguage } from '../i18n/translations';

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const DATE_LOCALE: Record<AppLanguage, string> = { ar: 'ar-SA-u-ca-gregory-nu-latn', en: 'en-US' };

export function formatNumber(value: number): string {
  return NUMBER.format(Math.round(value));
}

/** The official Saudi riyal symbol (U+20C1). The «Daab Riyal» webfont draws it at figure height. */
export const RIYAL_SIGN = '⃁';
const LRI = '⁦';
const PDI = '⁩';

/**
 * Brand guide: the riyal symbol sits to the left of the number, with a space, in both languages
 * («⃁ 12,400»). The run is wrapped in a left-to-right isolate so it keeps that order inside Arabic
 * text. Other currencies keep their label: «12,400 دولار» / «USD 12,400».
 */
function money(num: string, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  // No-break space: the symbol must never end a line with its number on the next one.
  if (currency === 'SAR') return `${LRI}${RIYAL_SIGN} ${num}${PDI}`;
  const unit = labels[currency] ?? currency;
  return lang === 'ar' ? `${num} ${unit}` : `${unit} ${num}`;
}

export function formatMoney(amount: number, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  return money(formatNumber(amount), currency, lang, labels);
}

const DECIMAL = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «2,160.00»: invoice documents show halalas. */
export function formatDecimal(value: number): string {
  return DECIMAL.format(Number.isFinite(value) ? value : 0);
}

/** «⃁ 4,200.00»: formatMoney with halalas, for invoices. */
export function formatMoneyExact(amount: number, currency: string, lang: AppLanguage, labels: Record<string, string>): string {
  return money(formatDecimal(amount), currency, lang, labels);
}

/**
 * Plain-text money for messages that leave Daab (mail apps don't have the riyal font yet):
 * «⃁ 4,200» becomes «4,200 ر.س» in Arabic text and «SAR 4,200» otherwise; bidi isolates are removed.
 */
export function plainMoneyText(text: string): string {
  const arabic = /[\u0600-\u06FF]/.test(text);
  return text
    .replace(/\u20C1\s?(\d+(?:,\d{3})*(?:\.\d+)?)/g, (_, n: string) => (arabic ? `${n} ر.س` : `SAR ${n}`))
    .replace(/[\u2066-\u2069]/g, '');
}

/**
 * Direction for an amount: Arabic reads «12,400 دولار» right-to-left (number, then currency), as in Figma;
 * English stays left-to-right even inside Arabic text. SAR amounts carry their own LTR isolate.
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

export function formatMonth(date: Date, lang: AppLanguage, width: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], { month: width }).format(date);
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
