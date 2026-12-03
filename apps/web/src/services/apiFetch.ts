// Requests to Daab's own server carry the account's Firebase ID token, and a POST that spends the AI
// key also carries the bot check. firebase.ts sets both sources, so the services stay testable
// without Firebase or a browser.
import { humanCheck, type HumanCheck, type SolveChallenge } from './humanCheck';
import { AI_PATHS, TURNSTILE_REFUSED } from './turnstileProtocol';

type TokenSource = () => Promise<string | undefined>;

let tokenSource: TokenSource = async () => undefined;
let check: HumanCheck | null = null;

export function setTokenSource(source: TokenSource) {
  tokenSource = source;
}

export function setChallengeSolver(solve: SolveChallenge | null) {
  check = solve ? humanCheck(solve) : null;
}

const english = () => typeof document !== 'undefined' && document.documentElement.lang === 'en';

const spendsAi = (url: string) => AI_PATHS.some((path) => url === path || url.startsWith(`${path}/`));

export async function apiFetch(url: string, init: RequestInit = {}, fetchFn: typeof fetch = fetch): Promise<Response> {
  // Only a path on this server: the token must never reach another host.
  const ours = url.startsWith('/') && !url.startsWith('//');
  const token = ours ? await tokenSource().catch(() => undefined) : undefined;
  if (!token) return fetchFn(url, init);
  const headers = { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` };
  if (!check || init.method?.toUpperCase() !== 'POST' || !spendsAi(url)) return fetchFn(url, { ...init, headers });

  const res = await check((proof) => fetchFn(url, { ...init, headers: { ...headers, ...proof } }));
  if (res.status !== 403) return res;
  const body = (await res.clone().json().catch(() => null)) as { code?: string } | null;
  if (body?.code !== TURNSTILE_REFUSED) return res;
  // The services show the server's `error`: say it in the user's language.
  const error = english() ? 'We could not verify you are not a robot. Try again.' : 'تعذّر التحقق من أنك لست برنامجًا آليًا. حاول مرة أخرى.';
  return new Response(JSON.stringify({ error, code: TURNSTILE_REFUSED }), { status: 403, headers: { 'Content-Type': 'application/json' } });
}

/** What to tell the user when the server turns an AI request away, or null for any other status. */
export function refusalMessage(status: number): string | null {
  const en = english();
  if (status === 401) return en ? 'Sign in to use AI.' : 'سجّل دخولك لتستخدم الذكاء الاصطناعي.';
  if (status === 429) return en ? 'You reached the AI request limit. Try again later.' : 'بلغت حد طلبات الذكاء الاصطناعي. حاول لاحقًا.';
  return null;
}
