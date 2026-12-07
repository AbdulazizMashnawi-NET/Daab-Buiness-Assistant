// Terms of use dialog, opened from the landing page, sign-in and Settings (Figma 16d / M18d).
import { FileText } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { ResponsiveModal } from './ResponsiveModal';

interface TermsModalProps {
  open: boolean;
  onClose: () => void;
}

export function TermsModal({ open, onClose }: TermsModalProps) {
  const { t } = useLanguage();

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      titleId="terms-modal-title"
      title={t.termsModal.title}
      eyebrow={t.termsModal.eyebrow}
      closeAriaLabel={t.termsModal.closeAria}
      maxWidthClass="max-w-[960px]"
      icon={<FileText className="size-4 min-[600px]:size-[18px] shrink-0" aria-hidden="true" />}
    >
      <TermsBody />
    </ResponsiveModal>
  );
}

/** The terms text, shared by the dialog and the page at /terms. */
export function TermsBody() {
  const { t } = useLanguage();

  return (
    <>
      {/* daab-page: every block rises in reading order (Sunrise + Cascade). */}
      <div className="daab-page flex flex-col gap-3.5 min-[600px]:gap-4 font-body text-ink-muted">
        <div data-rise>
          <p className="text-[1rem] min-[600px]:text-[1.125rem] leading-[1.7]">{t.termsModal.intro}</p>
        </div>
        <div data-rise>
          <p className="min-[600px]:inline-block rounded-2xl min-[600px]:rounded-full bg-surface px-3.5 py-2.5 min-[600px]:py-1.5 text-[0.75rem] min-[600px]:text-[0.8125rem] leading-[1.6]">
            {t.termsModal.meta}
          </p>
        </div>

        {t.termsModal.sections.map((section) => (
          <div key={section.heading} data-rise className="flex flex-col gap-3.5 min-[600px]:gap-4 pt-5 min-[600px]:pt-8">
            <h3 className="font-display text-[1.125rem] min-[600px]:text-[1.25rem] font-bold leading-[1.3] text-ink">
              {section.heading}
            </h3>
            <p className="text-[0.9375rem] min-[600px]:text-[1rem] leading-[1.7]">{section.body}</p>
          </div>
        ))}
      </div>
    </>
  );
}
