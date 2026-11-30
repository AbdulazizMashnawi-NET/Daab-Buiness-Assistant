// The rules of every conversation Dauob has with a client (Gmail, WhatsApp), shared by the server that
// answers and the app that shows the brief. The model only reads the client's message and may word a
// plain acknowledgement; who is speaking, what is offered and what waits for the owner is decided here.
// Dauob never changes a record and never gives a final word: that is the owner's.

export type ClientLang = 'ar' | 'en';
export type Channel = 'whatsapp' | 'gmail';

export const EXTERNAL_LIMITS = {
  /** Characters of one client message kept and shown to the model. */
  message: 1500,
  /** Characters of a model-written acknowledgement. */
  reply: 400,
  /** Automatic replies to one contact in a day, so two machines cannot talk forever. */
  repliesPerDay: 6,
} as const;

export interface NegotiationLimits {
  /** Highest discount in percent; 0 forbids any. */
  maxDiscount: number;
  /** Longest payment deferral in days; 0 forbids any. */
  maxDeferralDays: number;
}

export type Intent = 'payment_claim' | 'discount' | 'deferral' | 'accept' | 'reject' | 'question' | 'other';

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

export type NegotiationStatus = 'awaiting_approval' | 'active' | 'agreed' | 'over_limit' | 'declined' | 'closed';

export interface Negotiation {
  kind: 'discount' | 'deferral';
  /** What the client last asked for (percent or days); 0 when no figure was given. */
  requested: number;
  /** What Dauob last offered. */
  offer: number;
  status: NegotiationStatus;
}

export type BriefKind = 'payment_claim' | 'negotiation_request' | 'negotiation_offer' | 'negotiation_agreed' | 'negotiation_over_limit' | 'negotiation_declined' | 'message';

export interface ExternalOutcome {
  /** What to send the client, identity line included. */
  reply: string;
  negotiation: Negotiation | null;
  brief: BriefKind;
}

const ARABIC = /[؀-ۿ]/;
export const languageOf = (text: string): ClientLang => (ARABIC.test(text) ? 'ar' : 'en');

/** Western digits, so figures written in Arabic digits are read like any other. */
export const westernDigits = (text: string) => text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٪/g, '%');

export const identityLine = (ownerName: string, lang: ClientLang) =>
  lang === 'ar' ? `مرحباً، أنا دؤوب، المساعد الشخصي لـ ${ownerName}` : `Hello, I am Dauob, the personal assistant of ${ownerName}`;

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

const COMMITS = /خصم|تخفيض|[أا]مهل|مهلة|ت[أا]جيل|موافق|وافقنا|اعتمد|مدفوع|استلمنا المبلغ|وصل المبلغ|مجان|discount|approved|agree|deferr|extension|paid|received your payment|refund|free of charge/i;

/** A model-written acknowledgement may state no figure and commit to nothing. */
export function isSafeReply(text: string): boolean {
  const t = text.trim();
  return Boolean(t) && t.length <= EXTERNAL_LIMITS.reply && !/\d|%|٪|https?:|www\./i.test(westernDigits(t)) && !COMMITS.test(t);
}

const TEXT = {
  ar: {
    ack: (owner: string) => `وصلتني رسالتك، وبوصلها لـ ${owner} ونرجع لك.`,
    payment: (owner: string) => `وصلتني إفادتك بالسداد. ${owner} بيتأكد من وصول المبلغ للحساب ثم نؤكد لك.`,
    request: (owner: string) => `وصلني طلبك. بعرضه على ${owner} قبل أي رد عليه.`,
    escalate: (owner: string) => `طلبك يحتاج قرار ${owner} شخصياً، وبنرجع لك.`,
    discount: (n: number) => `نقدر نقدم لك خصم ${n}%، بشرط التأكيد النهائي. هل يناسبك؟`,
    deferral: (n: number) => `نقدر نمهلك ${n} يوم للسداد، بشرط التأكيد النهائي. هل يناسبك؟`,
    agreed: (owner: string) => `ممتاز. بعرض ما وصلنا له على ${owner} للتأكيد النهائي.`,
  },
  en: {
    ack: (owner: string) => `I received your message and will pass it to ${owner}.`,
    payment: (owner: string) => `I received your note about the payment. ${owner} will check that it reached the account and then confirm.`,
    request: (owner: string) => `I received your request. I will put it to ${owner} before answering it.`,
    escalate: (owner: string) => `Your request needs a decision from ${owner}. We will get back to you.`,
    discount: (n: number) => `We can offer a ${n}% discount, subject to final confirmation. Would that work for you?`,
    deferral: (n: number) => `We can give you ${n} more days to pay, subject to final confirmation. Would that work for you?`,
    agreed: (owner: string) => `Good. I will put what we reached to ${owner} for final confirmation.`,
  },
};

export const capOf = (kind: Negotiation['kind'], limits: NegotiationLimits) => Math.max(0, kind === 'discount' ? limits.maxDiscount : limits.maxDeferralDays);

const figure = (u: Understanding, kind: Negotiation['kind']) => {
  const n = kind === 'discount' ? u.percent : u.days;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
};

function outcome(body: string, ownerName: string, lang: ClientLang, negotiation: Negotiation | null, brief: BriefKind): ExternalOutcome {
  return { reply: withIdentity(body, ownerName, lang), negotiation, brief };
}

/** The first offer sits below the limit, and never above what the client asked for. */
export function firstOffer(requested: number, cap: number): number {
  const opening = Math.max(1, Math.floor(cap / 2));
  return Math.min(cap, requested ? Math.min(requested, opening) : opening);
}

/** The owner let Dauob start: the opening offer. Null when there is nothing he may offer. */
export function startNegotiation(negotiation: Negotiation, limits: NegotiationLimits, ownerName: string, lang: ClientLang): ExternalOutcome | null {
  const cap = capOf(negotiation.kind, limits);
  if (negotiation.status !== 'awaiting_approval' || cap < 1 || negotiation.requested > cap) return null;
  const offer = firstOffer(negotiation.requested, cap);
  return outcome(TEXT[lang][negotiation.kind](offer), ownerName, lang, { ...negotiation, offer, status: 'active' }, 'negotiation_offer');
}

/** What to answer one client message, and what the owner is told. */
export function handleClientMessage(
  text: string,
  understanding: Understanding,
  context: { ownerName: string; limits: NegotiationLimits; negotiation: Negotiation | null },
): ExternalOutcome {
  const { ownerName, limits, negotiation } = context;
  const lang = languageOf(text);
  const T = TEXT[lang];
  const say = (body: string, next: Negotiation | null, brief: BriefKind) => outcome(body, ownerName, lang, next, brief);

  // A payment claim comes first: it never moves a negotiation or a record.
  if (understanding.intent === 'payment_claim' || claimsPayment(text)) return say(T.payment(ownerName), negotiation, 'payment_claim');

  const asked: Negotiation['kind'] | null = understanding.intent === 'discount' || understanding.intent === 'deferral' ? understanding.intent : null;
  const open = negotiation && negotiation.status !== 'closed' ? negotiation : null;

  if (open?.status === 'active') {
    const cap = capOf(open.kind, limits);
    const wanted = figure(understanding, open.kind);
    // Asking for the other concession as well is the owner's decision.
    if ((asked && asked !== open.kind) || wanted > cap || open.offer > cap) {
      return say(T.escalate(ownerName), { ...open, requested: wanted || open.requested, status: 'over_limit' }, 'negotiation_over_limit');
    }
    if (wanted && wanted <= open.offer && understanding.intent !== 'question') return say(T.agreed(ownerName), { ...open, requested: wanted, offer: wanted, status: 'agreed' }, 'negotiation_agreed');
    if (understanding.intent === 'accept' && !wanted) return say(T.agreed(ownerName), { ...open, status: 'agreed' }, 'negotiation_agreed');
    if (understanding.intent === 'reject' || asked) {
      const next = Math.min(cap, wanted || open.requested || cap);
      if (next > open.offer) return say(T[open.kind](next), { ...open, requested: wanted || open.requested, offer: next }, 'negotiation_offer');
      return say(T.escalate(ownerName), { ...open, status: 'declined' }, 'negotiation_declined');
    }
    return say(T.ack(ownerName), open, 'message');
  }

  if (asked) {
    const wanted = figure(understanding, asked);
    const cap = capOf(asked, limits);
    // Once the owner has the decision, further asking changes nothing but what he is told.
    if (open && open.status !== 'awaiting_approval') return say(T.escalate(ownerName), open, open.status === 'agreed' ? 'negotiation_agreed' : 'negotiation_over_limit');
    const next: Negotiation = { kind: asked, requested: wanted, offer: 0, status: cap < 1 || wanted > cap ? 'over_limit' : 'awaiting_approval' };
    return next.status === 'over_limit'
      ? say(T.escalate(ownerName), next, 'negotiation_over_limit')
      : say(T.request(ownerName), next, 'negotiation_request');
  }

  const suggested = understanding.reply?.trim() ?? '';
  return say(isSafeReply(suggested) && languageOf(suggested) === lang ? suggested : T.ack(ownerName), negotiation, 'message');
}

/** The model's reading of a message, with anything unexpected dropped. */
export function sanitizeUnderstanding(raw: unknown): Understanding {
  const r = (raw ?? {}) as Record<string, unknown>;
  const intents: Intent[] = ['payment_claim', 'discount', 'deferral', 'accept', 'reject', 'question', 'other'];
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

/** Figures read from the words when no model is available, so a limit is still enforced. */
export function understandWithoutModel(text: string): Understanding {
  const t = westernDigits(text);
  if (claimsPayment(t)) return { intent: 'payment_claim' };
  const percent = Number(/(\d{1,3}(?:\.\d+)?)\s*(?:%|بالمي[ةه]|بالمئ[ةه]|percent)/i.exec(t)?.[1]) || undefined;
  if (/خصم|تخفيض|discount/i.test(t)) return { intent: 'discount', percent };
  const days = Number(/(\d{1,3})\s*(?:يوم|[أا]يام|days?)/i.exec(t)?.[1]) || undefined;
  if (/ت[أا]جيل|[أا]جل|مهلة|[أا]مهل|postpone|defer|extension|more time/i.test(t)) return { intent: 'deferral', days };
  // A figure without the word still counts against the limit while a negotiation is open.
  return { intent: 'other', ...(percent ? { percent } : {}), ...(days ? { days } : {}) };
}
