// Watches a signed-in session in this tab: activity in any tab of the browser keeps it alive. In the
// last two minutes passive activity stops counting and only the user's own choice extends it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { HEARTBEAT_MS, isIdle, warningLeft, type SessionEndReason } from '../services/sessionPolicy';
import { heartbeat, lastActivity, recordActivity, watchSession } from '../services/sessionRegistry';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
/** Activity is written to storage at most this often; moving the pointer fires constantly. */
const RECORD_EVERY_MS = 5_000;
const CHECK_EVERY_MS = 1_000;

/**
 * `uid` is null for guests, signed-out visitors and unconfirmed addresses: nothing is watched.
 * `secondsLeft` is set only while the user is being asked whether to stay.
 */
export function useSessionGuard(uid: string | null, signedInAt: number, onEnd: (reason: SessionEndReason) => void) {
  const end = useRef(onEnd);
  end.current = onEnd;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const renew = useRef(() => {});

  useEffect(() => {
    if (!uid) return;
    let ended = false;
    let recorded = 0;
    let reported = 0;
    const finish = (reason: SessionEndReason) => {
      if (ended) return;
      ended = true;
      end.current(reason);
    };
    const ranOut = () => isIdle(lastActivity(uid), signedInAt, Date.now());
    // Read from the shared record, so extending in one tab closes the question in the others.
    const left = () => warningLeft(lastActivity(uid), signedInAt, Date.now());
    const check = () => {
      if (ended) return;
      if (ranOut()) return finish('expired');
      const ms = left();
      setSecondsLeft(ms === null ? null : Math.ceil(ms / 1000));
    };
    const keep = (now: number) => {
      recorded = now;
      recordActivity(uid, now);
    };
    const act = () => {
      const now = Date.now();
      if (ended || now - recorded < RECORD_EVERY_MS) return;
      // Coming back after the limit does not revive the session.
      if (ranOut()) return finish('expired');
      // Reaching for the mouse must not answer the question.
      if (left() !== null) return check();
      keep(now);
      if (now - reported >= HEARTBEAT_MS) {
        reported = now;
        heartbeat(uid);
      }
    };

    renew.current = () => {
      if (ended) return;
      if (ranOut()) return finish('expired');
      const now = Date.now();
      keep(now);
      reported = now;
      heartbeat(uid);
      setSecondsLeft(null);
    };

    act();
    check();
    const unwatch = watchSession(uid, signedInAt, () => finish(ranOut() ? 'expired' : 'elsewhere'));
    const options = { capture: true, passive: true } as const;
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, act, options));
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    // Background tabs slow timers down, so returning to the tab checks as well.
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      ended = true;
      unwatch();
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, act, options));
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
      renew.current = () => {};
      setSecondsLeft(null);
    };
  }, [uid, signedInAt]);

  const extend = useCallback(() => renew.current(), []);
  return { secondsLeft, extend };
}
