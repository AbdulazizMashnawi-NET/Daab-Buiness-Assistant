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
}

/** What the owner's screen is told; the thread's bookkeeping stays on the server. */
export type FollowUpView = Omit<FollowUp, 'uid' | 'handled' | 'threadId'>;
