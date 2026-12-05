// The only things Dauob writes to Google: an appointment in the owner's calendar and, with it, one
// reply to the mail it came from. Both happen only when the owner presses approve on a card that shows
// them. The reply's address is read here from that mail; nothing the browser or a model says changes
// it. No invitation is sent, and nothing is ever deleted.
import { createHash } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { withIdentity } from '../../services/dauobExternal';
import { GOOGLE_PATHS, type BookRequest, type Clash, type GoogleService, type ReplyState, type SlotsFound } from '../../services/googleToolsProtocol';
import { freeSlots, instant, isDate, isTime, MEETING_LIMITS, overlapping, rfc3339, RIYADH, type Busy, type Slot } from '../../services/meetingModel';
import { gmailThreads, isFinal } from '../followups/gmailThread';
import { isAutomated } from '../webhooks/gmail';
import { addressIn, excludedFrom, header, isHidden, oneLine, type Mail } from './googleMail';
import type { GoogleToolsOptions } from './googleTools';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const CALENDAR = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const DAY = 86_400_000;
/** Ids Daab gives its own appointments: the letters and digits Google allows. */
const OWN_EVENT = /^daab[0-9a-f]{64}$/;
const ID = /^[\w-]{1,64}$/;

interface Event {
  id?: string;
  status?: string;
  transparency?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

class Refused extends Error {
  constructor(readonly status: number) {
    super(`Google answered ${status}.`);
  }
}

const hash = (...parts: string[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function slotOf(body: Record<string, unknown>): { slot: Slot; start: number; end: number; minutes: number } | null {
  const { date, time, minutes } = body;
  if (!isDate(date) || !isTime(time) || !(MEETING_LIMITS.minutes as readonly unknown[]).includes(minutes)) return null;
  const slot = { date, time };
  const start = instant(slot);
  return { slot, start, end: start + (minutes as number) * 60_000, minutes: minutes as number };
}

export function parseBook(raw: unknown): BookRequest | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? oneLine(v, max) : '');
  const optionalId = (v: unknown, shape: RegExp) => (v === undefined ? undefined : typeof v === 'string' && shape.test(v) ? v : null);
  const mailId = optionalId(b.mailId, ID);
  const eventId = optionalId(b.eventId, OWN_EVENT);
  const when = slotOf(b);
  const title = text(b.title, MEETING_LIMITS.title);
  const reply = typeof b.reply === 'string' ? b.reply.replace(/\r\n?/g, '\n').trim() : '';
  const ownerName = text(b.ownerName, 80);
  if (typeof b.cardId !== 'string' || !ID.test(b.cardId) || mailId === null || eventId === null || !when || !title) return null;
  if (reply.length > MEETING_LIMITS.reply || (reply && (!mailId || !ownerName))) return null;
  return {
    cardId: b.cardId, mailId, eventId, title, date: when.slot.date, time: when.slot.time, minutes: when.minutes,
    tentative: b.tentative === true, anyway: b.anyway === true, reply: reply || undefined, ownerName,
    lang: b.lang === 'en' ? 'en' : 'ar', excluded: excludedFrom(b.excluded),
  };
}

export function registerGoogleMeetings(app: Express, options: GoogleToolsOptions) {
  const { accessToken, fetchFn = fetch, now = Date.now } = options;
  /** Replies on their way, so two approvals at once send one. */
  const sending = new Set<string>();

  async function call<T>(token: string, url: string | URL, method = 'GET', body?: object): Promise<T> {
    const res = await fetchFn(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Refused(res.status);
    return (await res.json()) as T;
  }

  /** What is taken around a time, without `own`, the appointment being made or moved. */
  async function around(token: string, slot: Slot, start: number, end: number, minutes: number, own?: string): Promise<SlotsFound> {
    const first = instant({ date: slot.date, time: '00:00' });
    const events: Event[] = [];
    let page: string | undefined;
    // Past this many pages the answer would be a guess: better to fail.
    for (let i = 0; i === 0 || page; i += 1) {
      if (i > 5) throw new Error('Too many calendar entries to check.');
      const url = new URL(CALENDAR);
      url.search = new URLSearchParams({
        timeMin: new Date(first).toISOString(),
        timeMax: new Date(first + (MEETING_LIMITS.searchDays + 1) * DAY).toISOString(),
        singleEvents: 'true',
        maxResults: '250',
        ...(page ? { pageToken: page } : {}),
      }).toString();
      const answer = await call<{ items?: Event[]; nextPageToken?: string }>(token, url);
      events.push(...(answer.items ?? []));
      page = answer.nextPageToken;
    }
    const taken = events.filter(
      (e) => e.status !== 'cancelled' && e.id !== own && e.transparency !== 'transparent' && !e.attendees?.some((a) => a.self && a.responseStatus === 'declined'),
    );
    const title = (e: Event) => oneLine(e.summary ?? '', MEETING_LIMITS.title);
    const busy: Busy[] = taken.flatMap((e) => (e.start?.dateTime && e.end?.dateTime ? [{ title: title(e), start: Date.parse(e.start.dateTime), end: Date.parse(e.end.dateTime) }] : []));
    return {
      clashes: overlapping(busy, start, end).slice(0, 5).map((b): Clash => ({ title: b.title, start: rfc3339(b.start), end: rfc3339(b.end) })),
      allDay: taken.filter((e) => e.start?.date && e.end?.date && e.start.date <= slot.date && e.end.date > slot.date).slice(0, 5).map(title),
      free: freeSlots(busy, slot, minutes, now()),
    };
  }

  const route = (path: string, run: (uid: string, body: Record<string, unknown>, res: Response) => Promise<object | null>) => {
    app.post(path, async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      // Set by aiGuard from the ID token; anything the body says about the account is ignored.
      const uid: unknown = res.locals.uid;
      if (typeof uid !== 'string' || !uid) return void res.status(401).json({ error: 'Not signed in.' });
      try {
        const result = await run(uid, (req.body ?? {}) as Record<string, unknown>, res);
        if (result) res.json(result);
      } catch (err) {
        if (err instanceof Refused && err.status === 404) return void res.status(404).json({ error: 'Not found.' });
        // The message only: never the request or what Google sent.
        console.warn('An appointment request failed:', err instanceof Error ? err.message : String(err));
        res.status(502).json({ error: 'It could not be done.' });
      }
    });
  };
  const notConnected = (service: GoogleService) => ({ connected: false, service });
  const invalid = (res: Response) => {
    res.status(400).json({ error: 'Invalid appointment.' });
    return null;
  };

  route(GOOGLE_PATHS.slots, async (uid, body, res) => {
    const when = slotOf(body);
    if (!when) return invalid(res);
    const token = await accessToken(uid, 'calendar');
    if (!token) return notConnected('calendar');
    const own = typeof body.eventId === 'string' && OWN_EVENT.test(body.eventId) ? body.eventId : undefined;
    return { connected: true, ...(await around(token, when.slot, when.start, when.end, when.minutes, own)) };
  });

  route(GOOGLE_PATHS.book, async (uid, raw, res) => {
    const ask = parseBook(raw);
    if (!ask) return invalid(res);
    const when = slotOf(raw)!;
    if (when.start <= now()) return { connected: true, past: true };
    const calendar = await accessToken(uid, 'calendar');
    if (!calendar) return notConnected('calendar');

    // The mail is read again here: the address and the conversation come from it alone.
    let mail: Mail | undefined;
    let gmail: string | null = null;
    if (ask.mailId) {
      gmail = await accessToken(uid, 'gmail');
      if (!gmail) return notConnected('gmail');
      mail = await call<Mail>(gmail, `${GMAIL}/messages/${ask.mailId}?format=full`);
      if (isHidden(mail, ask.excluded ?? [])) return { connected: true, excluded: true };
    }
    const to = mail ? addressIn(header(mail, 'from')) : '';
    // A machine, a list or the owner's own mail is never answered; said before anything is booked.
    if (ask.reply && (!to || !mail?.threadId || mail.labelIds?.includes('SENT') || isAutomated(mail.payload))) return { connected: true, noReply: true };

    const id = ask.eventId ?? `daab${hash(uid, ask.mailId ?? ask.cardId, String(when.start))}`;
    const eventUrl = `${CALENDAR}/${id}?sendUpdates=none`;
    let earlier: Event | undefined;
    if (ask.eventId) {
      earlier = await call<Event>(calendar, `${CALENDAR}/${id}`);
      const mark = earlier.extendedProperties?.private;
      // Only what Daab made, in the same conversation; one the owner removed stays removed.
      if (mark?.daab !== '1' || (mail?.threadId && mark.thread && mark.thread !== mail.threadId)) return invalid(res);
      if (earlier.status === 'cancelled') return { connected: true, gone: true };
    }
    if (!ask.anyway) {
      const found = await around(calendar, when.slot, when.start, when.end, when.minutes, id);
      if (found.clashes.length) return { connected: true, busy: found };
    }

    const event = {
      summary: ask.title,
      status: ask.tentative ? 'tentative' : 'confirmed',
      start: { dateTime: rfc3339(when.start), timeZone: RIYADH },
      end: { dateTime: rfc3339(when.end), timeZone: RIYADH },
    };
    if (ask.eventId) earlier = await call<Event>(calendar, eventUrl, 'PATCH', event);
    else {
      try {
        earlier = await call<Event>(calendar, `${CALENDAR}?sendUpdates=none`, 'POST', { id, ...event, extendedProperties: { private: { daab: '1', ...(mail?.threadId ? { thread: mail.threadId } : {}) } } });
      } catch (err) {
        // Approved before: the same appointment, brought up to date.
        if (!(err instanceof Refused) || err.status !== 409) throw err;
        earlier = await call<Event>(calendar, eventUrl, 'PATCH', event);
      }
    }

    const done = (reply: ReplyState, sentId?: string) => ({ connected: true, eventId: id, reply, ...(sentId ? { sentId } : {}) });
    if (!ask.reply) return done('none');
    const body = withIdentity(ask.reply, ask.ownerName!, ask.lang!);
    // Kept on the appointment itself, claimed before sending: the same words never go twice, even
    // after a restart. A claim without a sent id means nobody knows whether it went.
    const key = hash(to, body).slice(0, 32);
    const marks = earlier.extendedProperties?.private ?? {};
    if (marks.replyKey === key) return marks.sentId ? done('sent', marks.sentId) : done('unknown');
    if (sending.has(id)) return done('unknown');
    sending.add(id);
    // The whole set each time, so a mark never costs the ones already there.
    let kept = marks;
    const mark = (values: Record<string, string>) => call(calendar, eventUrl, 'PATCH', { extendedProperties: { private: (kept = { ...kept, ...values }) } });
    try {
      await mark({ replyKey: key, sentId: '' });
      let sent: { id: string };
      try {
        sent = await gmailThreads(fetchFn).send(gmail!, { to, subject: oneLine(header(mail!, 'subject'), 300), body, threadId: mail!.threadId });
      } catch (err) {
        if (!isFinal(err)) return done('unknown');
        await mark({ replyKey: '' }).catch(() => undefined);
        return done('failed');
      }
      await mark({ sentId: sent.id }).catch(() => console.warn('A sent reply could not be noted on its appointment.'));
      return done('sent', sent.id);
    } catch (err) {
      // The appointment is in: only the reply did not start.
      console.warn('A reply could not be prepared:', err instanceof Error ? err.message : String(err));
      return done('failed');
    } finally {
      sending.delete(id);
    }
  });

  route(GOOGLE_PATHS.answer, async (uid, body, res) => {
    const { mailId, sentId } = body;
    if (typeof mailId !== 'string' || !ID.test(mailId) || typeof sentId !== 'string' || !ID.test(sentId)) return invalid(res);
    const token = await accessToken(uid, 'gmail');
    if (!token) return notConnected('gmail');
    const { threadId } = await call<Mail>(token, `${GMAIL}/messages/${mailId}?format=minimal`);
    const thread = (await call<{ messages?: Mail[] }>(token, `${GMAIL}/threads/${encodeURIComponent(threadId ?? '')}?format=full`)).messages ?? [];
    const at = thread.findIndex((m) => m.id === sentId);
    const excluded = excludedFrom(body.excluded);
    const answer = at < 0 ? undefined : thread.slice(at + 1).filter((m) => !m.labelIds?.some((l) => l === 'SENT' || l === 'DRAFT') && !isAutomated(m.payload) && !isHidden(m, excluded)).at(-1);
    // Only its id: the app opens it on his screen like any mail.
    return { connected: true, answer: answer?.id ?? null };
  });
}
