// Watches the signed-in session and, two minutes before it ends, asks whether to stay (Figma 21d).
// Kept apart from the context so the countdown re-renders only this.
import { Clock } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSessionGuard } from '../hooks/useSessionGuard';
import type { SessionEndReason } from '../services/sessionPolicy';
import { Button } from '../ui';
import { ResponsiveModal } from './ResponsiveModal';

interface Props {
  uid: string | null;
  signedInAt: number;
  onEnd: (reason: SessionEndReason) => void;
  onSignOut: () => void;
}

export function SessionGuard({ uid, signedInAt, onEnd, onSignOut }: Props) {
  const { secondsLeft, extend } = useSessionGuard(uid, signedInAt, onEnd);
  return <SessionWarning secondsLeft={secondsLeft} onExtend={extend} onSignOut={onSignOut} />;
}

export function SessionWarning({ secondsLeft, onExtend, onSignOut }: { secondsLeft: number | null; onExtend: () => void; onSignOut: () => void }) {
  const { t } = useLanguage();
  const T = t.auth.sessionWarning;
  if (secondsLeft === null) return null;
  const time = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  return (
    <ResponsiveModal
      open
      locked
      confirm
      onClose={onExtend}
      titleId="session-warning-title"
      title={T.title}
      closeAriaLabel={T.extend}
      maxWidthClass="max-w-[480px]"
      icon={
        <span aria-hidden="true" className="flex size-[52px] items-center justify-center rounded-pill bg-tint text-on-tint">
          <Clock size={26} />
        </span>
      }
    >
      <p className="font-body text-[1rem] leading-[1.7] text-ink-muted">{T.body}</p>
      <div className="mt-[var(--space-4)] flex flex-col items-center gap-[var(--space-1)] rounded-card bg-surface py-[var(--space-4)]">
        <span className="font-body text-[13px] text-ink-muted">{T.left}</span>
        <span role="timer" dir="ltr" className="font-mono text-[2.25rem] font-medium leading-tight tabular-nums text-ink">
          {time}
        </span>
      </div>
      <div className="flex flex-col gap-2.5 pt-7 min-[600px]:flex-row">
        <Button autoFocus className="min-[600px]:flex-1" onClick={onExtend}>
          {T.extend}
        </Button>
        <Button variant="secondary" className="min-[600px]:flex-1" onClick={onSignOut}>
          {T.signOut}
        </Button>
      </div>
    </ResponsiveModal>
  );
}
