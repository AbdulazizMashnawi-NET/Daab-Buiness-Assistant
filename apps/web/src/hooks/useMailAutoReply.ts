// The app's side of «Dauob answers client mail»: the server's switch for this account, the
// conversations it answered or handed back, and, while the switch is on, the owner's name and client
// addresses it answers with (they change as records are added, so they are sent again when they do).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MailAutoRefusal, MailAutoState } from '../services/mailAutoReplyProtocol';
import { closeMailThread, getMailAuto, putMailAuto } from '../services/mailAutoReply';

const POLL_MS = 30_000;

export interface MailAutoProfile {
  ownerName: string;
  contacts: { email: string; name: string }[];
  business?: { name?: string; type?: string };
}

export type MailAutoHook = ReturnType<typeof useMailAutoReply>;

export function useMailAutoReply(signedIn: boolean, profile: MailAutoProfile | null) {
  const [state, setState] = useState<MailAutoState | 'loading' | 'failed'>('loading');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const next = await getMailAuto();
    setState((before) => next ?? (before === 'loading' ? 'failed' : before));
    return next;
  }, []);

  useEffect(() => {
    if (!signedIn) return void setState('loading');
    void reload();
    const timer = window.setInterval(() => void reload(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [signedIn, reload]);

  // Only what the server needs, and only addresses.
  const settings = useMemo(() => (profile ? { ownerName: profile.ownerName, contacts: profile.contacts.filter((c) => c.email).slice(0, 500), business: profile.business ?? {} } : null), [profile]);
  const sentRef = useRef('');
  const on = typeof state === 'object' && state.on;
  useEffect(() => {
    if (!on || !settings) return;
    const text = JSON.stringify(settings);
    if (text === sentRef.current) return;
    const push = window.setTimeout(() => void putMailAuto(settings).then((r) => void ('on' in r && (sentRef.current = text))), 800);
    return () => window.clearTimeout(push);
  }, [on, settings]);

  /** The owner's switch. Resolves to the refusal, or null when it was saved. */
  const setOn = useCallback(
    async (next: boolean): Promise<MailAutoRefusal | 'unknown' | null> => {
      if (next && !settings) return 'invalid';
      setBusy(true);
      try {
        const result = await putMailAuto(next ? { on: true, ...settings } : { on: false });
        if ('error' in result) return result.error;
        if (next) sentRef.current = JSON.stringify(settings);
        await reload();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [settings, reload],
  );

  const close = useCallback(
    async (threadId: string) => {
      // Gone from the card at once; it comes back only if the server says it is still there.
      setState((s) => (typeof s === 'object' ? { ...s, threads: s.threads.filter((t) => t.threadId !== threadId) } : s));
      if (!(await closeMailThread(threadId))) await reload();
    },
    [reload],
  );

  return { state, busy, setOn, close, reload };
}
