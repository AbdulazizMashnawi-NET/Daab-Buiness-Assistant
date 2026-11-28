// Sunset Undo (brand motion 06): after an outbound send, a bar shrinks for five seconds beside an
// Undo button. The countdown stops while Daab is not in front, because the mail app takes the focus.
import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

export const UNDO_WINDOW_MS = 5000;

export function SunsetUndoBar({ message, undoLabel, onUndo, onExpire }: { message: string; undoLabel: string; onUndo: () => void; onExpire: () => void }) {
  const [paused, setPaused] = useState(() => document.hidden);
  const remainingRef = useRef(UNDO_WINDOW_MS);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  useEffect(() => {
    const pause = () => setPaused(true);
    const resume = () => setPaused(false);
    const onVisibility = () => setPaused(document.hidden);
    window.addEventListener('blur', pause);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', pause);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => expireRef.current(), remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - startedAt));
    };
  }, [paused]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(104px+env(safe-area-inset-bottom))] z-[70] flex justify-center px-[var(--space-4)] min-[600px]:bottom-[var(--space-6)]">
      <div role="status" className="daab-snackbar-in pointer-events-auto relative flex w-full max-w-[480px] items-center justify-between gap-[var(--space-3)] overflow-hidden rounded-field bg-sidebar py-[var(--space-2)] ps-[var(--space-4)] pe-[var(--space-2)] text-on-dark shadow-2xl dark:border dark:border-line">
        <p className="min-w-0 font-body text-[14px] font-medium leading-[1.6]">{message}</p>
        <button type="button" onClick={onUndo} className="daab-focus-ring inline-flex min-h-[44px] shrink-0 items-center gap-[var(--space-2)] rounded-pill px-[var(--space-3)] font-body text-[14px] font-medium text-on-dark underline">
          <RotateCcw size={16} strokeWidth={1.6} className="rtl:-scale-x-100" aria-hidden="true" />
          {undoLabel}
        </button>
        <span aria-hidden="true" className="daab-undo-bar absolute inset-x-0 bottom-0 h-1 bg-brand" style={{ animationPlayState: paused ? 'paused' : 'running' }} />
      </div>
    </div>
  );
}
