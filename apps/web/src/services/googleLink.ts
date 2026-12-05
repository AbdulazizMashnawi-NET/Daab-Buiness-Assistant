// The account's Gmail and Calendar connections as the browser sees them. apiFetch adds the Firebase ID token; the
// tokens Google gives stay on the server.
import { apiFetch } from './apiFetch';
import { isGoogleService, type GoogleService } from './googleToolsProtocol';

export interface ServiceLink {
  connected: boolean;
  email: string | null;
  /** Disconnecting it also ends the other one: both came from one earlier connection. */
  joint: boolean;
}

export interface GoogleStatus {
  /** False when the server has no Google keys. */
  available: boolean;
  gmail: ServiceLink;
  calendar: ServiceLink;
}

export type GoogleResult = 'connected' | 'cancelled' | 'scopes' | 'error';

export interface GoogleReturn {
  /** Null when the answer could not be tied to one service. */
  service: GoogleService | null;
  result: GoogleResult;
}

/** What Google's redirect back says, from `?integration=gmail_…` or `calendar_…`. */
export function readGoogleReturn(search: string): GoogleReturn | null {
  const [name, result] = (new URLSearchParams(search).get('integration') ?? '').split('_');
  const service = isGoogleService(name) ? name : null;
  if (!service && name !== 'google') return null;
  const known = (['connected', 'cancelled', 'scopes', 'error'] as const).find((r) => r === result);
  return known ? { service, result: known } : null;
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

/** Google's consent page for one service of this account, or null. */
export async function googleConnectUrl(service: GoogleService, fetchFn?: typeof fetch): Promise<string | null> {
  try {
    const res = await apiFetch(`/api/auth/google/url?service=${service}`, {}, fetchFn);
    return res.ok ? (((await res.json()) as { url?: string }).url ?? null) : null;
  } catch {
    return null;
  }
}

/** Removes one service, or both when none is named. True once nothing is kept. */
export async function disconnectGoogle(service?: GoogleService, fetchFn?: typeof fetch): Promise<boolean> {
  try {
    const res = await apiFetch(`/api/integrations/google${service ? `/${service}` : ''}`, { method: 'DELETE' }, fetchFn);
    return res.ok || res.status === 503 || res.status === 404;
  } catch {
    return false;
  }
}
