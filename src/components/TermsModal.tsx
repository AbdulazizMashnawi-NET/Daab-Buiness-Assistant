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
      closeAriaLabel={t.termsModal.closeAria}
      icon={
        <FileText
          className="w-5 h-5 text-[var(--accent-text)] shrink-0"
          aria-hidden="true"
        />
      }
    >
      <div className="space-y-5 text-sm text-[var(--text-secondary)] leading-relaxed">
        <p>{t.termsModal.intro}</p>

        {t.termsModal.sections.map((section) => (
          <section key={section.heading} className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {section.heading}
            </h3>
            <p>{section.body}</p>
          </section>
        ))}
      </div>
    </ResponsiveModal>
  );
}
