// Asks the server about its WhatsApp number. Only the owner's account gets an answer; for everyone
// else, and where client conversations are not set up, the row stays «not available».
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WhatsAppStatus } from '../../services/whatsappStatus';

export type WhatsAppRow = WhatsAppStatus | 'loading' | 'unavailable';

export function useWhatsAppStatus(uid: string | null, getToken: () => Promise<string>) {
  const [status, setStatus] = useState<WhatsAppRow>(uid ? 'loading' : 'unavailable');
  const token = useRef(getToken);
  token.current = getToken;
  // An answer for a request no longer wanted is dropped.
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const settle = (next: WhatsAppRow) => mine === turn.current && setStatus(next);
    if (!uid) return void settle('unavailable');
    settle('loading');
    try {
      const res = await fetch('/api/dauob/external/whatsapp', { headers: { Authorization: `Bearer ${await token.current()}` } });
      if (res.status === 401 || res.status === 403 || res.status === 503) return void settle('unavailable');
      const body = res.ok ? ((await res.json()) as WhatsAppStatus) : null;
      settle(body?.state ? body : { state: 'unreachable' });
    } catch {
      settle({ state: 'unreachable' });
    }
  }, [uid]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { status, reload };
}
