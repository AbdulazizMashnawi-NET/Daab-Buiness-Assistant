// The browser's side of «Send and follow up».
import { apiFetch } from './apiFetch';
import { FOLLOW_UP_PATH, type FollowUpRefusal, type FollowUpView, type NewFollowUp } from './followUpProtocol';

/** `unknown`: no answer came back, so the mail may or may not have left. */
export type FollowUpError = FollowUpRefusal | 'unknown';
export type FollowUpResult = { followUp: FollowUpView } | { error: FollowUpError };

const REFUSALS: FollowUpRefusal[] = ['notConnected', 'limit', 'missing', 'busy', 'refused', 'already', 'unavailable', 'invalid'];

async function post(path: string, body: unknown, fetchFn?: typeof fetch): Promise<FollowUpResult> {
  try {
    const res = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, fetchFn);
    const answer = (await res.json()) as { followUp?: FollowUpView; error?: string };
    if (res.ok && answer.followUp) return { followUp: answer.followUp };
    return { error: REFUSALS.find((r) => r === answer.error) ?? 'unknown' };
  } catch {
    return { error: 'unknown' };
  }
}

const one = (id: string, action: 'reply' | 'stop' | 'auto') => `${FOLLOW_UP_PATH}/${encodeURIComponent(id)}/${action}`;

export const startFollowUp = (input: NewFollowUp, fetchFn?: typeof fetch) => post(FOLLOW_UP_PATH, input, fetchFn);
export const replyFollowUp = (id: string, body: string, fetchFn?: typeof fetch) => post(one(id, 'reply'), { body }, fetchFn);
export const stopFollowUp = (id: string, fetchFn?: typeof fetch) => post(one(id, 'stop'), {}, fetchFn);
/** Dauob answering by itself in one conversation, on or off. */
export const setFollowUpAuto = (id: string, auto: boolean, fetchFn?: typeof fetch) => post(one(id, 'auto'), { auto }, fetchFn);

/** Null when the server could not say. */
export async function listFollowUps(fetchFn?: typeof fetch): Promise<FollowUpView[] | null> {
  try {
    const res = await apiFetch(FOLLOW_UP_PATH, {}, fetchFn);
    const found = res.ok ? ((await res.json()) as { followUps?: FollowUpView[] }).followUps : undefined;
    return Array.isArray(found) ? found : null;
  } catch {
    return null;
  }
}

/** Deleting the account. True once nothing is kept. */
export async function forgetFollowUps(fetchFn?: typeof fetch): Promise<boolean> {
  try {
    const res = await apiFetch(FOLLOW_UP_PATH, { method: 'DELETE' }, fetchFn);
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
