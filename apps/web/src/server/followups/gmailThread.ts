// One conversation in the owner's own Gmail, with the short-lived token of that account's connection.
import type { ThreadMessage } from '../../services/followUpModel';
import { addressOf, isAutomated, plainText } from '../webhooks/gmail';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface Outgoing {
  to: string;
  subject: string;
  body: string;
  /** The conversation it continues; none for the first mail. */
  threadId?: string;
  /** Sent with nobody pressing send, so that other machines do not answer it. */
  automatic?: boolean;
}

type Payload = NonNullable<Parameters<typeof plainText>[0]>;
interface Message {
  id: string;
  threadId: string;
  labelIds?: string[];
  payload?: Payload;
}

/** Anything attached or inline: the model cannot see it, so it is not answered. */
const hasAttachment = (part: Payload): boolean => Boolean(part.body?.attachmentId) || (part.parts ?? []).some(hasAttachment);

const header = (message: Message, name: string) => message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
const encodedWord = (value: string) => `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;

export function mime(mail: Outgoing, inReplyTo: string): string {
  const subject = mail.threadId && !/^re:/i.test(mail.subject) ? `Re: ${mail.subject}` : mail.subject;
  return [
    `To: ${oneLine(mail.to)}`,
    `Subject: ${encodedWord(oneLine(subject))}`,
    ...(inReplyTo ? [`In-Reply-To: ${oneLine(inReplyTo)}`, `References: ${oneLine(inReplyTo)}`] : []),
    ...(mail.automatic ? ['Auto-Submitted: auto-generated'] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(mail.body, 'utf8').toString('base64'),
  ].join('\r\n');
}

/** Google answered with a refusal. A 4xx means nothing was done; anything else leaves that unknown. */
export class GmailRefused extends Error {
  constructor(readonly status: number) {
    super(`Gmail request failed (${status}).`);
  }
}

/** Not allowed, not found or malformed: asking again would get the same answer. Not «too many». */
export const isFinal = (err: unknown): err is GmailRefused => err instanceof GmailRefused && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;

export function gmailThreads(fetchFn: typeof fetch = fetch) {
  async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetchFn(`${API}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new GmailRefused(res.status);
    return (await res.json()) as T;
  }
  const thread = async (token: string, id: string) => (await call<{ messages?: Message[] }>(token, `threads/${encodeURIComponent(id)}?format=full`)).messages ?? [];

  return {
    async read(token: string, threadId: string): Promise<ThreadMessage[]> {
      return (await thread(token, threadId)).map((m) => ({
        id: m.id,
        fromOwner: m.labelIds?.includes('SENT') ?? false,
        // Our own follow-ups are marked automatic; they are already in `handled`.
        automated: m.labelIds?.includes('DRAFT') || isAutomated(m.payload),
        text: m.payload ? plainText(m.payload) : '',
        from: addressOf(header(m, 'from')),
        attachment: m.payload ? hasAttachment(m.payload) : false,
        subject: oneLine(header(m, 'subject')),
      }));
    },

    /** The conversation a mail belongs to, with everything already in it. */
    async locate(token: string, messageId: string): Promise<{ threadId: string; subject: string; ids: string[] }> {
      const found = await call<Message>(token, `messages/${encodeURIComponent(messageId)}?format=full`);
      return { threadId: found.threadId, subject: oneLine(header(found, 'subject')), ids: (await thread(token, found.threadId)).map((m) => m.id) };
    },

    async send(token: string, mail: Outgoing): Promise<{ id: string; threadId: string }> {
      const earlier = mail.threadId ? await thread(token, mail.threadId) : [];
      const last = earlier.filter((m) => !m.labelIds?.includes('DRAFT')).at(-1);
      const raw = Buffer.from(mime(mail, last ? header(last, 'message-id') : '')).toString('base64url');
      return call(token, 'messages/send', { method: 'POST', body: JSON.stringify({ raw, ...(mail.threadId ? { threadId: mail.threadId } : {}) }) });
    },
  };
}

export type GmailThreads = ReturnType<typeof gmailThreads>;
