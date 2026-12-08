// «Send and follow up»: the owner approves a mail and its three follow-ups once, and Dauob sends them
// from the owner's own Gmail. What happens next is decided here, in code. Three kinds of words go out
// by themselves: the approved texts, the fixed sentences below, and, when the owner left Dauob
// answering on, what the model writes. The model only ever writes one short message at a time; a
// client's message that touches money, terms, payment, an attachment or anything unclear never reaches
// it: it goes back to the owner (`needsOwner`). The model's text is checked again in code before it leaves.
import { asksAboutDauob, asksToStop, claimsPayment, isSafeReply, languageOf, REPLY_TEXT, understandWithoutModel, withIdentity, type ClientLang } from './dauobExternal';

/** Days of silence before each follow-up, counted from the owner's last message. */
export const CHASE_DAYS = [3, 6, 9] as const;
/** Silence after the last follow-up before the owner is told. */
export const AFTER_LAST_DAYS = 3;
export const MAX_CLIENT_REPLIES = 10;
export const HUMAN_WORKING_DAYS = 5;
/** What Dauob may answer by itself in one conversation. Reaching a limit hands the conversation back. */
export const AUTO_PER_THREAD = 6;
export const AUTO_PER_THREAD_DAY = 3;
export const AUTO_PER_ACCOUNT_DAY = 20;
/** A client message longer than this is not answered by the model. */
export const AUTO_MAX_CHARS = 1500;
export const MAX_LOG = 30;
/** A reply the owner has not answered is followed no longer than this after Dauob's last message. */
export const STALE_DAYS = 30;
export const DAY = 86_400_000;

export type FollowUpStatus = 'waiting' | 'yourTurn' | 'done' | 'stopped' | 'failed';
export type FollowUpReason = 'noReply' | 'maxReplies' | 'clientStop' | 'owner' | 'ownerByHand' | 'disconnected' | 'refused' | 'gone' | 'unknownSend' | 'expired';
export type SendKind = 'first' | 'chase' | 'ack' | 'human' | 'reply' | 'answer';
/** Why Dauob did not answer by itself and left the conversation to the owner. */
export type NeedsReason = 'money' | 'payment' | 'terms' | 'self' | 'attachment' | 'sender' | 'unclear' | 'person' | 'cap' | 'refused';

/** What Dauob sent, or why it handed back. Dauob's own words only: never the client's. */
export interface LogEntry {
  at: string;
  kind: SendKind | 'toOwner';
  text: string;
  why?: NeedsReason;
}

export interface FollowUp {
  id: string;
  uid: string;
  to: string;
  clientName: string;
  ownerName: string;
  subject: string;
  lang: ClientLang;
  /** The follow-ups as the owner approved them. */
  chases: string[];
  threadId: string;
  /** Message ids already dealt with, the ones sent from here included. */
  handled: string[];
  status: FollowUpStatus;
  reason?: FollowUpReason;
  /** The owner's last message: silence is counted from it. */
  since: string;
  lastSentAt: string;
  chased: number;
  clientReplies: number;
  acked: boolean;
  /** He answers this conversation himself (from Gmail, or he said so): Dauob sends nothing until he hands it back. */
  tookOver?: boolean;
  /** The client asked for a person and was promised an answer by this day (YYYY-MM-DD). */
  personBy?: string;
  /** The client's last message, opened by the owner like any mail: its words are not kept here. */
  replyId?: string;
  /** A send claimed and not yet confirmed. */
  pending?: { kind: SendKind; at: string };
  /** Dauob writes the follow-ups and answers the client by itself, within `needsOwner`'s limits. */
  auto?: boolean;
  /** Why the last client message was left to the owner. */
  needs?: NeedsReason;
  autoReplies?: number;
  /** The day (UTC, YYYY-MM-DD) `autoToday` counts answers for. */
  autoDay?: string;
  autoToday?: number;
  log?: LogEntry[];
  createdAt: string;
}

export const isActive = (f: Pick<FollowUp, 'status'>) => f.status === 'waiting' || f.status === 'yourTurn';

export interface ThreadMessage {
  id: string;
  /** Sent from the owner's mailbox. */
  fromOwner: boolean;
  automated: boolean;
  text: string;
  /** Lower-case address it came from. */
  from?: string;
  /** Anything attached, or inline: the model cannot see it. */
  attachment?: boolean;
  /** The mail's subject line, to answer under it. */
  subject?: string;
}

export interface Decision {
  next: FollowUp;
  send?: { kind: SendKind; body: string };
  /**
   * The model is asked for the text; `next` applies if it is sent, `refused` if it declines, fails or
   * writes something unsafe. The server asks before it claims the send.
   */
  compose?: { kind: 'answer' | 'chase'; refused: Decision };
}

/** The thread as the model may see it: Dauob's side and the client's, cleaned of what outsiders must not reach it. */
export interface ComposeInput {
  /**
   * `owner`: a draft from the details the owner gave, which he reads before it is sent.
   * `converse`: «Dauob answers client mail»: it carries the conversation, asks and gathers what the
   * owner will need, and commits to nothing.
   */
  kind: 'answer' | 'chase' | 'owner' | 'converse';
  details?: string;
  /** What Dauob may say about the business it speaks for. */
  business?: { name?: string; type?: string };
  lang: ClientLang;
  ownerName: string;
  thread: { side: 'owner' | 'client'; text: string }[];
}

// Wanting to talk to somebody, which is not asking whether Dauob is somebody.
const PERSON =
  /(?:[أا]كلم|[أا]تكلم\s+مع|[أا]تواصل\s+مع|[أا]حاكي|حولني\s+(?:على|ل)|حوّلني\s+(?:على|ل))\s*(?:ال|لل)?(?:إنسان|انسان|بشر|موظف|شخص|مسؤول|مسئول|[أا]حد|صاحب)|(?:إنسان|انسان|موظف|شخص|مسؤول|مسئول|[أا]حد)\s+(?:حقيقي|يكلمني|يتصل\s+(?:علي|بي)|يتواصل\s+معي|يرد\s+علي)|(?:كلموني|خل[يّ]?\s*[أا]حد\s+يكلمني)|\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+|an\s+|the\s+)?(?:real\s+)?(?:human|person|someone|somebody|representative|manager|owner)\b|\b(?:i|we)\s+(?:want|need)\s+(?:a\s+)?(?:real\s+)?(?:human|person)\b|\bconnect me (?:to|with) (?:a\s+|an\s+|the\s+)?(?:human|person|someone|manager|owner)\b/i;
export const asksForPerson = (text: string) => PERSON.test(text);

const FIXED: Record<'ack' | 'human', Record<ClientLang, string>> = {
  ack: { ar: 'وصلتنا رسالتك، وبيوصلك الرد قريب.', en: 'We received your message, and a reply is on its way.' },
  human: { ar: `تمام، بيرد عليك خلال ${HUMAN_WORKING_DAYS} أيام عمل.`, en: `Sure. You will get an answer within ${HUMAN_WORKING_DAYS} working days.` },
};

/** The two sentences sent without the owner, as the approval card must show them. */
export const fixedText = (kind: 'ack' | 'human' | 'self', ownerName: string, lang: ClientLang) =>
  withIdentity(kind === 'self' ? REPLY_TEXT[lang].self(ownerName) : FIXED[kind][lang], ownerName, lang);

// Words that make a message the owner's to answer. Broad on purpose: a false alarm costs the owner a
// glance, a miss costs a promise he did not make.
const MONEY = /سعر|أسعار|اسعار|تكلف|كلفة|خصم|تخفيض|مبلغ|ريال|رسوم|دفع|سداد|تحويل|فاتور|ميزانية|\b(price|prices|pricing|cost|costs|quote|quotation|fee|fees|rate|rates|discount|invoice|pay|paid|payment|refund|deposit|budget|sar|usd)\b|[$€]/i;
const TERMS = /عقد|عقود|شروط|بنود|ضمان|التزام|إلغاء|الغاء|استرجاع|استرداد|تعويض|اتفاق|اتفاقية|توقيع|\b(contract|terms|warranty|guarantee|cancel|cancellation|agreement|sign|signed|liability|refund)\b/i;

// Words a message Dauob writes by itself must never hold: agreeing, accepting, confirming, promising.
const AGREES = /وافق|نوافق|توافق|موافق|نعتمد|اعتمد|معتمد|نؤكد|أكدنا|اكدنا|مؤكد|نضمن|مضمون|نلتزم|اتفقنا|تم الاتفاق|أكيد بنسوي|بنسوي لكم|بنرسل لكم|نتعهد|\b(agree|agreed|accept|accepted|approve|confirm|confirmed|guarantee|promise|commit|deal|will send|will deliver)\b/i;

/** A message the model wrote may leave only if it states no figure, commits to nothing and touches no money or terms. */
export const isSafeAutoText = (text: string, lang: ClientLang) =>
  isSafeReply(text) && languageOf(text) === lang && !AGREES.test(text) && !MONEY.test(text) && !TERMS.test(text) && !asksAboutDauob(text);

/** Why Dauob must not answer this message by itself, or undefined when it may. Decided in code, before any model. */
export function needsOwner(message: ThreadMessage, to: string): NeedsReason | undefined {
  if (message.from && message.from !== to.trim().toLowerCase()) return 'sender';
  if (message.attachment) return 'attachment';
  const text = message.text.trim();
  if (!text || text.length > AUTO_MAX_CHARS) return 'unclear';
  if (claimsPayment(text)) return 'payment';
  if (understandWithoutModel(text).intent !== 'other' || MONEY.test(text)) return 'money';
  if (TERMS.test(text)) return 'terms';
  if (asksAboutDauob(text)) return 'self';
  return undefined;
}

export const textLang = languageOf;

/** The day `count` Saudi working days after `from`: Friday and Saturday do not count. */
export function addWorkingDays(from: Date, count: number): string {
  // Riyadh is UTC+3 all year.
  let at = from.getTime() + 3 * 3_600_000;
  for (let left = count; left > 0; ) {
    at += DAY;
    const day = new Date(at).getUTCDay();
    if (day !== 5 && day !== 6) left -= 1;
  }
  return new Date(at).toISOString().slice(0, 10);
}

const stop = (f: FollowUp, status: FollowUpStatus, reason: FollowUpReason): FollowUp => ({ ...f, status, reason });

/**
 * What the thread's new messages call for: at most one send, and `next` as it is if nothing is new.
 * Messages are read in the order written.
 */
export function onMessages(f: FollowUp, messages: ThreadMessage[], now: Date, accountRoom = 0): Decision {
  if (!isActive(f)) return { next: f };
  const fresh = messages.filter((m) => !f.handled.includes(m.id));
  if (!fresh.length) return { next: f };
  let next: FollowUp = { ...f, handled: [...f.handled, ...fresh.map((m) => m.id)] };
  let send: Decision['send'];
  const held: (NeedsReason | undefined)[] = [];
  let personAsked = false;
  for (const message of fresh) {
    // An out-of-office note is neither an answer nor something to answer.
    if (message.automated) continue;
    // He wrote to the client himself, from Gmail: the conversation is his until he hands it back.
    if (message.fromOwner) {
      next = takeOver(next);
      continue;
    }
    next = { ...next, status: 'yourTurn', clientReplies: next.clientReplies + 1, replyId: message.id };
    if (asksToStop(message.text)) return { next: stop(next, 'stopped', 'clientStop') };
    held.push(needsOwner(message, f.to));
    if (asksForPerson(message.text)) {
      personAsked = true;
      if (!next.personBy) {
        next = { ...next, personBy: addWorkingDays(now, HUMAN_WORKING_DAYS), acked: true };
        send = { kind: 'human', body: fixedText('human', next.ownerName, next.lang) };
      }
    } else if (!next.acked) {
      next = { ...next, acked: true };
      const self = held.at(-1) === 'self';
      send = { kind: 'ack', body: fixedText(self ? 'self' : 'ack', next.ownerName, languageOf(message.text)) };
    }
    if (next.clientReplies >= MAX_CLIENT_REPLIES) return { next: stop(next, 'done', 'maxReplies'), send };
  }
  // His conversation: not even the receipt goes, he answers.
  if (next.tookOver) return { next };
  if (!f.auto) return { next, send };

  // Dauob answers by itself only when every new message is plainly its to answer, and within its limits.
  const day = now.toISOString().slice(0, 10);
  const today = f.autoDay === day ? (f.autoToday ?? 0) : 0;
  const why = held.find(Boolean) ?? (personAsked ? ('person' as const) : undefined);
  const over = (f.autoReplies ?? 0) >= AUTO_PER_THREAD || today >= AUTO_PER_THREAD_DAY || accountRoom <= 0 ? ('cap' as const) : undefined;
  const handBack = why ?? over;
  const toOwner = handBack ? { next: withLog({ ...next, needs: handBack }, { at: now.toISOString(), kind: 'toOwner', text: '', why: handBack }), send } : { next, send };
  if (handBack || f.status !== 'waiting') return toOwner;
  // `refused`: the model declined or wrote something unsafe, so the owner is told and the receipt goes out as before.
  const refusal = { ...toOwner, next: withLog({ ...next, needs: 'refused' as const }, { at: now.toISOString(), kind: 'toOwner', text: '', why: 'refused' }) };
  return { next: afterAnswer({ ...next, status: 'waiting' }, now), compose: { kind: 'answer', refused: refusal } };
}

const withLog = (f: FollowUp, entry: LogEntry): FollowUp => ({ ...f, log: [...(f.log ?? []), entry].slice(-MAX_LOG) });
export const logSent = (f: FollowUp, kind: SendKind, text: string, now: Date): FollowUp => withLog(f, { at: now.toISOString(), kind, text });

/** Dauob answered by itself: silence is counted again from this message, and the day's count rises. */
export function afterAnswer(f: FollowUp, now: Date): FollowUp {
  const day = now.toISOString().slice(0, 10);
  return { ...afterOwnerReply(f, now), acked: true, needs: undefined, autoReplies: (f.autoReplies ?? 0) + 1, autoDay: day, autoToday: (f.autoDay === day ? (f.autoToday ?? 0) : 0) + 1 };
}

/** What silence calls for now: the next follow-up, the end, or nothing. */
export function onSilence(f: FollowUp, now: Date, day: number = DAY): Decision {
  if (f.pending || !isActive(f)) return { next: f };
  const quiet = now.getTime() - Date.parse(f.lastSentAt);
  if (f.status === 'yourTurn') return { next: quiet >= STALE_DAYS * day ? stop(f, 'done', 'expired') : f };
  if (f.chased >= f.chases.length || f.chased >= CHASE_DAYS.length) {
    return { next: quiet >= AFTER_LAST_DAYS * day ? stop(f, 'done', 'noReply') : f };
  }
  // A server that was off for a week sends one follow-up, not all it missed.
  if (now.getTime() - Date.parse(f.since) < CHASE_DAYS[f.chased] * day || quiet < day) return { next: f };
  const approved: Decision = { next: { ...f, chased: f.chased + 1 }, send: { kind: 'chase', body: withIdentity(f.chases[f.chased], f.ownerName, f.lang) } };
  // The owner's own texts are the fallback when Dauob writes the follow-up itself.
  return f.auto ? { next: approved.next, compose: { kind: 'chase', refused: approved } } : approved;
}

/** The owner answered through Daab: silence is counted again from this message, and Dauob carries on. */
export function afterOwnerReply(f: FollowUp, now: Date, chases?: string[]): FollowUp {
  const at = now.toISOString();
  return { ...f, status: 'waiting', reason: undefined, needs: undefined, tookOver: false, since: at, lastSentAt: at, chased: 0, ...(chases ? { chases } : {}) };
}

/** He answers himself: nothing more is sent in this conversation until he hands it back. */
export const takeOver = (f: FollowUp): FollowUp => ({ ...f, status: 'yourTurn', tookOver: true, needs: undefined });

/** He hands the conversation back without writing: Dauob follows up again, counted from now. */
export const handBackToDauob = (f: FollowUp, now: Date): FollowUp => afterOwnerReply(f, now);
