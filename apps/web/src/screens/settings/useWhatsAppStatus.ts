// Asks the server about its WhatsApp number. Only the owner's account gets an answer; for everyone
// else, and where client conversations are not set up, the row stays «not available».
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WhatsAppStatus } from '../../services/whatsappStatus';

export type WhatsAppRow = WhatsAppStatus | 'loading' | 'unavailable';

export const useWhatsAppStatus = (uid: string | null, getToken: () => Promise<string>) => useChannelStatus<WhatsAppStatus>('whatsapp', uid, getToken);

/** One client channel's keys as the server judges them. */
export function useChannelStatus<T extends { state: string }>(channel: 'whatsapp' | 'telegram', uid: string | null, getToken: () => Promise<string>) {
  const [status, setStatus] = useState<T | 'loading' | 'unavailable' | { state: 'unreachable' }>(uid ? 'loading' : 'unavailable');
  const token = useRef(getToken);
  token.current = getToken;
  // An answer for a request no longer wanted is dropped.
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const settle = (next: T | 'loading' | 'unavailable' | { state: 'unreachable' }) => mine === turn.current && setStatus(next);
    if (!uid) return void settle('unavailable');
    settle('loading');
    try {
      const res = await fetch(`/api/dauob/external/${channel}`, { headers: { Authorization: `Bearer ${await token.current()}` } });
      if (res.status === 401 || res.status === 403 || res.status === 503) return void settle('unavailable');
      const body = res.ok ? ((await res.json()) as T) : null;
      settle(body?.state ? body : { state: 'unreachable' });
    } catch {
      settle({ state: 'unreachable' });
    }
  }, [channel, uid]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { status, reload };
}
