// Gmail by polling with an OAuth refresh token. Only unread mail from the clients in the owner's
// records is asked for, and nothing in the mailbox is changed.
import { parseAddress } from '../mailAddress';
import type { InboundMessage } from './inbound';
import { MAX_ATTACHMENT_BYTES, readableType } from './whatsapp';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

interface Part {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: Part[];
}

const header = (payload: Part | undefined, name: string) => payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
const flatten = (part: Part): Part[] => [part, ...(part.parts ?? []).flatMap(flatten)];
const decode = (data: string) => Buffer.from(data, 'base64url').toString('utf8');

export const addressOf = (from: string) => parseAddress(from).toLowerCase();

/** Mail written by a machine is never answered: two auto-responders would loop. */
export function isAutomated(payload: Part | undefined): boolean {
  const submitted = header(payload, 'Auto-Submitted').toLowerCase();
  return (
    (submitted !== '' && submitted !== 'no') ||
    /bulk|list|junk|auto_reply/i.test(header(payload, 'Precedence')) ||
    header(payload, 'List-Id') !== '' ||
    header(payload, 'List-Unsubscribe') !== '' ||
    /(no|do-?not)[-_.]?reply|mailer-daemon|postmaster/i.test(header(payload, 'From'))
  );
}

/** A stranger chooses the mail's size, and everything after this reads it on the server's one thread. */
const MAX_TEXT = 100_000;

/** «في … كتب …:», the line above a quoted mail. No pattern: one with two open ends stalls on a long line. */
const quotedInArabic = (line: string) => line.startsWith('في ') && line.endsWith(':') && line.indexOf('كتب', 4) >= 0;

/** The words the sender typed: the plain part, without the quoted history below them. */
export function plainText(payload: Part): string {
  const parts = flatten(payload);
  const plain = parts.find((p) => p.mimeType === 'text/plain' && p.body?.data);
  const html = parts.find((p) => p.mimeType === 'text/html' && p.body?.data);
  const body = (part: Part) => decode(part.body!.data!).slice(0, MAX_TEXT);
  // A tag holds no «<»: allowing one inside makes a run of them take minutes.
  const text = plain ? body(plain) : html ? body(html).replace(/<blockquote[\s\S]*/i, '').replace(/<[^<>]*>/g, ' ') : '';
  const lines = text.split(/\r?\n/);
  const quote = lines.findIndex((l) => /^>|^On .+ wrote:$|^-{3,}\s*Original/i.test(l.trim()) || quotedInArabic(l.trim()));
  return (quote < 0 ? lines : lines.slice(0, quote)).join('\n').trim();
}

const encodedWord = (value: string) => `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

export function replyMime(to: string, subject: string, messageId: string, text: string): string {
  const re = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  return [
    `To: ${oneLine(to)}`,
    `Subject: ${encodedWord(oneLine(re))}`,
    ...(messageId ? [`In-Reply-To: ${oneLine(messageId)}`, `References: ${oneLine(messageId)}`] : []),
    'Auto-Submitted: auto-replied',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64'),
  ].join('\r\n');
}

export function gmailClient(config: GmailConfig, fetchFn: typeof fetch = fetch) {
  let token: { value: string; until: number } | null = null;

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!token || token.until < Date.now()) {
      const res = await fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: config.refreshToken, grant_type: 'refresh_token' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Gmail sign-in failed (${res.status}).`);
      const body = (await res.json()) as { access_token: string; expires_in: number };
      token = { value: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    }
    const res = await fetchFn(`${API}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token.value}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Gmail request failed (${res.status}).`);
    return (await res.json()) as T;
  }

  type Message = { id: string; threadId: string; payload: Part };
  const get = (id: string) => call<Message>(`messages/${encodeURIComponent(id)}?format=full`);

  return {
    /** Unread mail of the last day from these addresses, skipping what was already handled. */
    async unread(addresses: string[], handled: (id: string) => boolean, followed?: (threadId: string) => Promise<boolean>): Promise<InboundMessage[]> {
      const safe = addresses.map((a) => a.trim().toLowerCase()).filter((a) => /^[^\s"(){}]+@[^\s"(){}]+\.[^\s"(){}]+$/.test(a));
      const out: InboundMessage[] = [];
      for (let i = 0; i < safe.length; i += 40) {
        const q = `is:unread in:inbox newer_than:1d from:{${safe.slice(i, i + 40).join(' ')}}`;
        const list = await call<{ messages?: { id: string }[] }>(`messages?maxResults=20&q=${encodeURIComponent(q)}`);
        // The list is newest first; answer in the order written.
        for (const { id } of (list.messages ?? []).reverse()) {
          if (handled(id)) continue;
          const message = await get(id);
          const from = addressOf(header(message.payload, 'From'));
          if (!from || isAutomated(message.payload)) continue;
          // «Reply and follow up» answers that conversation: one receipt, not two.
          if (await followed?.(message.threadId)) continue;
          const file = flatten(message.payload).find((p) => p.body?.attachmentId && readableType(p.mimeType ?? '') && (p.body.size ?? 0) <= MAX_ATTACHMENT_BYTES);
          const data = file
            ? (await call<{ data?: string }>(`messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(file.body!.attachmentId!)}`)).data
            : undefined;
          out.push({
            channel: 'gmail',
            id,
            from,
            text: plainText(message.payload),
            hasAttachment: Boolean(file),
            attachment: data ? { mimeType: file!.mimeType!, data: Buffer.from(data, 'base64url').toString('base64') } : undefined,
          });
        }
      }
      return out;
    },

    async reply(to: string, text: string, replyTo: string): Promise<void> {
      const original = replyTo ? await get(replyTo) : null;
      const raw = replyMime(to, header(original?.payload, 'Subject') || 'دأب', header(original?.payload, 'Message-ID'), text);
      await call('messages/send', { method: 'POST', body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url'), ...(original ? { threadId: original.threadId } : {}) }) });
    },
  };
}
