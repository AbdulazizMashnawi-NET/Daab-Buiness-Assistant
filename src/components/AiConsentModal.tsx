import { Sparkles } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { ResponsiveModal } from './ResponsiveModal';

interface AiConsentModalProps {
  open: boolean;
  onAllow: () => void;
  onDecline: () => void;
}

export function AiConsentModal({
  open,
  onAllow,
  onDecline,
}: AiConsentModalProps) {
  const { t } = useLanguage();

  return (
    <ResponsiveModal
      open={open}
      onClose={onDecline}
      titleId="ai-consent-modal-title"
      title={t.aiConsentModal.title}
      closeAriaLabel={t.aiConsentModal.closeAria}
      maxWidthClass="max-w-md"
      icon={
        <Sparkles
          className="w-5 h-5 text-[var(--accent-text)] shrink-0"
          aria-hidden="true"
        />
      }
    >
      <div className="space-y-4">
        <p className="text-[0.875rem] text-[var(--text-primary)] leading-relaxed">
          {t.aiConsentModal.body}
        </p>

        <p className="text-[0.8125rem] text-[var(--text-muted)] leading-relaxed">
          {t.aiConsentModal.details}
        </p>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onDecline}
            className="daab-focus-ring px-4 py-2 text-[0.875rem] font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-xl hover:bg-[var(--bg-surface-hover)] min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
          >
            {t.aiConsentModal.notNowBtn}
          </button>
          <button
            type="button"
            onClick={onAllow}
            className="daab-focus-ring px-5 py-2 text-[0.875rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
          >
            {t.aiConsentModal.allowBtn}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
