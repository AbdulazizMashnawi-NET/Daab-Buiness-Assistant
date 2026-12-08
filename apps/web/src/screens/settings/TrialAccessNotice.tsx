// Google's app is still in testing: only accounts the owner adds as test users can connect Gmail and
// Calendar. Says so before anyone meets Google's "access blocked" page, and links to a Typeform request
// to be added. WhatsApp runs on the owner's number only, so it is a trial too.
import { Info, Mail } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/** The owner's Typeform for test-user requests (answers arrive in the owner's Typeform account). */
export const TRIAL_REQUEST_FORM = 'https://form.typeform.com/to/TpjLl6Ky';

/** The signed-in email goes in the hash, Typeform's hidden-field form, so it is never sent to a server in the URL. */
export function trialRequestHref(email?: string | null): string {
  return email ? `${TRIAL_REQUEST_FORM}#email=${encodeURIComponent(email)}` : TRIAL_REQUEST_FORM;
}

export function TrialAccessNotice({ email }: { email?: string | null }) {
  const { t } = useLanguage();
  const T = t.settings.integrations.trial;
  return (
    <div role="note" className="mb-[var(--space-2)] flex items-start gap-[12px] rounded-[16px] bg-tint p-[var(--space-4)] text-on-tint">
      <Info size={20} strokeWidth={1.6} aria-hidden="true" className="mt-[2px] shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
        <p className="font-display text-[15px] font-semibold leading-[1.5]">{T.title}</p>
        <p className="font-body text-[13px] leading-[1.7]">{T.body}</p>
        <p className="font-body text-[13px] leading-[1.7]">{T.whatsapp}</p>
        <a
          href={trialRequestHref(email)}
          target="_blank"
          rel="noopener noreferrer"
          className="daab-focus-ring mt-[var(--space-2)] inline-flex min-h-[var(--size-control)] items-center gap-[8px] self-start rounded-pill bg-ink px-[20px] font-body text-[14px] font-medium text-surface-raised transition-opacity hover:opacity-85 motion-reduce:transition-none"
        >
          <Mail size={18} strokeWidth={1.6} aria-hidden="true" />
          {T.request}
        </a>
      </div>
    </div>
  );
}
