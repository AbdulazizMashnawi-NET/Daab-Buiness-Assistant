// What the morning summary reads from a connected Google account when Home opens (and again on refresh).
// What comes back is shown on his screen only: it is not sent to Gemini and not kept on the server.
import { addDays } from '../screens/dauob/dauobModel';
import { isoDay } from '../screens/home/homeModel';
import type { CalendarRow } from '../screens/home/morningModel';
import { apiFetch } from './apiFetch';
import { GOOGLE_LIMITS, GOOGLE_PATHS } from './googleToolsProtocol';

type Refused = { error: 'notConnected' | 'failed' };

async function ask<T>(path: string, body: object, fetchFn?: typeof fetch): Promise<(T & { connected: true }) | Refused> {
  try {
    const res = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, fetchFn);
    if (!res.ok) return { error: 'failed' };
    const found = (await res.json()) as T & { connected?: boolean };
    return found.connected === true ? { ...found, connected: true } : { error: 'notConnected' };
  } catch {
    return { error: 'failed' };
  }
}

export type TodayCalendar = { events: CalendarRow[]; more: boolean } | Refused;

export async function todayCalendar(now: Date, fetchFn?: typeof fetch): Promise<TodayCalendar> {
  const today = isoDay(now);
  const midnight = (day: string) => new Date(`${day}T00:00:00`).toISOString();
  const found = await ask<{ events?: CalendarRow[]; more?: boolean }>(GOOGLE_PATHS.events, { from: midnight(today), to: midnight(addDays(today, 1)) }, fetchFn);
  return 'error' in found ? found : { events: found.events ?? [], more: found.more === true };
}

export interface UnreadMail {
  id: string;
  from: string;
  subject: string;
}

/** `full`: the search returned as many as it can, so there may be more. */
export type NewMail = { mails: UnreadMail[]; full: boolean } | Refused;

/** Unread mail of the past day in the Primary inbox (no promotions, social or updates), without the
 * contacts the owner excluded. */
export async function newMail(excluded: string[] | undefined, fetchFn?: typeof fetch): Promise<NewMail> {
  const found = await ask<{ messages?: UnreadMail[] }>(GOOGLE_PATHS.search, { query: 'is:unread category:primary', days: 1, excluded }, fetchFn);
  if ('error' in found) return found;
  const mails = (found.messages ?? []).map(({ id, from, subject }) => ({ id, from, subject }));
  return { mails, full: mails.length >= GOOGLE_LIMITS.mails };
}
