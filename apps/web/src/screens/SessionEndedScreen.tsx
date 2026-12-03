// Shown when Daab signs the user out by itself: ten minutes without activity, or a newer sign-in that
// took this browser's place. Same two panels as the sign-in and «link expired» screens (Figma 21b).
import { Clock, MonitorSmartphone } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { SessionEndReason } from '../services/sessionPolicy';
import { BrandMark, Button, LanguageToggle } from '../ui';
import { Notice } from '../ui/Notice';
import { BrandPanel } from './SignInScreen';

export function SessionEndedScreen({ reason, onSignIn, onHome }: { reason: SessionEndReason; onSignIn: () => void; onHome: () => void }) {
  const { t } = useLanguage();
  const T = t.auth.sessionEnded;
  const { title, body } = T[reason];
  const Icon = reason === 'expired' ? Clock : MonitorSmartphone;
  useDocumentTitle(title);

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface text-ink lg:grid-cols-2">
      <main className="flex flex-col px-[var(--space-4)] pt-[max(var(--space-4),env(safe-area-inset-top))] pb-[max(var(--space-6),env(safe-area-inset-bottom))] min-[600px]:px-[var(--space-8)]">
        <div className="flex items-center justify-end gap-[var(--space-2)]">
          <LanguageToggle />
          <BrandMark width={48} className="text-ink dark:text-logo-cream lg:hidden" />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center gap-[20px] py-[var(--space-8)]">
          <span className="flex size-[56px] items-center justify-center rounded-pill bg-tint text-on-tint">
            <Icon size={26} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-[var(--space-2)]" role="status">
            <h1 className="font-display text-[28px] font-bold leading-tight min-[600px]:text-[32px]">{title}</h1>
            <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{body}</p>
          </div>

          {reason === 'elsewhere' && <Notice tone="attention" {...T.notYou} />}

          <Button fullWidth onClick={onSignIn}>
            {T.signIn}
          </Button>
          <Button variant="secondary" fullWidth onClick={onHome}>
            {t.auth.backToSite}
          </Button>
        </div>
      </main>

      <BrandPanel />
    </div>
  );
}
