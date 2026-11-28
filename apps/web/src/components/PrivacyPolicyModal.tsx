// Privacy policy dialog, opened from the landing page, sign-in and Settings (Figma 10 «الخصوصية والأمان»).
// Account controls (AI consent, clearing guest data, deleting the account) live on the Settings page.
import { ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { ResponsiveModal } from './ResponsiveModal';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({ open, onClose }: PrivacyPolicyModalProps) {
  const { t } = useLanguage();
  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      titleId="privacy-modal-title"
      title={t.privacyModal.policyTitle}
      closeAriaLabel={t.privacyModal.closeAria}
      maxWidthClass="max-w-2xl"
      icon={<ShieldCheck className="w-5 h-5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />}
    >
      <div className="space-y-6 text-[0.875rem] text-[var(--text-secondary)] leading-relaxed">
        <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
          <p className="text-[var(--text-primary)] font-medium">
            {t.privacyModal.policyIntro}
          </p>
          <p className="text-[0.8125rem] text-[var(--text-muted)]">
            {t.privacyModal.policyMeta}
          </p>
        </div>

        {t.privacyModal.policyBlocks.map((block) => (
          <section key={block.id} className="space-y-2.5">
            <h3 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
              {block.heading}
            </h3>

            {block.hasCollectTable && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-start text-[0.8125rem]">
                  <thead>
                    <tr className="bg-[var(--bg-surface-alt)] border-b border-[var(--border-subtle)] text-[var(--text-primary)]">
                      {t.privacyModal.collectTableHeaders.map((headerText) => (
                        <th
                          key={headerText}
                          scope="col"
                          className="px-3.5 py-2.5 text-start font-semibold whitespace-nowrap"
                        >
                          {headerText}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {t.privacyModal.collectTableRows.map((row) => (
                      <tr key={row.data} className="align-top">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          {row.data}
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                          {row.why}
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                          {row.where}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {block.paragraphs?.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))}

            {block.bullets && (
              <ul className="list-disc ps-5 space-y-1.5">
                {block.bullets.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </ResponsiveModal>
  );
}
