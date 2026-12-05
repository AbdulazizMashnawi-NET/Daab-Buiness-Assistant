// The account's Google connection as the browser sees it. apiFetch adds the Firebase ID token; the
// tokens Google gives stay on the server.
import { apiFetch } from './apiFetch';

export interface GoogleStatus {
  /** False when the server has no Google keys. */
  available: boolean;
  connected: boolean;
  email: string | null;
}

export type GoogleReturn = 'connected' | 'cancelled' | 'scopes' | 'error';

/** What Google's redirect back says, from `?integration=google_…`. */
export function readGoogleReturn(search: string): GoogleReturn | null {
  const value = new URLSearchParams(search).get('integration');
  return (['connected', 'cancelled', 'scopes', 'error'] as const).find((r) => value === `google_${r}`) ?? null;
}

/** The same address without that answer, so a reload or a shared link does not repeat it. */
export function withoutGoogleReturn({ pathname, search, hash }: { pathname: string; search: string; hash: string }): string {
  const params = new URLSearchParams(search);
  params.delete('integration');
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ''}${hash}`;
}

/** Null when the server could not say. */
export async function googleStatus(fetchFn?: typeof fetch): Promise<GoogleStatus | null> {
  try {
    const res = await apiFetch('/api/integrations/status', {}, fetchFn);
    const google = res.ok ? ((await res.json()) as { google?: GoogleStatus }).google : undefined;
    return google ?? null;
  } catch {
    return null;
  }
}

/** Google's consent page for this account, or null. */
export async function googleConnectUrl(fetchFn?: typeof fetch): Promise<string | null> {
  try {
    const res = await apiFetch('/api/auth/google/url', {}, fetchFn);
    return res.ok ? (((await res.json()) as { url?: string }).url ?? null) : null;
  } catch {
    return null;
  }
}

/** True once nothing is kept: removed now, or this server has nowhere to keep it. */
export async function disconnectGoogle(fetchFn?: typeof fetch): Promise<boolean> {
  try {
    const res = await apiFetch('/api/integrations/google', { method: 'DELETE' }, fetchFn);
    return res.ok || res.status === 503 || res.status === 404;
  } catch {
    return false;
  }
}
