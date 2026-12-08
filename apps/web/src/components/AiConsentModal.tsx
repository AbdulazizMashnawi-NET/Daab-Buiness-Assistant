// AI consent (Figma 16a confirmation layout): Dauob badge, a question, what is and is not sent, two pill buttons.
import { Check, Minus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { IconDauob } from '../ui/icons';
import { ResponsiveModal } from './ResponsiveModal';

interface AiConsentModalProps {
  open: boolean;
  onAllow: () => void;
  onDecline: () => void;
}

const ACTION =
  'daab-focus-ring flex min-h-[52px] items-center justify-center rounded-pill border px-6 py-2 text-center font-body text-[1rem] font-medium transition-opacity hover:opacity-85 motion-reduce:transition-none min-[600px]:min-h-[48px] min-[600px]:flex-1 min-[600px]:text-[0.9375rem]';

export function AiConsentModal({ open, onAllow, onDecline }: AiConsentModalProps) {
  const { t } = useLanguage();
  const C = t.aiConsentModal;

  return (
    <ResponsiveModal
      open={open}
      onClose={onDecline}
      titleId="ai-consent-modal-title"
      title={C.title}
      closeAriaLabel={C.closeAria}
      maxWidthClass="max-w-[520px]"
      confirm
      icon={
        <span aria-hidden="true" className="flex size-[52px] items-center justify-center rounded-pill bg-tint text-brand-text">
          <IconDauob size={26} />
        </span>
      }
    >
      <p className="font-body text-[1rem] leading-[1.7] text-ink-muted">{C.lead}</p>

      <div className="mt-5 flex flex-col gap-4 rounded-[20px] bg-surface p-5">
        <section aria-labelledby="ai-consent-sent">
          <h3 id="ai-consent-sent" className="font-body text-[0.875rem] font-medium text-ink">{C.sentTitle}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {C.sent.map((item) => (
              <li key={item} className="flex items-start gap-2.5 font-body text-[0.875rem] leading-[1.6] text-ink-muted">
                <Check size={16} strokeWidth={1.6} aria-hidden="true" className="mt-[3px] shrink-0 text-brand-text" />
                {item}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="ai-consent-not-sent" className="border-t border-line pt-4">
          <h3 id="ai-consent-not-sent" className="font-body text-[0.875rem] font-medium text-ink">{C.notSentTitle}</h3>
          <p className="mt-2 flex items-start gap-2.5 font-body text-[0.875rem] leading-[1.6] text-ink-muted">
            <Minus size={16} strokeWidth={1.6} aria-hidden="true" className="mt-[3px] shrink-0 text-ink-muted" />
            {C.notSent}
          </p>
        </section>
      </div>

      <p className="mt-4 font-body text-[0.875rem] leading-[1.7] text-ink">{C.freeTier}</p>
      <p className="mt-2 font-body text-[0.8125rem] leading-[1.7] text-ink-muted">{C.details}</p>

      {/* Stays in view on short screens: the choice is never below the fold. */}
      <div className="sticky -bottom-6 -mx-6 -mb-6 mt-4 flex flex-col gap-2.5 bg-surface-raised px-6 pb-6 pt-4 min-[600px]:-bottom-7 min-[600px]:-mx-7 min-[600px]:-mb-7 min-[600px]:flex-row min-[600px]:px-7 min-[600px]:pb-7">
        <button type="button" onClick={onAllow} className={`${ACTION} border-transparent bg-brand text-on-brand`}>
          {C.allowBtn}
        </button>
        <button type="button" onClick={onDecline} className={`${ACTION} border-ink text-ink`}>
          {C.notNowBtn}
        </button>
      </div>
    </ResponsiveModal>
  );
}
