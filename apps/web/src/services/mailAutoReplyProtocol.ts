// «Dauob answers client mail by itself», as the browser and the server agree on it.
import type { MailThreadView } from './mailAutoReplyModel';

export const MAIL_AUTO_PATH = '/api/dauob/mail-auto';

export interface MailAutoState {
  /** The server can read Gmail and Dauob can write (a Gemini key is set). */
  available: boolean;
  on: boolean;
  /** Conversations Dauob answered or handed back in the last days, newest first. */
  threads: MailThreadView[];
}

/** What the app sends: the switch, and with it the name and client addresses Dauob answers with. */
export interface MailAutoSettings {
  on?: boolean;
  ownerName?: string;
  contacts?: { email: string; name: string }[];
  business?: { name?: string; type?: string };
}

/** Built when the owner asks, from the conversation as it is in Gmail; the server keeps none of it. */
export interface MailThreadSummary {
  /** What was said, in two short sentences at most. */
  said: string;
  /** What the client wants from the owner now. */
  wants: string;
}

export type MailAutoRefusal = 'notConnected' | 'unavailable' | 'missing' | 'limit' | 'invalid' | 'refused' | 'busy';
