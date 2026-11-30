// The app's side of client conversations: hands the server the settings it answers with and reads the
// brief of what Dauob did. Signed-in accounts only; where the server is not set up, nothing shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExternalEvent, ExternalProfile } from '../services/dauobInbox';

const POLL_MS = 60_000;

type GetToken = (() => Promise<string>) | null;

export function useDauobExternal(getToken: GetToken, profile: ExternalProfile | null) {
  const [events, setEvents] = useState<ExternalEvent[]>([]);
  const [channels, setChannels] = useState<('whatsapp' | 'gmail')[]>([]);
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;
  const signedIn = Boolean(getToken);

  const call = useCallback(async (path: string, init: RequestInit = {}) => {
    const token = await tokenRef.current?.();
    if (!token) return null;
    const res = await fetch(`/api/dauob/external/${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
    return res.ok ? res.json() : null;
  }, []);

  const refresh = useCallback(async () => {
    const body = await call('events').catch(() => null);
    setChannels((['whatsapp', 'gmail'] as const).filter((c) => body?.channels?.[c]));
    setEvents(body?.events ?? []);
  }, [call]);

  const settings = profile ? JSON.stringify(profile) : '';
  useEffect(() => {
    if (!signedIn || !settings) {
      setEvents([]);
      setChannels([]);
      return;
    }
    void call('profile', { method: 'PUT', body: settings }).catch(() => null).then(refresh);
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [signedIn, settings, call, refresh]);

  const decide = useCallback(
    async (eventId: string, approve: boolean) => {
      const body = await call(`events/${encodeURIComponent(eventId)}/negotiation`, { method: 'POST', body: JSON.stringify({ approve }) }).catch(() => null);
      await refresh();
      return Boolean(body);
    },
    [call, refresh],
  );

  return { events, channels, decide };
}
