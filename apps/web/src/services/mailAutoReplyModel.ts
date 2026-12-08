// «Dauob answers client mail by itself»: a client's email that reaches the owner's Gmail is answered
// from the owner's Gmail, in the same conversation, at once. What may happen is decided here, in code:
// at most MAIL_AUTO_LIMIT replies per conversation, then the conversation goes back to the owner;
// anything about money, terms, paying, signing, deleting or negotiating goes back at once, with one
// fixed sentence and no model text. Nothing here keeps a client's words: only ids, counts and status.
import { asksToStop, languageOf, REPLY_TEXT, withIdentity, type ClientLang } from './dauobExternal';
import { asksForPerson, needsOwner, type ThreadMessage } from './followUpModel';

/** Replies Dauob sends in one conversation before it hands the conversation back. */
export const MAIL_AUTO_LIMIT = 10;
/** Replies across the account in one day (UTC): each is a model call and a mail from his address. */
export const MAIL_AUTO_PER_DAY = 60;
/** A send claimed this long ago and never confirmed: whether it left is unknown, so it is not tried again. */
export const MAIL_CLAIM_MS = 10 * 60_000;
/** Conversations the owner's screen is shown. */
export const MAIL_VIEW_DAYS = 30;

export type MailThreadStatus = 'active' | 'handedBack' | 'stopped' | 'closed';
/** Why Dauob stopped answering in a conversation. */
export type MailHandBack =
  | 'limit'
  | 'money'
  | 'payment'
  | 'terms'
  | 'negotiation'
  | 'delete'
  | 'self'
  | 'person'
  | 'attachment'
  | 'sender'
  | 'unclear'
  | 'refused'
  | 'owner'
  | 'cap'
  | 'clientStop'
  | 'unknownSend';

export interface MailAccount {
  uid: string;
  on: boolean;
  /** The name client messages carry (the identity line). */
  ownerName: string;
  /** Lower-case client addresses from the owner's records, with the names shown on his screen. */
  contacts: { email: string; name: string }[];
  /** What Dauob may tell a client about the business: its name and kind. */
  business?: { name?: string; type?: string };
  /** Gmail's mailbox position: only what arrives after it is read. Empty until the first check after switching on. */
  historyId?: string;
  /** The day (UTC, YYYY-MM-DD) `today` counts replies for. */
  day?: string;
  today?: number;
  updatedAt: string;
}

export interface MailThread {
  threadId: string;
  /** The client's address: the only one Dauob answers in this conversation. */
  client: string;
  clientName: string;
  status: MailThreadStatus;
  reason?: MailHandBack;
  /** Replies Dauob sent here, the fixed ones included. */
  replies: number;
  /** Message ids already dealt with, Dauob's own sends included. */
  handled: string[];
  /** A send claimed and not yet confirmed. */
  pending?: { at: string };
  startedAt: string;
  lastAt: string;
}

/** What the owner's screen is told. */
export type MailThreadView = Pick<MailThread, 'threadId' | 'client' | 'clientName' | 'status' | 'reason' | 'replies' | 'startedAt' | 'lastAt'>;

export interface MailDecision {
  next: MailThread;
  /** A fixed sentence, already with the identity line. */
  send?: string;
  /**
   * The model writes the reply; `next` applies if it is sent, `refused` if it declines, fails or
   * writes what may not leave. `last`: this is the final reply, so the hand-over sentence is added.
   */
  compose?: { lang: ClientLang; last: boolean; refused: MailDecision };
}

// Beyond needsOwner: haggling over a figure, and removing anything. Broad on purpose.
const NEGOTIATION = /تفاوض|نتفاوض|مفاوض|تنزل(?:ون)?\s*(?:لي|لنا|السعر|شوي)|نزّل|نزل\s+(?:لي|لنا)|آخر\s+سعر|اخر\s+سعر|أقل\s+سعر|اقل\s+سعر|أرخص|ارخص|\b(negotiat\w*|haggl\w*|counter[-\s]?offer|best\s+price|lower\s+(?:the\s+)?price|cheaper|bargain)\b/i;
const DELETE = /احذف|حذف|امسح|امسحوا|مسح\s|إزالة|ازالة|شيل(?:وا)?\s|\b(delete|remove|erase|wipe)\b/i;

/** Why this client message is the owner's to answer, or undefined when Dauob may answer it. */
export function handBackReason(message: ThreadMessage, client: string): MailHandBack | undefined {
  const plain = needsOwner(message, client);
  if (plain === 'sender' || plain === 'attachment' || plain === 'unclear' || plain === 'payment') return plain;
  if (NEGOTIATION.test(message.text)) return 'negotiation';
  if (plain) return plain;
  if (DELETE.test(message.text)) return 'delete';
  if (asksForPerson(message.text)) return 'person';
  return undefined;
}

/** The fixed sentence the client gets when the conversation goes back to the owner, or none. */
export function handBackText(reason: MailHandBack, ownerName: string, lang: ClientLang): string | undefined {
  const T = REPLY_TEXT[lang];
  const body =
    reason === 'payment' ? T.payment(ownerName)
    : reason === 'self' ? T.self(ownerName)
    : reason === 'money' || reason === 'terms' || reason === 'negotiation' || reason === 'delete' ? T.request(ownerName)
    : reason === 'person' || reason === 'attachment' || reason === 'unclear' || reason === 'refused' ? T.ack(ownerName)
    : undefined;
  return body ? withIdentity(body, ownerName, lang) : undefined;
}

/** Added under the last reply Dauob may send, so the client knows who carries on. */
export const HANDOVER_TEXT: Record<ClientLang, (owner: string) => string> = {
  ar: (owner) => `ويكمل معك ${owner} بنفسه من هنا.`,
  en: (owner) => `${owner} will carry on with you personally from here.`,
};

/** Room left today across the account. */
export function roomToday(account: Pick<MailAccount, 'day' | 'today'>, now: Date): number {
  const day = now.toISOString().slice(0, 10);
  return MAIL_AUTO_PER_DAY - (account.day === day ? (account.today ?? 0) : 0);
}

/** The account's day count after one more reply. */
export const countReply = (account: MailAccount, now: Date): MailAccount => {
  const day = now.toISOString().slice(0, 10);
  return { ...account, day, today: (account.day === day ? (account.today ?? 0) : 0) + 1 };
};

/**
 * The last check before anything leaves, against what the store holds now: the switch is on, the
 * conversation is still Dauob's, under the limit, and no other send is under way in it.
 */
export function maySend(account: MailAccount | undefined, thread: MailThread | undefined, now: Date): boolean {
  return Boolean(
    account?.on &&
      account.ownerName.trim() &&
      thread &&
      thread.status === 'active' &&
      !thread.pending &&
      thread.replies < MAIL_AUTO_LIMIT &&
      roomToday(account, now) > 0,
  );
}

const handBack = (t: MailThread, reason: MailHandBack): MailThread => ({ ...t, status: 'handedBack', reason });

/**
 * A conversation's first sight: the client's new message is where Dauob starts. Everything before it,
 * the owner's own mail included, is old news; his writing after it takes the conversation back.
 */
export function newThread(threadId: string, client: { email: string; name: string }, messages: ThreadMessage[], fresh: Set<string>, now: Date): MailThread {
  const at = now.toISOString();
  const start = messages.findIndex((m) => fresh.has(m.id) && !m.fromOwner && !m.automated);
  const before = start < 0 ? messages.filter((m) => !fresh.has(m.id)) : messages.slice(0, start);
  return { threadId, client: client.email, clientName: client.name, status: 'active', replies: 0, handled: before.map((m) => m.id), startedAt: at, lastAt: at };
}

/** What the conversation's new messages call for: at most one send, decided before any model is asked. */
export function decide(t: MailThread, messages: ThreadMessage[], ownerName: string, now: Date, room: number): MailDecision {
  if (t.status !== 'active' || t.pending) return { next: t };
  const fresh = messages.filter((m) => !t.handled.includes(m.id));
  if (!fresh.length) return { next: t };
  let next: MailThread = { ...t, handled: [...t.handled, ...fresh.map((m) => m.id)], lastAt: now.toISOString() };
  // He wrote here himself, from Gmail: the conversation is his.
  if (fresh.some((m) => m.fromOwner && !m.automated)) return { next: handBack(next, 'owner') };
  const said = fresh.filter((m) => !m.fromOwner && !m.automated);
  if (!said.length) return { next };
  if (said.some((m) => asksToStop(m.text))) return { next: { ...next, status: 'stopped', reason: 'clientStop' } };
  if (next.replies >= MAIL_AUTO_LIMIT) return { next: handBack(next, 'limit') };
  // The day's allowance is spent: he answers, and no sentence goes out in his name.
  if (room <= 0) return { next: handBack(next, 'cap') };
  const lang = languageOf(said.at(-1)!.text);
  const reason = said.map((m) => handBackReason(m, t.client)).find(Boolean);
  if (reason) {
    const text = handBackText(reason, ownerName, lang);
    next = handBack(next, reason);
    return text ? { next: { ...next, replies: next.replies + 1 }, send: text } : { next };
  }
  const replies = next.replies + 1;
  const last = replies >= MAIL_AUTO_LIMIT;
  const refusedText = handBackText('refused', ownerName, lang)!;
  return {
    next: last ? handBack({ ...next, replies }, 'limit') : { ...next, replies },
    compose: { lang, last, refused: { next: { ...handBack(next, 'refused'), replies }, send: refusedText } },
  };
}

/** The model's reply as it leaves: identity line first, the hand-over sentence after the last one. */
export const replyBody = (text: string, ownerName: string, lang: ClientLang, last: boolean) =>
  withIdentity(last ? `${text.trim()}\n${HANDOVER_TEXT[lang](ownerName)}` : text.trim(), ownerName, lang);

/**
 * He answered through Daab (his intent, worded by Dauob and approved by him): the conversation is
 * Dauob's again while replies remain, so it carries on gathering what is needed.
 */
export function afterOwnerAnswer(t: MailThread, sentId: string, now: Date): MailThread {
  const at = now.toISOString();
  const more = t.replies < MAIL_AUTO_LIMIT && t.status !== 'stopped';
  return { ...t, handled: [...t.handled, sentId].slice(-400), lastAt: at, pending: undefined, ...(more ? { status: 'active', reason: undefined } : { status: 'closed' }) };
}

/** A worded answer may leave once he read it: in the client's language, with no link. */
export const ownerTextOk = (text: string, lang: ClientLang) => text.trim().length > 0 && text.length <= 2000 && languageOf(text) === lang && !/https?:|www\./i.test(text);

export const viewOf = ({ threadId, client, clientName, status, reason, replies, startedAt, lastAt }: MailThread): MailThreadView => ({
  threadId, client, clientName, status, ...(reason ? { reason } : {}), replies, startedAt, lastAt,
});
