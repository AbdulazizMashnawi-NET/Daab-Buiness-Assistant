// The browser's side of an appointment: the check, the approved write and the client's answer. None of
// it passes the model.
import { apiFetch } from './apiFetch';
import { GOOGLE_PATHS, type BookRequest, type ReplyState, type SlotsFound } from './googleToolsProtocol';

export type MeetingError = 'calendar' | 'gmail' | 'excluded' | 'noReply' | 'past' | 'gone' | 'signIn' | 'failed';

type Answer = Record<string, unknown> & { connected?: boolean; service?: string };

async function post(path: string, body: object, fetchFn?: typeof fetch): Promise<{ found: Answer } | { error: MeetingError }> {
  try {
    const res = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, fetchFn);
    if (res.status === 401) return { error: 'signIn' };
    if (!res.ok) return { error: 'failed' };
    const found = (await res.json()) as Answer;
    if (found.connected === false) return { error: found.service === 'gmail' ? 'gmail' : 'calendar' };
    for (const flag of ['excluded', 'noReply', 'past', 'gone'] as const) if (found[flag] === true) return { error: flag };
    return found.connected === true ? { found } : { error: 'failed' };
  } catch {
    return { error: 'failed' };
  }
}

export async function checkSlots(body: { date: string; time: string; minutes: number; eventId?: string }, fetchFn?: typeof fetch): Promise<SlotsFound | { error: MeetingError }> {
  const answer = await post(GOOGLE_PATHS.slots, body, fetchFn);
  return 'error' in answer ? answer : (answer.found as unknown as SlotsFound);
}

export type Booked = { eventId: string; reply: ReplyState; sentId?: string } | { busy: SlotsFound } | { error: MeetingError };

/** The owner approved the card as it stands. */
export async function bookMeeting(request: BookRequest, fetchFn?: typeof fetch): Promise<Booked> {
  const answer = await post(GOOGLE_PATHS.book, request, fetchFn);
  if ('error' in answer) return answer;
  const { busy, eventId, reply, sentId } = answer.found;
  if (busy) return { busy: busy as SlotsFound };
  if (typeof eventId !== 'string') return { error: 'failed' };
  return { eventId, reply: reply as ReplyState, ...(typeof sentId === 'string' ? { sentId } : {}) };
}

export async function meetingAnswer(body: { mailId: string; sentId: string; excluded?: string[] }, fetchFn?: typeof fetch): Promise<{ answer: string | null } | { error: MeetingError }> {
  const found = await post(GOOGLE_PATHS.answer, body, fetchFn);
  return 'error' in found ? found : { answer: typeof found.found.answer === 'string' ? found.found.answer : null };
}
