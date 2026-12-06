// «Send and follow up», as the browser and the server agree on it.
import type { FollowUp } from './followUpModel';

export const FOLLOW_UP_PATH = '/api/followups';

export const FOLLOW_UP_LIMITS = {
  subject: 200,
  body: 4000,
  name: 80,
  /** Conversations followed at once, per account. */
  active: 20,
  /** New ones in a day, per account. */
  perDay: 30,
} as const;

export interface NewFollowUp {
  to: string;
  clientName: string;
  ownerName: string;
  subject: string;
  body: string;
  /** Exactly three, as shown on the approval card. */
  chases: string[];
  /** Dauob writes the follow-ups and answers the client by itself, within the limits the card shows. */
  auto?: boolean;
  /** The Gmail id of the client's mail this answers: the first message then goes in that conversation. */
  replyTo?: string;
}

/** Why the server did not do it. */
export type FollowUpRefusal = 'notConnected' | 'limit' | 'missing' | 'busy' | 'refused' | 'already' | 'unavailable' | 'invalid';

/** What the owner's screen is told; the thread's bookkeeping stays on the server. */
export type FollowUpView = Omit<FollowUp, 'uid' | 'handled' | 'threadId'>;
