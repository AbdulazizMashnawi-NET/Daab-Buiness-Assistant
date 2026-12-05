// Read-only Gmail and Calendar lookups for Dauob. The account is the one aiGuard verified
// (res.locals.uid) and Google's token stays here. What the model reads is a few short fields with
// links, addresses and long numbers removed; `open` returns one mail as written, for the owner's own
// screen. Nothing is stored or logged, and nothing here changes anything.
import type { Express, Request, Response } from 'express';
import { isExcluded } from '../../services/dauobInbox';
import { GOOGLE_LIMITS, GOOGLE_PATHS, type GoogleService, type ShownMail } from '../../services/googleToolsProtocol';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const CALENDAR = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const DAY = 86_400_000;

export interface GoogleToolsOptions {
  /** registerGoogle's: null when the account has not connected that service. */
  accessToken: (uid: string, service: GoogleService) => Promise<string | null>;
  fetchFn?: typeof fetch;
  now?: () => number;
}

interface MailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: MailPart[];
}

interface Mail {
  id: string;
  snippet?: string;
  internalDate?: string;
  payload?: MailPart;
}

interface CalendarEvent {
  status?: string;
  summary?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { displayName?: string; self?: boolean; resource?: boolean }[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,5});/gi, (all, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? all;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** Text someone outside wrote, as it may reach the model. */
export function outsideText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return (
    value
      .slice(0, max * 3)
      // Invisible characters hide words from the person while the model reads them.
      .replace(/[​-‏‪-‮⁠-⁩﻿\u{E0000}-\u{E007F}]/gu, '')
      // «[app:» is how the app marks its own notes in the chat.
      .replace(/\[\s*app\s*:/gi, '(')
      .replace(/(?:https?:\/\/|www\.)\S+/gi, '…')
      .replace(/[^\s@<>()]{1,64}@[^\s@<>()]{1,255}\.[^\s@<>()]{1,63}/g, '…')
      // Phone, account and card numbers; a date followed by an hour is not one.
      .replace(/\+?[\d٠-٩](?:[ .()-]{0,2}[\d٠-٩]){8,}/g, (run) => (/^\d{4}-\d{2}-\d{2}(?!\d)/.test(run) ? run : '…'))
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n[\s]*/g, '\n')
      .trim()
      .slice(0, max)
  );
}

const header = (mail: Mail, name: string) => mail.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';

/** The sender's name, or only the domain when the mail carries no name. */
function sender(from: string): string {
  const name = from.replace(/<[^<>]*>/g, '').replace(/"/g, '').trim();
  const shown = name && !name.includes('@') ? name : (/@([\w.-]+)/.exec(from)?.[1] ?? '');
  return outsideText(shown, GOOGLE_LIMITS.name);
}

/** The addresses the owner told Dauob never to read, as the app sends them. */
const excludedFrom = (value: unknown): string[] =>
  Array.isArray(value) ? value.slice(0, GOOGLE_LIMITS.excluded).filter((v): v is string => typeof v === 'string' && v.length <= 200) : [];

/** A mail from or to one of them. */
const isHidden = (mail: Mail, excluded: string[]) =>
  ['from', 'to', 'cc'].some((name) => (header(mail, name).match(/[^\s<>(),;:"]{1,64}@[\w.-]{1,255}/g) ?? []).some((address) => isExcluded(excluded, 'gmail', address)));

const day = (mail: Mail) => {
  const at = Number(mail.internalDate);
  return Number.isFinite(at) && at > 0 ? new Date(at).toISOString() : '';
};

const decodeBody = (data: string) => Buffer.from(data, 'base64url').toString('utf8');

/** The first part of this type that is not an attachment. */
function findPart(part: MailPart | undefined, type: string, depth = 0): string | undefined {
  if (!part || part.filename || depth > 8) return undefined;
  if (part.mimeType === type && part.body?.data) return decodeBody(part.body.data);
  for (const child of part.parts ?? []) {
    const found = findPart(child, type, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Splitting, not a lazy match: a mail full of unclosed tags must not stall the server. */
const htmlToText = (html: string) =>
  decodeEntities(
    html
      .slice(0, 200_000)
      .split(/<\/(?:style|script)\s*>/i)
      .map((piece) => piece.split(/<(?:style|script)\b/i)[0])
      .join(' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d)\b[^<>]*>/gi, '\n')
      .replace(/<[^<>]*>/g, ' '),
  );

function mailText(mail: Mail): string {
  const plain = findPart(mail.payload, 'text/plain');
  if (plain !== undefined) return plain;
  const html = findPart(mail.payload, 'text/html');
  return html === undefined ? decodeEntities(mail.snippet ?? '') : htmlToText(html);
}

/** Characters that reorder text on screen, so that it reads as something it does not say. */
const REORDERING = /[\u202A-\u202E\u2066-\u2069]/g;

const oneLine = (text: string, max: number) => text.replace(REORDERING, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The mail for the owner's screen: his own message, whole and unedited. */
function shownMail(mail: Mail): ShownMail {
  const from = header(mail, 'from');
  const address = (/<([^<>\s]+@[^<>\s]+)>/.exec(from) ?? /([^\s<>"]+@[^\s<>"]+)/.exec(from))?.[1] ?? '';
  const name = from.replace(/<[^<>]*>/g, '').replace(/"/g, '').trim();
  const text = mailText(mail).replace(/\r\n?/g, '\n').replace(REORDERING, '').trim();
  return {
    from: { name: oneLine(name && name !== address ? name : '', GOOGLE_LIMITS.name), email: oneLine(address, 200) },
    date: day(mail),
    subject: oneLine(header(mail, 'subject'), 300),
    text: text.slice(0, GOOGLE_LIMITS.shown),
    cut: text.length > GOOGLE_LIMITS.shown,
  };
}

class GoogleRefused extends Error {
  constructor(readonly status: number) {
    super(`Google answered ${status}.`);
  }
}

export function registerGoogleTools(app: Express, options: GoogleToolsOptions) {
  const { accessToken, fetchFn = fetch, now = Date.now } = options;

  /** Answers one lookup for the verified account. */
  const route = (path: string, service: GoogleService, run: (body: Record<string, unknown>, read: <T>(url: URL) => Promise<T>, res: Response) => Promise<object | null>) => {
    app.post(path, async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      // Set by aiGuard from the ID token; anything the body says about the account is ignored.
      const uid: unknown = res.locals.uid;
      if (typeof uid !== 'string' || !uid) return void res.status(401).json({ error: 'Not signed in.' });
      try {
        const token = await accessToken(uid, service);
        if (!token) return void res.json({ connected: false });
        const read = async <T>(url: URL): Promise<T> => {
          const answer = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
          if (!answer.ok) throw new GoogleRefused(answer.status);
          return (await answer.json()) as T;
        };
        const result = await run((req.body ?? {}) as Record<string, unknown>, read, res);
        if (result) res.json({ connected: true, ...result });
      } catch (err) {
        if (err instanceof GoogleRefused && err.status === 404) return void res.status(404).json({ error: 'Not found.' });
        // The message only: never the request or what Google sent.
        console.warn('Google could not be read:', err instanceof Error ? err.message : String(err));
        res.status(502).json({ error: 'Google could not be read.' });
      }
    });
  };

  route(GOOGLE_PATHS.search, 'gmail', async (body, read) => {
    const words = typeof body.query === 'string' ? body.query.trim().slice(0, GOOGLE_LIMITS.query) : '';
    const days = typeof body.days === 'number' && Number.isFinite(body.days) ? Math.min(Math.max(Math.round(body.days), 1), GOOGLE_LIMITS.maxDays) : GOOGLE_LIMITS.days;
    const list = new URL(GMAIL);
    list.search = new URLSearchParams({ q: `${words} newer_than:${days}d`.trim(), maxResults: String(GOOGLE_LIMITS.mails) }).toString();
    const found = ((await read<{ messages?: { id: string }[] }>(list)).messages ?? []).slice(0, GOOGLE_LIMITS.mails);
    const excluded = excludedFrom(body.excluded);
    const mails = await Promise.all(
      found.map(async ({ id }) => {
        const url = new URL(`${GMAIL}/${encodeURIComponent(id)}`);
        url.search = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=To&metadataHeaders=Cc';
        const mail = await read<Mail>(url);
        if (isHidden(mail, excluded)) return null;
        return {
          id,
          date: day(mail),
          from: sender(header(mail, 'from')),
          subject: outsideText(header(mail, 'subject'), GOOGLE_LIMITS.subject),
          snippet: outsideText(decodeEntities(mail.snippet ?? ''), GOOGLE_LIMITS.snippet),
        };
      }),
    );
    return { days, messages: mails.filter((m) => m !== null) };
  });

  /** A route that answers about one mail named in the body, unless its contact is excluded. */
  const oneMail = (path: string, answer: (mail: Mail) => object) =>
    route(path, 'gmail', async (body, read, res) => {
      const id = typeof body.id === 'string' ? body.id : '';
      // It becomes part of Google's address: nothing that could change the path.
      if (!/^[\w-]{1,64}$/.test(id)) {
        res.status(400).json({ error: 'Invalid message id.' });
        return null;
      }
      const url = new URL(`${GMAIL}/${id}`);
      url.search = 'format=full';
      const mail = await read<Mail>(url);
      return isHidden(mail, excludedFrom(body.excluded)) ? { excluded: true } : answer(mail);
    });

  oneMail(GOOGLE_PATHS.read, (mail) => ({
    date: day(mail),
    from: sender(header(mail, 'from')),
    subject: outsideText(header(mail, 'subject'), GOOGLE_LIMITS.subject),
    text: outsideText(mailText(mail), GOOGLE_LIMITS.body),
  }));
  oneMail(GOOGLE_PATHS.open, (mail) => ({ mail: shownMail(mail) }));

  route(GOOGLE_PATHS.events, 'calendar', async (body, read) => {
    const time = (value: unknown) => (typeof value === 'string' ? Date.parse(value) : NaN);
    const from = Number.isNaN(time(body.from)) ? now() : time(body.from);
    const asked = time(body.to);
    // One extra hour: a range across a clock change is longer than its days.
    const to = Math.min(asked > from ? asked : from + GOOGLE_LIMITS.range * DAY, from + GOOGLE_LIMITS.maxRange * DAY + 3_600_000);
    const url = new URL(CALENDAR);
    url.search = new URLSearchParams({
      timeMin: new Date(from).toISOString(),
      timeMax: new Date(to).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: String(GOOGLE_LIMITS.events),
    }).toString();
    const answer = await read<{ items?: CalendarEvent[]; nextPageToken?: string }>(url);
    const events = (answer.items ?? [])
      .filter((e) => e.status !== 'cancelled')
      .slice(0, GOOGLE_LIMITS.events)
      .map((e) => ({
        title: outsideText(e.summary, GOOGLE_LIMITS.subject),
        start: e.start?.dateTime ?? e.start?.date ?? '',
        end: e.end?.dateTime ?? e.end?.date ?? '',
        allDay: !e.start?.dateTime,
        location: outsideText(e.location, GOOGLE_LIMITS.name),
        attendees: (e.attendees ?? [])
          .filter((a) => !a.self && !a.resource)
          .slice(0, GOOGLE_LIMITS.attendees)
          .map((a) => outsideText(a.displayName, GOOGLE_LIMITS.name))
          .filter(Boolean),
      }));
    return { events, more: Boolean(answer.nextPageToken) };
  });
}
