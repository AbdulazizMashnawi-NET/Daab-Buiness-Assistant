// «Send and follow up»: the owner approves a mail and its three follow-ups once, and Dauob sends them
// from the owner's own Gmail. What happens next is decided here, in code: the only words that ever go
// out by themselves are the approved follow-ups and the two fixed sentences below. Nothing is written
// from a client's mail, which is someone else's words.
import { asksToStop, languageOf, withIdentity, type ClientLang } from './dauobExternal';

/** Days of silence before each follow-up, counted from the owner's last message. */
export const CHASE_DAYS = [3, 6, 9] as const;
/** Silence after the last follow-up before the owner is told. */
export const AFTER_LAST_DAYS = 3;
export const MAX_CLIENT_REPLIES = 10;
export const HUMAN_WORKING_DAYS = 5;
/** A reply the owner has not answered is followed no longer than this after Dauob's last message. */
export const STALE_DAYS = 30;
export const DAY = 86_400_000;

export type FollowUpStatus = 'waiting' | 'yourTurn' | 'done' | 'stopped' | 'failed';
export type FollowUpReason = 'noReply' | 'maxReplies' | 'clientStop' | 'owner' | 'ownerByHand' | 'disconnected' | 'refused' | 'gone' | 'unknownSend' | 'expired';
export type SendKind = 'first' | 'chase' | 'ack' | 'human' | 'reply';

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
  /** The client asked for a person and was promised an answer by this day (YYYY-MM-DD). */
  personBy?: string;
  /** The client's last message, opened by the owner like any mail: its words are not kept here. */
  replyId?: string;
  /** A send claimed and not yet confirmed. */
  pending?: { kind: SendKind; at: string };
  createdAt: string;
}

export const isActive = (f: Pick<FollowUp, 'status'>) => f.status === 'waiting' || f.status === 'yourTurn';

export interface ThreadMessage {
  id: string;
  /** Sent from the owner's mailbox. */
  fromOwner: boolean;
  automated: boolean;
  text: string;
}

export interface Decision {
  next: FollowUp;
  send?: { kind: SendKind; body: string };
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
export const fixedText = (kind: 'ack' | 'human', ownerName: string, lang: ClientLang) => withIdentity(FIXED[kind][lang], ownerName, lang);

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
export function onMessages(f: FollowUp, messages: ThreadMessage[], now: Date): Decision {
  if (!isActive(f)) return { next: f };
  const fresh = messages.filter((m) => !f.handled.includes(m.id));
  if (!fresh.length) return { next: f };
  let next: FollowUp = { ...f, handled: [...f.handled, ...fresh.map((m) => m.id)] };
  let send: Decision['send'];
  for (const message of fresh) {
    // An out-of-office note is neither an answer nor something to answer.
    if (message.automated) continue;
    // He wrote to the client himself, from Gmail: the conversation is his again.
    if (message.fromOwner) return { next: stop(next, 'stopped', 'ownerByHand') };
    next = { ...next, status: 'yourTurn', clientReplies: next.clientReplies + 1, replyId: message.id };
    if (asksToStop(message.text)) return { next: stop(next, 'stopped', 'clientStop') };
    if (asksForPerson(message.text)) {
      if (!next.personBy) {
        next = { ...next, personBy: addWorkingDays(now, HUMAN_WORKING_DAYS), acked: true };
        send = { kind: 'human', body: fixedText('human', next.ownerName, next.lang) };
      }
    } else if (!next.acked) {
      next = { ...next, acked: true };
      send = { kind: 'ack', body: fixedText('ack', next.ownerName, next.lang) };
    }
    if (next.clientReplies >= MAX_CLIENT_REPLIES) return { next: stop(next, 'done', 'maxReplies'), send };
  }
  return { next, send };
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
  return { next: { ...f, chased: f.chased + 1 }, send: { kind: 'chase', body: withIdentity(f.chases[f.chased], f.ownerName, f.lang) } };
}

/** The owner answered through Daab: silence is counted again from this message. */
export function afterOwnerReply(f: FollowUp, now: Date, chases?: string[]): FollowUp {
  const at = now.toISOString();
  return { ...f, status: 'waiting', reason: undefined, since: at, lastSentAt: at, chased: 0, ...(chases ? { chases } : {}) };
}
