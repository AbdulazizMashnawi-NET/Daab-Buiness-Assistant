// The rules of every conversation Dauob has with a client (Gmail, WhatsApp, Telegram), shared by the server that
// answers and the app that shows the brief. The model only reads the client's message and may word a
// plain acknowledgement; who is speaking and what the owner is told is decided here. Dauob never quotes
// or negotiates a price, never changes a record and never gives a final word: that is the owner's.

export type ClientLang = 'ar' | 'en';
export type Channel = 'whatsapp' | 'gmail' | 'telegram';

export const EXTERNAL_LIMITS = {
  /** Characters of one client message shown to the model. It is never stored. */
  message: 1500,
  /** Characters of a model-written acknowledgement. */
  reply: 400,
  /** Automatic replies to one contact in a day, so two machines cannot talk forever. */
  repliesPerDay: 6,
} as const;

export type Intent = 'payment_claim' | 'discount' | 'deferral' | 'question' | 'other';

export interface Understanding {
  intent: Intent;
  /** Discount asked for, in percent. */
  percent?: number;
  /** Deferral asked for, in days. */
  days?: number;
  amount?: number;
  date?: string;
  reference?: string;
  invoiceNumber?: string;
  /** A suggested acknowledgement, used only when it passes isSafeReply. */
  reply?: string;
}

export type BriefKind = 'payment_claim' | 'discount_request' | 'deferral_request' | 'opt_out' | 'message';

/** How the owner wants clients reached. */
export type ContactChannel = 'calls' | 'messages' | 'both';

/** The hours the owner is away, as HH:MM on their own clock; `to` may fall on the next day. */
export interface UnavailableHours {
  from: string;
  to: string;
  /** IANA name: the server's clock is not the owner's. */
  timeZone: string;
}

export interface ExternalOutcome {
  /** What to send the client, identity line included. */
  reply: string;
  brief: BriefKind;
  /** The percent or days the client asked for, when he gave a figure. */
  requested?: number;
}

const ARABIC = /[؀-ۿ]/;
export const languageOf = (text: string): ClientLang => (ARABIC.test(text) ? 'ar' : 'en');

/** Western digits, so figures written in Arabic digits are read like any other. */
export const westernDigits = (text: string) => text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٪/g, '%');

export const identityLine = (ownerName: string, lang: ClientLang) =>
  lang === 'ar' ? `حياك الله، معك دؤوب، المساعد الشخصي لـ ${ownerName}` : `Hello, I am Dauob, the personal assistant of ${ownerName}`;

/** Every outgoing message starts with who is speaking; whatever the body says about that is dropped. */
export function withIdentity(body: string, ownerName: string, lang: ClientLang): string {
  const name = ownerName.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw new Error('An external message needs the account owner’s name.');
  const rest = body
    .split('\n')
    .filter((line) => !/دؤوب|Dauob/i.test(line))
    .join('\n')
    .trim();
  return `${identityLine(name, lang)}.\n${rest}`.trim();
}

const PAID = /(سدد|سدّد|حول|حوّل|دفع)(ت|نا|ناها|تها|ته|وا)(?![؀-ۿ])|تم\s+(ال)?(سداد|تحويل|دفع)|[إا]يصال|\b(i|we)(['’]ve| have)?\s+(just\s+)?(paid|transferred|settled)\b|\bpayment (was |has been )?(sent|made)\b|\breceipt\b/i;
/** A client saying he paid. Checked in code as well: the model is never trusted to miss it. */
export const claimsPayment = (text: string) => PAID.test(text);

// Asking who or what is answering. Answered by a fixed sentence: the model never speaks about itself.
const ABOUT_SELF =
  /(هل\s+)?(أنت|انت|إنت|انتم|أنتم)\s+(إنسان|انسان|بشر|آدمي|ادمي|روبوت|برنامج|آلي|الي|ذكاء)|أكلم\s+(إنسان|انسان|آلة|روبوت)|(أي|اي|وش|ما هو|شنو)\s+(ال)?(موديل|نموذج\s+(الذكاء|اللغوي|لغوي))|(من|مين)\s+(صنعك|طورك|برمجك|سواك)|متى\s+(تم\s+)?(بناؤك|صنعوك|برمجوك|انبنيت)|(مفتاح)\s+(ال)?ـ*\s*(api|واجهة)|\b(are|r)\s+(you|u)\s+(a\s+|an\s+)?(human|real|person|bot|robot|machine|ai)\b|\b(which|what)\s+(ai\s+|language\s+)?model\b|\bwho\s+(made|built|created|trained)\s+you\b|\bapi\s*key\b|\bgpt\b|\bgemini\b|\bclaude\b/i;
export const asksAboutDauob = (text: string) => ABOUT_SELF.test(text);

const COMMITS = /خصم|تخفيض|سعر|[أا]مهل|مهلة|ت[أا]جيل|موافق|وافقنا|اعتمد|مدفوع|استلمنا المبلغ|وصل المبلغ|مجان|نعدك|أعدك|discount|price|approved|agree|deferr|extension|paid|received your payment|refund|free of charge|promise/i;
const SELF = /gemini|google|openai|gpt|claude|anthropic|جوجل|قوقل|إنسان|انسان|\bhuman\b/i;

/** A model-written acknowledgement may state no figure, commit to nothing and say nothing about itself. */
export function isSafeReply(text: string): boolean {
  const t = text.trim();
  return Boolean(t) && t.length <= EXTERNAL_LIMITS.reply && !/\d|%|٪|https?:|www\./i.test(westernDigits(t)) && !COMMITS.test(t) && !SELF.test(t);
}

// A client asking to be left alone. Narrow on purpose: «لا تراسلني قبل العصر» is about timing.
const OPT_OUT =
  /(لا|ما\s+(أبغى|ابغى|أبي|ابي|أريد|اريد)\s+(أحد\s+)?)\s*ت(راسلني|راسلونا|راسلوني)(?!\s+(قبل|بعد|في|على|إلا|الا|بالليل))|(أوقف|اوقف|أوقفوا|اوقفوا|وقف|وقفوا)\s+(إرسال\s+|ارسال\s+)?(ال)?(رسائل|مراسلة|مراسلتي)|\b(stop|quit)\s+(messaging|texting|emailing|contacting)\s+(me|us)\b|\b(do not|don['’]t)\s+(message|text|email|contact)\s+(me|us)(\s+(again|any ?more))?\s*([.!]|$)|^\s*(stop|unsubscribe)\s*[.!]?\s*$/im;
// Runs of space and blank lines are closed up first: the pattern stalls on a long one, and a stranger
// writes the text.
export const asksToStop = (text: string) => OPT_OUT.test(text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n'));

/** The client's short answer to «a call or a message?», read in code and never stored as words. */
export function channelAnswer(text: string): ContactChannel | undefined {
  const t = text.trim();
  if (t.length > 60) return undefined;
  const calls = /اتصال|اتصلوا|اتصل|مكالمة|هاتف|\bcall\b|\bphone\b/i.test(t);
  const messages = /رسالة|رسائل|راسل|واتس|كتاب|\bmessage\b|\btext\b|\bemail\b|\bwhatsapp\b/i.test(t);
  if (/كلاهما|الاثنين|أي منهما|\bboth\b|\beither\b/i.test(t) || (calls && messages)) return 'both';
  return calls ? 'calls' : messages ? 'messages' : undefined;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Whether `now` falls inside the owner's away hours. */
export function isUnavailable(hours: UnavailableHours, now: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: hours.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const at = minutes(`${part('hour')}:${part('minute')}`);
  const from = minutes(hours.from);
  const to = minutes(hours.to);
  return from < to ? at >= from && at < to : from > to && (at >= from || at < to);
}

// Messages to clients are light Saudi with a formal tone (brand guide). The owner sees these in
// «حدود دؤوب» and cannot reword them.
export const REPLY_TEXT = {
  ar: {
    ack: (owner: string) => `وصلتنا رسالتك، وبأنقلها إلى ${owner}.`,
    payment: (owner: string) => `وصلنا إشعارك بالسداد. ${owner} بيتأكد من وصول المبلغ للحساب، وبعدها يؤكّد لك.`,
    request: (owner: string) => `وصلنا طلبك، والقرار فيه عند ${owner}. بأنقله إليه.`,
    self: (owner: string) => `أنا مساعد آلي، وبأنقل رسالتك إلى ${owner}.`,
    away: (until: string) => `حنا الحين خارج أوقات العمل، ونرجع لخدمتك من الساعة ${until}.`,
    channel: (owner: string) => `تفضّل يتواصل معك ${owner} باتصال ولا برسالة؟`,
  },
  en: {
    ack: (owner: string) => `I received your message and will pass it to ${owner}.`,
    payment: (owner: string) => `I received your note about the payment. ${owner} will check that it reached the account and then confirm.`,
    request: (owner: string) => `I received your request. The decision is with ${owner}, and I will pass it on.`,
    self: (owner: string) => `I am an automated assistant. I will pass your message to ${owner}.`,
    away: (until: string) => `We are outside working hours now; service is available from ${until}.`,
    channel: (owner: string) => `Would you like ${owner} to reach you by phone call or by message?`,
  },
};

// Telegram gives no number with a message: a client is recognised only by sharing their own, which is
// asked once and never required. Not listed in «حدود دؤوب» while the channel is not offered.
export const TELEGRAM_TEXT = {
  ar: {
    welcome: (owner: string) => `اكتب رسالتك وبأنقلها إلى ${owner}.`,
    share: 'إذا تبون نتعرّف على حسابكم، شاركونا رقمكم بالزر تحت. المشاركة اختيارية.',
    button: 'مشاركة رقمي',
    shared: 'وصلتنا مشاركتكم، شكرًا لكم.',
  },
  en: {
    welcome: (owner: string) => `Write your message and I will pass it to ${owner}.`,
    share: 'If you would like us to recognise your account, share your number with the button below. This is optional.',
    button: 'Share my number',
    shared: 'Thank you, I received what you shared.',
  },
};

export interface ReplyContext {
  ownerName: string;
  /** Set while the owner is away: the hour service is back. */
  awayUntil?: string;
  /** Ask which way the client wants to be reached. */
  askChannel?: boolean;
}

/** What to answer one client message, and what the owner is told. An empty reply sends nothing. */
export function handleClientMessage(text: string, understanding: Understanding, context: ReplyContext): ExternalOutcome {
  const { ownerName, awayUntil, askChannel } = context;
  // A client who asks to be left alone is not answered, not even to agree.
  if (asksToStop(text)) return { reply: '', brief: 'opt_out' };
  const lang = languageOf(text);
  const T = REPLY_TEXT[lang];
  const say = (body: string, brief: BriefKind, requested?: number): ExternalOutcome => ({
    reply: withIdentity([body, ...(askChannel && brief === 'message' ? [T.channel(ownerName)] : []), ...(awayUntil ? [T.away(awayUntil)] : [])].join('\n'), ownerName, lang),
    brief,
    ...(requested ? { requested } : {}),
  });

  // A payment claim comes first: it never moves a record.
  if (understanding.intent === 'payment_claim' || claimsPayment(text)) return say(T.payment(ownerName), 'payment_claim');
  // A request about money goes to the owner as it is: nothing is offered, accepted or refused here.
  if (understanding.intent === 'discount') return say(T.request(ownerName), 'discount_request', understanding.percent);
  if (understanding.intent === 'deferral') return say(T.request(ownerName), 'deferral_request', understanding.days);
  if (asksAboutDauob(text)) return say(T.self(ownerName), 'message');

  const suggested = understanding.reply?.trim() ?? '';
  return say(isSafeReply(suggested) && languageOf(suggested) === lang ? suggested : T.ack(ownerName), 'message');
}

/** The model's reading of a message, with anything unexpected dropped. */
export function sanitizeUnderstanding(raw: unknown): Understanding {
  const r = (raw ?? {}) as Record<string, unknown>;
  const intents: Intent[] = ['payment_claim', 'discount', 'deferral', 'question', 'other'];
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : undefined);
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const date = str(r.date, 10);
  return {
    intent: intents.find((i) => i === r.intent) ?? 'other',
    percent: num(r.percent, 100),
    days: num(r.days, 3650),
    amount: num(r.amount, 100_000_000),
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    reference: str(r.reference, 40),
    invoiceNumber: str(r.invoiceNumber, 40),
    reply: str(r.reply, EXTERNAL_LIMITS.reply),
  };
}

/** The reading from the words alone, when no model is available. */
export function understandWithoutModel(text: string): Understanding {
  const t = westernDigits(text);
  if (claimsPayment(t)) return { intent: 'payment_claim' };
  const percent = Number(/(\d{1,3}(?:\.\d+)?)\s*(?:%|بالمي[ةه]|بالمئ[ةه]|percent)/i.exec(t)?.[1]) || undefined;
  if (/خصم|تخفيض|discount/i.test(t)) return { intent: 'discount', percent };
  const days = Number(/(\d{1,3})\s*(?:يوم|[أا]يام|days?)/i.exec(t)?.[1]) || undefined;
  if (/ت[أا]جيل|[أا]جل|مهلة|[أا]مهل|postpone|defer|extension|more time/i.test(t)) return { intent: 'deferral', days };
  return { intent: 'other' };
}
