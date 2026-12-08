// The browser's side of «Dauob answers client mail».
import { apiFetch } from './apiFetch';
import { MAIL_AUTO_PATH, type MailAutoRefusal, type MailAutoSettings, type MailAutoState, type MailThreadSummary } from './mailAutoReplyProtocol';

const REFUSALS: MailAutoRefusal[] = ['notConnected', 'unavailable', 'missing', 'limit', 'invalid', 'refused', 'busy'];
const refusal = (v: unknown): MailAutoRefusal | 'unknown' => REFUSALS.find((r) => r === v) ?? 'unknown';
const json = { 'Content-Type': 'application/json' };
const one = (threadId: string, action: 'summary' | 'close' | 'draft' | 'answer') => `${MAIL_AUTO_PATH}/threads/${encodeURIComponent(threadId)}/${action}`;

/** Null when the server could not say. */
export async function getMailAuto(fetchFn?: typeof fetch): Promise<MailAutoState | null> {
  try {
    const res = await apiFetch(MAIL_AUTO_PATH, {}, fetchFn);
    const body = res.ok ? ((await res.json()) as Partial<MailAutoState>) : null;
    return body && typeof body.on === 'boolean' && Array.isArray(body.threads) ? { available: body.available === true, on: body.on, threads: body.threads } : null;
  } catch {
    return null;
  }
}

export async function putMailAuto(settings: MailAutoSettings, fetchFn?: typeof fetch): Promise<{ on: boolean } | { error: MailAutoRefusal | 'unknown' }> {
  try {
    const res = await apiFetch(MAIL_AUTO_PATH, { method: 'PUT', headers: json, body: JSON.stringify(settings) }, fetchFn);
    const body = (await res.json()) as { on?: boolean; error?: string };
    return res.ok && typeof body.on === 'boolean' ? { on: body.on } : { error: refusal(body.error) };
  } catch {
    return { error: 'unknown' };
  }
}

export async function summarizeMailThread(threadId: string, lang: 'ar' | 'en', fetchFn?: typeof fetch): Promise<MailThreadSummary | null> {
  try {
    const res = await apiFetch(one(threadId, 'summary'), { method: 'POST', headers: json, body: JSON.stringify({ lang }) }, fetchFn);
    const body = res.ok ? ((await res.json()) as { summary?: MailThreadSummary }) : null;
    return body?.summary && typeof body.summary.said === 'string' ? body.summary : null;
  } catch {
    return null;
  }
}

export async function closeMailThread(threadId: string, fetchFn?: typeof fetch): Promise<boolean> {
  try {
    return (await apiFetch(one(threadId, 'close'), { method: 'POST', headers: json, body: '{}' }, fetchFn)).ok;
  } catch {
    return false;
  }
}

/** Dauob words what the owner means to say. Nothing is sent. */
export async function draftMailAnswer(threadId: string, intent: string, fetchFn?: typeof fetch): Promise<{ draft: string } | { error: MailAutoRefusal | 'unknown' }> {
  try {
    const res = await apiFetch(one(threadId, 'draft'), { method: 'POST', headers: json, body: JSON.stringify({ intent }) }, fetchFn);
    const body = (await res.json()) as { draft?: string; error?: string };
    return res.ok && typeof body.draft === 'string' ? { draft: body.draft } : { error: refusal(body.error) };
  } catch {
    return { error: 'unknown' };
  }
}

/** The owner approved the worded answer: it leaves from his Gmail and Dauob carries on. */
export async function sendMailAnswer(threadId: string, text: string, fetchFn?: typeof fetch): Promise<true | { error: MailAutoRefusal | 'unknown' }> {
  try {
    const res = await apiFetch(one(threadId, 'answer'), { method: 'POST', headers: json, body: JSON.stringify({ body: text }) }, fetchFn);
    if (res.ok) return true;
    return { error: refusal(((await res.json()) as { error?: string }).error) };
  } catch {
    return { error: 'unknown' };
  }
}

/** Deleting the account. True once nothing is kept. */
export async function forgetMailAuto(fetchFn?: typeof fetch): Promise<boolean> {
  try {
    const res = await apiFetch(MAIL_AUTO_PATH, { method: 'DELETE' }, fetchFn);
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
