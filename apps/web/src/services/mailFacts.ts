// What a mail the owner opened says about its sender's request, read by the app itself from the
// original text: no model sees the address or phone, and nothing missing is made up.
import { latinDigits, type MailTerms } from './dauobDraftShape';
import { GOOGLE_LIMITS, type ShownMail } from './googleToolsProtocol';
import { outsideText } from './outsideText';

export interface MailFacts {
  /** The first phone number written, as +9665… or 05…. */
  phone?: string;
  /** The sentence saying what is asked, in the sender's words, without links, addresses or numbers. */
  want?: string;
  /** In riyals, only when the mail names exactly one amount. */
  amount?: number;
  duration?: { value: number; unit: 'day' | 'week' | 'month' | 'year'; text: string };
  /** A date as written. */
  date?: string;
}

/** Where an earlier message starts: its numbers and words are not this sender's request. */
export const QUOTED = /^[ \t]*(?:>|On .{0,200}wrote:|-{2,} ?(?:Original|Forwarded)|في .{0,200}كتب.{0,80}:[ \t]*$|(?:From|من): .{0,200}@|_{8,})/m;

// Saudi mobiles in their usual spellings, or any number written with its country code.
const PHONE = /(?<![\d+A-Za-z]|\d[ -])(?:(?:(?:\+|00)?966[ -]?(?:\(0\)[ -]?)?5|05)(?:[ -]?\d){8}|\+\d(?:[ -]?\d){8,13})(?![ -]?\d)/;

const NUMBER = String.raw`\d{1,3}(?:[,٬]\d{3})+(?:[.٫]\d{1,2})?|\d+(?:[.٫]\d{1,2})?`;
const RIYAL = String.raw`(?:ريال(?:ات|اً|ا)?|ر\.? ?س\.?|SAR(?![A-Za-z])|SR(?![A-Za-z])|﷼|⃁)`;
const AMOUNT = new RegExp(String.raw`(?<![\d.,٬٫])(?:(${NUMBER}) ?${RIYAL}|(?<![A-Za-z])(?:SAR|SR|﷼|⃁) ?(${NUMBER}))`, 'gi');
/** «ألف و500 ريال» is not 500. */
const SPELLED_BEFORE = /(?:ألف|الف|آلاف|الاف|ألفين|الفين|مليون|مية|مئة)\s*و?\s*$/;

const COUNT: Record<string, number> = { واحد: 1, ثلاث: 3, ثلاثة: 3, أربع: 4, أربعة: 4, خمس: 5, خمسة: 5, ست: 6, ستة: 6, سبع: 7, سبعة: 7, ثمان: 8, ثمانية: 8, تسع: 9, تسعة: 9, عشر: 10, عشرة: 10, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
type Unit = 'day' | 'week' | 'month' | 'year';
/** Each unit's words; a number beside them is the length a dual already names. */
const UNITS: [RegExp, Unit, number?][] = [
  [/^يومين$/, 'day', 2], [/^(?:يوم|يوما|يوماً|أيام|ايام|days?)$/i, 'day'],
  [/^(?:أسبوعين|اسبوعين)$/, 'week', 2], [/^(?:أسبوع|اسبوع|أسابيع|اسابيع|weeks?)$/i, 'week'],
  [/^شهرين$/, 'month', 2], [/^(?:شهر|شهرا|شهراً|أشهر|اشهر|شهور|months?)$/i, 'month'],
  [/^(?:سنتين|عامين)$/, 'year', 2], [/^(?:سنة|سنه|سنوات|عام|أعوام|years?)$/i, 'year'],
];
/** «شهور» alone names no length. */
const PLURAL = /^(?:أيام|ايام|أسابيع|اسابيع|أشهر|اشهر|شهور|سنوات|أعوام|days|weeks|months|years)$/i;
const DURATION = /(?:لمدة|لمده|مدة العقد|المدة|مدته|(?<![A-Za-z])for)[ :]+(?:(\d{1,3}|\p{L}{1,8}) )??(\p{L}{2,8})(?!\p{L})/giu;

const MONTHS = 'يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|January|February|March|April|May|June|July|August|September|October|November|December';
const DATE = new RegExp(String.raw`(?<![\d/-])(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4}|\d{1,2} (?:${MONTHS})(?: \d{4})?|(?:${MONTHS}) \d{1,2}(?:, ?\d{4})?)(?![\d/-])`, 'i');

const WANT = /(?<!\p{L})و?(?:أبغى|ابغى|أبغا|ابغا|أبي|ابي|ودي|أريد|اريد|نريد|نبغى|نبي|أحتاج|احتاج|نحتاج|محتاج|أرغب|ارغب|نرغب|أطلب|اطلب|نطلب|مطلوب|(?:I|we) (?:want|need|would like)|I['’]d like|looking for|interested in)(?!\p{L})/iu;

function duration(text: string): MailFacts['duration'] {
  for (const m of text.matchAll(DURATION)) {
    const unit = UNITS.find(([word]) => word.test(m[2]));
    if (!unit) continue;
    const written = m[1]?.toLowerCase();
    if (written === undefined && !unit[2] && PLURAL.test(m[2])) continue;
    const value = unit[2] ?? (written === undefined ? 1 : /^\d+$/.test(written) ? Number(written) : COUNT[written]);
    if (value) return { value, unit: unit[1], text: [m[1], m[2]].filter(Boolean).join(' ') };
  }
  return undefined;
}

function wanted(text: string): string | undefined {
  const at = WANT.exec(text);
  if (!at) return undefined;
  const sentence = text.slice(at.index).split(/[\n!?؟]|\.(?!\d)/)[0];
  return outsideText(sentence.replace(/^و/, ''), 160).replace(/[،,؛: ]+$/, '') || undefined;
}

export function mailFacts(mail: Pick<ShownMail, 'subject' | 'text'>): MailFacts {
  const quoted = QUOTED.exec(mail.text);
  const own = quoted ? mail.text.slice(0, quoted.index) : mail.text;
  const text = latinDigits(`${mail.subject}\n${own}`);
  const phone = PHONE.exec(text)?.[0].replace(/\(0\)|[ -]/g, '').replace(/^00/, '+').replace(/^966/, '+966');
  const amounts = new Set<number>();
  for (const m of text.matchAll(AMOUNT)) {
    if (SPELLED_BEFORE.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;
    const value = Number((m[1] ?? m[2]).replace(/[,٬]/g, '').replace('٫', '.'));
    if (value > 0 && value < 1e10) amounts.add(value);
  }
  const length = duration(text);
  const date = DATE.exec(text)?.[0];
  const want = wanted(own);
  return {
    ...(phone ? { phone } : {}),
    ...(want ? { want } : {}),
    ...(amounts.size === 1 ? { amount: [...amounts][0] } : {}),
    ...(length ? { duration: length } : {}),
    ...(date ? { date } : {}),
  };
}

/** The words a draft starts from: the sender's name and request, safe to send on to the model. */
export function mailTerms(mail: ShownMail, facts: MailFacts, untitled: string): MailTerms & { date?: string; duration?: MailFacts['duration'] } {
  const title = outsideText(mail.subject.replace(/\s+/g, ' '), GOOGLE_LIMITS.subject) || untitled;
  const name = outsideText(mail.from.name.replace(/\s+/g, ' '), GOOGLE_LIMITS.name) || mail.from.email.split('@')[0];
  return { name, title, request: facts.want ?? title, amount: facts.amount, duration: facts.duration, date: facts.date };
}
