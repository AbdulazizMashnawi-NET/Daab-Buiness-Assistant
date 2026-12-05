// What the app sends the server about client conversations, and when. Client names, addresses and
// numbers leave the browser only for the account the channels are set up for.
import { apiFetch } from './apiFetch';

let deleting = false;

export interface ExternalStatus {
  channels?: { whatsapp?: boolean; gmail?: boolean; telegram?: boolean };
  hasSettings?: boolean;
}

/** `status` is what the server answered this account, or null when it turned it away. */
export function shouldSendSettings(status: ExternalStatus | null, changed: boolean): boolean {
  if (deleting || !status || !Object.values(status.channels ?? {}).some(Boolean)) return false;
  return changed || status.hasSettings === false;
}

/**
 * Erases what the server keeps, and sends nothing more until resumeExternalSync. True once nothing is
 * kept for this account: erased now, or the channels are not its own or not set up.
 */
export async function forgetExternal(fetchFn?: typeof fetch): Promise<boolean> {
  deleting = true;
  try {
    const res = await apiFetch('/api/dauob/external', { method: 'DELETE' }, fetchFn);
    return res.ok || [403, 404, 503].includes(res.status);
  } catch {
    return false;
  }
}

export function resumeExternalSync() {
  deleting = false;
}
