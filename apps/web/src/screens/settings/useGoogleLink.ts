import { useCallback, useEffect, useState } from 'react';
import { disconnectGoogle, googleConnectUrl, googleStatus, type GoogleStatus } from '../../services/googleLink';

const NONE: GoogleStatus = { available: false, connected: false, email: null };

/** The signed-in account's Google connection. A guest has none to make. */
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
  const connect = async () => {
    setBusy(true);
    const url = await googleConnectUrl();
    if (url) window.location.assign(url);
    else setBusy(false);
    return Boolean(url);
  };

  const disconnect = async () => {
    setBusy(true);
    const ok = await disconnectGoogle();
    if (ok) await load();
    setBusy(false);
    return ok;
  };

  return { status, busy, reload: load, connect, disconnect };
}
