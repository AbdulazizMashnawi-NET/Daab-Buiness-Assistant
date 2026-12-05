// The app's side of client conversations: hands the server the settings it answers with and reads the
// brief of what Dauob did. Signed-in accounts only; where the server is not set up, nothing shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Channel } from '../services/dauobExternal';
import type { ExternalEvent, ExternalProfile } from '../services/dauobInbox';
import { shouldSendSettings } from '../services/dauobExternalSync';

const POLL_MS = 60_000;

type GetToken = (() => Promise<string>) | null;

export function useDauobExternal(getToken: GetToken, profile: ExternalProfile | null) {
  const [events, setEvents] = useState<ExternalEvent[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [held, setHeld] = useState<string[]>([]);
  const [optedOut, setOptedOut] = useState<string[]>([]);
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
    setChannels((['whatsapp', 'gmail', 'telegram'] as const).filter((c) => body?.channels?.[c]));
    setEvents(body?.events ?? []);
    setHeld(body?.held ?? []);
    setOptedOut(body?.optedOut ?? []);
    return body;
  }, [call]);

  const settings = profile ? JSON.stringify(profile) : '';
  useEffect(() => {
    if (!signedIn || !settings) {
      setEvents([]);
      setChannels([]);
      setHeld([]);
      setOptedOut([]);
      return;
    }
    // The server is asked first: the settings hold client details, so they go only where they are used.
    const sync = async (changed: boolean) => {
      if (!shouldSendSettings(await refresh(), changed)) return;
      await call('profile', { method: 'PUT', body: settings }).catch(() => null);
      await refresh();
    };
    // A name being typed is sent once the typing pauses, not letter by letter.
    const push = window.setTimeout(() => void sync(true), 800);
    const timer = window.setInterval(() => void sync(false), POLL_MS);
    return () => {
      window.clearTimeout(push);
      window.clearInterval(timer);
    };
  }, [signedIn, settings, call, refresh]);

  /** «استلم المحادثة» and giving it back. False when the server did not take it. */
  const hold = useCallback(
    async (thread: string, next: boolean) => {
      const body = await call('thread', { method: 'PUT', body: JSON.stringify({ thread, held: next }) }).catch(() => null);
      if (body) await refresh();
      return Boolean(body);
    },
    [call, refresh],
  );

  return { events, channels, held, optedOut, hold };
}
