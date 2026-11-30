// Requests to Daab's own server carry the account's Firebase ID token. firebase.ts sets the source,
// so the services stay testable without Firebase.
type TokenSource = () => Promise<string | undefined>;

let tokenSource: TokenSource = async () => undefined;

export function setTokenSource(source: TokenSource) {
  tokenSource = source;
}

export async function apiFetch(url: string, init: RequestInit = {}, fetchFn: typeof fetch = fetch): Promise<Response> {
  // Only a path on this server: the token must never reach another host.
  const ours = url.startsWith('/') && !url.startsWith('//');
  const token = ours ? await tokenSource().catch(() => undefined) : undefined;
  return fetchFn(url, token ? { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } } : init);
}

/** What to tell the user when the server turns an AI request away, or null for any other status. */
export function refusalMessage(status: number): string | null {
  const en = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  if (status === 401) return en ? 'Sign in to use AI.' : 'سجّل دخولك لتستخدم الذكاء الاصطناعي.';
  if (status === 429) return en ? 'You reached the AI request limit. Try again later.' : 'بلغت حد طلبات الذكاء الاصطناعي. حاول لاحقًا.';
  return null;
}
