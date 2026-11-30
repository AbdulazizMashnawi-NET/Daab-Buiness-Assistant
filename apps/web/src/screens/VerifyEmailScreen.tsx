// Shown after signing up with email until the address is confirmed: the database rules accept only a
// verified email, so the app cannot save anything before that.
import { useState } from 'react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { BrandMark, Button, LanguageToggle } from '../ui';
import { Notice } from '../ui/Notice';

const NOTICE_TONE = { resent: 'success', notYet: 'attention', failed: 'danger' } as const;

export function VerifyEmailScreen() {
  const { user, resendVerification, refreshVerification, signOutUser } = useFirebase();
  const { t } = useLanguage();
  const V = t.auth.verify;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'resent' | 'notYet' | 'failed' | null>(null);
  useDocumentTitle(V.title);

  const run = async (task: () => Promise<'resent' | 'notYet' | 'failed' | null>) => {
    setBusy(true);
    setNotice(null);
    setNotice(await task());
    setBusy(false);
  };

  return (
    <main className="flex min-h-dvh flex-col bg-surface px-[var(--space-4)] pt-[max(var(--space-4),env(safe-area-inset-top))] pb-[max(var(--space-6),env(safe-area-inset-bottom))] text-ink">
      <div className="flex justify-end">
        <LanguageToggle />
      </div>
      <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center gap-[var(--space-4)]">
        <BrandMark width={64} className="text-ink dark:text-logo-cream" />
        <h1 className="font-display text-[28px] font-bold leading-tight">{V.title}</h1>
        <p className="break-words font-body text-[15px] leading-relaxed text-ink-muted">{V.body(user?.email ?? '')}</p>
        {notice && <Notice tone={NOTICE_TONE[notice]} {...V[notice]} />}
        <Button disabled={busy} onClick={() => void run(async () => ((await refreshVerification()) ? null : 'notYet'))}>
          {V.done}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void run(async () => ((await resendVerification()).ok ? 'resent' : 'failed'))}>
          {V.resend}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void signOutUser()}>
          {V.signOut}
        </Button>
      </div>
    </main>
  );
}
