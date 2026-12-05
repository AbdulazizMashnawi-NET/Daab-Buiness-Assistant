import { useCallback, useEffect, useState } from 'react';
import { disconnectGoogle, googleConnectUrl, googleStatus, type GoogleStatus } from '../../services/googleLink';
import type { GoogleService } from '../../services/googleToolsProtocol';

const OFF = { connected: false, email: null, joint: false };
const NONE: GoogleStatus = { available: false, gmail: OFF, calendar: OFF };

/** The signed-in account's Gmail and Calendar connections. A guest has none to make. */
export function useGoogleLink(uid: string | null) {
  const [status, setStatus] = useState<GoogleStatus | 'loading' | 'failed'>(uid ? 'loading' : NONE);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return setStatus(NONE);
    setStatus('loading');
    setStatus((await googleStatus()) ?? 'failed');
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Leaves for Google's consent page; false when it could not be asked for. */
  const connect = async (service: GoogleService) => {
    setBusy(true);
    const url = await googleConnectUrl(service);
    if (url) window.location.assign(url);
    else setBusy(false);
    return Boolean(url);
  };

  const disconnect = async (service: GoogleService) => {
    setBusy(true);
    const ok = await disconnectGoogle(service);
    if (ok) await load();
    setBusy(false);
    return ok;
  };

  return { status, busy, reload: load, connect, disconnect };
}
