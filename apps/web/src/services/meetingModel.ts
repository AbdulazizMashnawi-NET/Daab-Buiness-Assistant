// Appointments, as the app itself works them out: what a mail asks for, the free times, and the words
// sent to the client. All times are Riyadh's (+03:00, no summer time), whatever the device is set to.
// No model reads or writes any of it, and a time that can be read two ways is left for the owner.
import { latinDigits } from './dauobDraftShape';
import { QUOTED } from './mailFacts';

export const RIYADH = 'Asia/Riyadh';
const OFFSET = '+03:00';
const OFFSET_MS = 3 * 3_600_000;
const DAY = 86_400_000;

export const MEETING_LIMITS = {
  title: 150,
  reply: 1000,
  minutes: [30, 45, 60, 90, 120],
  defaultMinutes: 60,
  /** Free times offered when the asked one is taken. */
  free: 3,
  /** Days searched for them. */
  searchDays: 10,
  /** Hours offered, Sunday to Thursday. */
  dayStart: 9,
  dayEnd: 17,
} as const;

export interface Slot {
  /** YYYY-MM-DD in Riyadh. */
  date: string;
  /** HH:MM, 24 hours, in Riyadh. */
  time: string;
}

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayText(dayMs(v)) === v;
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** A calendar day as its UTC midnight: only for counting days. */
function dayMs(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
const dayText = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '');
const addDays = (date: string, days: number) => dayText(dayMs(date) + days * DAY);
const weekday = (date: string) => new Date(dayMs(date)).getUTCDay();

/** The moment a Riyadh date and hour name. */
export const instant = (slot: Slot) => Date.parse(`${slot.date}T${slot.time}:00${OFFSET}`);

/** That moment as Google takes it. */
export const rfc3339 = (ms: number) => `${new Date(ms + OFFSET_MS).toISOString().slice(0, 19)}${OFFSET}`;

export function riyadhSlot(ms: number): Slot {
  const text = rfc3339(ms);
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

// ---- What a mail, or the owner's own words, ask for.

export interface MeetingFacts {
  /** The words are about meeting someone. */
  asks: boolean;
  /** Set only when exactly one day is meant. */
  date?: string;
  /** Set only when exactly one hour is meant and it cannot be read two ways. */
  time?: string;
  /** The days or hours to choose between when it is not settled. */
  dates: string[];
  times: string[];
}

const MEET =
  /موعد|مواعيد|اجتماع|[إا]جتماع|نجتمع|نلتقي|نتقابل|[أا]قابلك|مقابلة|لقاء|زيارة|نزوركم|[أا]زوركم|مكالمة|نتكلم|\b(?:appointment|meeting|meet|catch up|visit|(?:a|quick|phone|video) call|schedule a)\b/i;
/** «موعد التسليم» is a deadline, not a meeting. */
const DEADLINE = /(?:موعد|مواعيد)(?:\s+ال?)?\s*(?:تسليم|التسليم|استحقاق|الاستحقاق|سداد|السداد|دفع|الدفع|نهائي|النهائي|انتهاء|الانتهاء)/g;
const SUITS = /يناسبك|يناسبكم|تناسبك|تناسبكم|مناسب لك|مناسبة لك|\b(?:works for you|suit you|are you (?:free|available))\b/i;

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل|ابريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس|اغسطس', 'سبتمبر', 'أكتوبر|اكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = `(?:${AR_MONTHS.join('|')}|${EN_MONTHS.join('|')})`;
const monthOf = (word: string) => {
  const w = word.toLowerCase();
  const ar = AR_MONTHS.findIndex((names) => names.split('|').includes(w));
  return (ar >= 0 ? ar : EN_MONTHS.indexOf(w)) + 1;
};

const WEEKDAYS: [RegExp, number][] = [
  [/(?<!\p{L})(?:و|ب)?ال[أا]حد(?!\p{L})|\bsunday\b/iu, 0],
  [/(?<!\p{L})(?:و|ب)?ال[إا]?[ثا]ثنين(?!\p{L})|(?<!\p{L})(?:و|ب)?الإثنين(?!\p{L})|\bmonday\b/iu, 1],
  [/(?<!\p{L})(?:و|ب)?الثلاثاء?(?!\p{L})|\btuesday\b/iu, 2],
  [/(?<!\p{L})(?:و|ب)?ال[أا]ربعاء?(?!\p{L})|\bwednesday\b/iu, 3],
  [/(?<!\p{L})(?:و|ب)?الخميس(?!\p{L})|\bthursday\b/iu, 4],
  [/(?<!\p{L})(?:و|ب)?الجمع[ةه](?!\p{L})|\bfriday\b/iu, 5],
  [/(?<!\p{L})(?:و|ب)?السبت(?!\p{L})|\bsaturday\b/iu, 6],
];

const unique = <T,>(list: T[]) => [...new Set(list)];

/** `from` is the day the words were written: «بكرة» in a mail means the day after it was sent. */
function datesIn(text: string, from: string): string[] {
  const found: string[] = [];
  let rest = text;
  const take = (pattern: RegExp, read: (m: RegExpExecArray) => string | null) => {
    rest = rest.replace(pattern, (...args) => {
      const date = read(args.slice(0, -2) as unknown as RegExpExecArray);
      if (date && isDate(date)) found.push(date);
      return ' ';
    });
  };
  const pad = (n: string | number) => String(n).padStart(2, '0');
  /** A date without a year is the next time it comes. */
  const near = (month: number, day: string, year?: string) => {
    if (year) return `${year}-${pad(month)}-${pad(day)}`;
    const y = Number(from.slice(0, 4));
    const date = `${y}-${pad(month)}-${pad(day)}`;
    return date >= from ? date : `${y + 1}-${pad(month)}-${pad(day)}`;
  };
  take(/(?<![\d/-])(\d{4})-(\d{2})-(\d{2})(?![\d/-])/g, (m) => `${m[1]}-${m[2]}-${m[3]}`);
  // Day first, as written here.
  take(/(?<![\d/-])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\d/-])/g, (m) => `${m[3]}-${pad(m[2])}-${pad(m[1])}`);
  take(new RegExp(String.raw`(?<![\d:])(\d{1,2}) (${MONTH})(?!\p{L})(?:,? (\d{4}))?`, 'giu'), (m) => near(monthOf(m[2]), m[1], m[3]));
  take(new RegExp(String.raw`(?<!\p{L})(${MONTH}) (\d{1,2})(?:st|nd|rd|th)?(?![\d:])(?:,? (\d{4}))?`, 'giu'), (m) => near(monthOf(m[1]), m[2], m[3]));
  // A written date settles it: a weekday beside it only describes it.
  if (found.length) return unique(found);
  take(/بعد\s+(?:بكر[ةه]|باكر|غد[اً]*)|\bday after tomorrow\b/gi, () => addDays(from, 2));
  take(/(?<!\p{L})(?:و|ل)?(?:بكر[ةه]|باكر|غد[اً]{1,2})(?!\p{L})|\btomorrow\b/giu, () => addDays(from, 1));
  take(/(?<!\p{L})اليوم\s+(?:الساعة|العصر|المغرب|الظهر|المساء)|\btoday\b/giu, () => from);
  if (found.length) return unique(found);
  for (const [pattern, day] of WEEKDAYS) {
    if (!pattern.test(rest)) continue;
    const ahead = (day - weekday(from) + 7) % 7;
    // Written on that very day, it may mean today or next week.
    found.push(...(ahead ? [addDays(from, ahead)] : [from, addDays(from, 7)]));
  }
  return unique(found).sort();
}

const HOUR_WORDS: Record<string, number> = { وحدة: 1, واحدة: 1, ثنتين: 2, اثنتين: 2, ثلاث: 3, ثلاثة: 3, أربع: 4, اربع: 4, أربعة: 4, خمس: 5, خمسة: 5, ست: 6, ستة: 6, سبع: 7, سبعة: 7, ثمان: 8, ثمانية: 8, تسع: 9, تسعة: 9, عشر: 10, عشرة: 10 };
const WORD = Object.keys(HOUR_WORDS).sort((a, b) => b.length - a.length).join('|');
const MARK = String.raw`(?:صباحا[ًٍ]?|صباح[اً]*|الصبح|ص(?!\p{L})|مساء[ًا]*|مسا(?!\p{L})|م(?!\p{L})|الظهر|ظهرا[ًٍ]?|العصر|عصرا[ًٍ]?|المغرب|بالليل|ليلا[ًٍ]?|[ap]\.?m\.?(?![a-z]))`;
const PART = String.raw`(?:\s*و\s*(نصف|النصف|نص|ربع|الربع))?`;
const TIME = new RegExp(
  [
    // «الساعة 3:30 العصر», «at 15:00»
    String.raw`(?:الساع[ةه]|(?<![a-z])at)\s*(\d{1,2}|(?:${WORD})(?!\p{L}))(?:[:٫.](\d{2}))?(?![\d/-])${PART}\s*(${MARK})?`,
    // «3 العصر», «3:30 pm»
    String.raw`(?<![\d/:.-])(\d{1,2})(?:[:٫](\d{2}))?${PART}\s*(${MARK})`,
    // «14:00»
    String.raw`(?<![\d/:.-])(\d{1,2}):(\d{2})(?![\d/:-])`,
  ].join('|'),
  'giu',
);

/** One hour as written, in the hours it can mean. */
function hoursMeant(hour: number, mark: string | undefined): number[] {
  if (hour > 23) return [];
  if (hour > 12 || hour === 0) return [hour];
  const m = mark?.toLowerCase().replace(/\./g, '') ?? '';
  const both = hour === 12 ? [0, 12] : [hour, hour + 12];
  if (!m) return both;
  if (/^(ص|الصبح|am)/.test(m)) return [hour % 12];
  if (/ظهر/.test(m)) return hour >= 11 ? [hour] : hour <= 3 ? [hour + 12] : both;
  // «12 بالليل» and «12 مساء» are read both ways.
  if (/ليل/.test(m) && (hour === 12 || hour < 5)) return both;
  return hour === 12 ? (m === 'pm' ? [12] : both) : [hour + 12];
}

function timesIn(text: string): { time?: string; times: string[] } {
  const readings: string[][] = [];
  for (const m of text.matchAll(TIME)) {
    const [hour, minute, part, mark] = m[1] !== undefined ? [m[1], m[2], m[3], m[4]] : m[5] !== undefined ? [m[5], m[6], m[7], m[8]] : [m[9], m[10], undefined, undefined];
    const h = /^\d+$/.test(hour!) ? Number(hour) : HOUR_WORDS[hour!];
    const min = minute ? Number(minute) : part ? (/ربع/.test(part) ? 15 : 30) : 0;
    if (min > 59) continue;
    const meant = hoursMeant(h, mark).map((x) => `${String(x).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
    if (meant.length) readings.push(meant);
  }
  // Said once clearly and once short («الساعة 3 العصر … الساعة 3») is one hour.
  const clear = unique(readings.filter((r) => r.length === 1).map((r) => r[0]));
  const open = readings.filter((r) => r.length > 1 && !r.some((t) => clear.includes(t)));
  const times = unique([...clear, ...open.flat()]);
  return clear.length === 1 && !open.length ? { time: clear[0], times } : { times };
}

/** `written`: when the words were written (ISO), so that «الأحد» counts from there. */
export function meetingFacts(words: { subject?: string; text: string; date?: string }, now = new Date()): MeetingFacts {
  const quoted = QUOTED.exec(words.text);
  const own = quoted ? words.text.slice(0, quoted.index) : words.text;
  const text = latinDigits(`${words.subject ?? ''}\n${own}`);
  const sent = Date.parse(words.date ?? '');
  const from = riyadhSlot(Number.isNaN(sent) ? now.getTime() : sent).date;
  const today = riyadhSlot(now.getTime()).date;
  const all = datesIn(text, from);
  // A day that has passed is not offered.
  const dates = all.filter((d) => d >= today);
  const { time, times } = timesIn(text);
  const about = text.replace(DEADLINE, ' ');
  const asks = MEET.test(about) || (SUITS.test(about) && (all.length > 0 || times.length > 0));
  return { asks, ...(all.length === 1 && dates.length === 1 ? { date: dates[0] } : {}), ...(time ? { time } : {}), dates, times };
}

// ---- The calendar.

export interface Busy {
  title: string;
  start: number;
  end: number;
}

export const overlapping = (busy: Busy[], start: number, end: number) => busy.filter((b) => b.start < end && b.end > start);

/** The next free times on working days, nearest the asked one first on its own day. */
export function freeSlots(busy: Busy[], wanted: Slot, minutes: number, now: number): Slot[] {
  const found: Slot[] = [];
  for (let i = 0; i < MEETING_LIMITS.searchDays && found.length < MEETING_LIMITS.free; i += 1) {
    const date = addDays(wanted.date, i);
    if (weekday(date) === 5 || weekday(date) === 6) continue;
    const open: Slot[] = [];
    for (let at = MEETING_LIMITS.dayStart * 60; at + minutes <= MEETING_LIMITS.dayEnd * 60; at += 30) {
      const slot = { date, time: `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}` };
      const start = instant(slot);
      if (start <= now || (date === wanted.date && slot.time === wanted.time)) continue;
      if (!overlapping(busy, start, start + minutes * 60_000).length) open.push(slot);
    }
    const near = open.sort((a, b) => Math.abs(instant(a) - instant({ date, time: wanted.time })) - Math.abs(instant(b) - instant({ date, time: wanted.time })));
    // Two from one day at most, apart from each other, so the choices differ.
    const first = near[0];
    const second = first && near.find((s) => Math.abs(instant(s) - instant(first)) >= minutes * 60_000);
    found.push(...[first, second].filter((s): s is Slot => Boolean(s)));
  }
  return found.slice(0, MEETING_LIMITS.free).sort((a, b) => instant(a) - instant(b));
}

// ---- The words.

export type MeetingLang = 'ar' | 'en';

const locale = (lang: MeetingLang) => (lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB');

export const dayLabel = (date: string, lang: MeetingLang) =>
  new Intl.DateTimeFormat(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dayMs(date));

export const hourLabel = (time: string, lang: MeetingLang) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${lang === 'ar' ? (h < 12 ? 'ص' : 'م') : h < 12 ? 'AM' : 'PM'}`;
};

export const slotLabel = (slot: Slot, lang: MeetingLang) => `${dayLabel(slot.date, lang)} · ${hourLabel(slot.time, lang)}`;

/** `asked`: the client's own time. `other`: one we offer instead. `moved`: a change to a set time. */
export type ReplyKind = 'asked' | 'other' | 'moved' | 'confirmed';

/** What the client is sent unless the owner rewrites it. The identity line is added on sending. */
export function meetingReply(kind: ReplyKind, slot: Slot, lang: MeetingLang): string {
  const day = dayLabel(slot.date, lang);
  const hour = hourLabel(slot.time, lang);
  if (lang === 'en') {
    const when = `${day} at ${hour}, Riyadh time`;
    if (kind === 'asked') return `We have noted the appointment on ${when}.\nDoes that suit you?`;
    if (kind === 'other') return `Unfortunately the requested time is not open for us. We suggest ${when}.\nDoes that suit you?`;
    if (kind === 'moved') return `We suggest moving our appointment to ${when}.\nDoes that suit you?`;
    return `Our appointment is confirmed on ${when}.\nThank you.`;
  }
  const when = `يوم ${day} الساعة ${hour} بتوقيت الرياض`;
  if (kind === 'asked') return `سجلنا الموعد ${when}.\nكذا مناسب لكم؟`;
  if (kind === 'other') return `للأسف الوقت المطلوب ما يناسبنا. نقترح ${when}.\nكذا مناسب لكم؟`;
  if (kind === 'moved') return `نقترح تغيير موعدنا إلى ${when}.\nكذا مناسب لكم؟`;
  return `تم تأكيد موعدنا ${when}.\nشاكرين لكم.`;
}

// ---- The card in the chat.

/** An appointment waiting for approval, or approved. No address is kept: it is the mail's sender. */
export interface MeetingDraft {
  /** The mail it came from, and the only one a reply goes back to. */
  mailId?: string;
  title: string;
  /** Empty until it is settled. */
  date: string;
  time: string;
  minutes: number;
  /** Choices when the words allow more than one. */
  dates: string[];
  times: string[];
  /** The exact time the other side named. */
  asked?: Slot;
  /** The set appointment this card moves or confirms. */
  previous?: Slot & { minutes: number; eventId: string };
  /** The language of the reply. */
  lang: MeetingLang;
  sendReply: boolean;
  /** The owner's own wording; the fixed one when absent, so it always names the chosen time. */
  reply?: string;
  status: 'pending' | 'booked' | 'dismissed';
  eventId?: string;
  replyState?: 'none' | 'sent' | 'failed' | 'unknown';
  sentId?: string;
  /** The client's answer was brought into the chat. */
  answered?: boolean;
}

export function meetingDraft(from: {
  title: string;
  mailId?: string;
  mail?: { subject?: string; text: string; date?: string };
  /** What the owner himself said; it wins over the mail. */
  owner?: { date?: string; time?: string; minutes?: number };
  previous?: MeetingDraft['previous'];
  now?: Date;
}): MeetingDraft {
  const found = from.mail ? meetingFacts(from.mail, from.now) : undefined;
  const asked = found?.date && found.time ? { date: found.date, time: found.time } : undefined;
  // An answer that names no new day or hour is about the time already set.
  const silent = from.previous && !found?.dates.length && !found?.times.length ? from.previous : undefined;
  const date = from.owner?.date ?? found?.date ?? silent?.date ?? (from.previous && !found?.dates.length ? from.previous.date : '');
  const time = from.owner?.time ?? found?.time ?? silent?.time ?? '';
  const minutes = (MEETING_LIMITS.minutes as readonly number[]).includes(from.owner?.minutes ?? 0) ? from.owner!.minutes! : (from.previous?.minutes ?? MEETING_LIMITS.defaultMinutes);
  return {
    ...(from.mailId ? { mailId: from.mailId } : {}),
    title: from.title.slice(0, MEETING_LIMITS.title),
    date,
    time,
    minutes,
    dates: date ? [] : (found?.dates ?? []),
    times: time ? [] : (found?.times ?? []),
    ...(asked ? { asked } : {}),
    ...(from.previous ? { previous: from.previous } : {}),
    lang: /[؀-ۿ]/.test(from.mail?.text ?? 'ع') ? 'ar' : 'en',
    sendReply: Boolean(from.mailId),
    status: 'pending',
  };
}

const differs = (a: Slot, b: Slot) => a.date !== b.date || a.time !== b.time;

export function replyKind(d: MeetingDraft): ReplyKind {
  if (d.previous) return differs(d.previous, d) ? 'moved' : 'confirmed';
  return d.asked && differs(d.asked, d) ? 'other' : 'asked';
}

/** What would be sent; empty until the day and hour are set. */
export const replyText = (d: MeetingDraft) => d.reply ?? (isDate(d.date) && isTime(d.time) ? meetingReply(replyKind(d), d, d.lang) : '');

/** Not firm while the client is being asked whether it suits. */
export const isTentative = (d: MeetingDraft) => Boolean(d.mailId) && d.sendReply && replyKind(d) !== 'confirmed';

/** A new day or hour: the owner's wording named the old one, so the fixed text comes back. */
export const withTime = (d: MeetingDraft, change: Partial<Pick<MeetingDraft, 'date' | 'time' | 'minutes'>>): Partial<MeetingDraft> => ({
  ...change,
  ...(('date' in change && change.date !== d.date) || ('time' in change && change.time !== d.time) ? { reply: undefined } : {}),
});

/** What of the model's call to `schedule_meeting` is the owner's: his words are read here as well. */
export function ownerTimes(args: { date?: unknown; time?: unknown }, current: string, said: string[], saysWhen: boolean, now: Date): { date?: string; time?: string } {
  const own = meetingFacts({ text: current }, now);
  const all = meetingFacts({ text: said.join('\n') }, now);
  const today = riyadhSlot(now.getTime()).date;
  const date = own.date ?? (own.dates.length ? undefined : saysWhen && isDate(args.date) && args.date >= today ? args.date : undefined);
  // An hour the app cannot read the same way from his words is asked on the card.
  const time = own.time ?? (own.times.length ? undefined : isTime(args.time) && all.time === args.time ? args.time : undefined);
  return { ...(date ? { date } : {}), ...(time ? { time } : {}) };
}
