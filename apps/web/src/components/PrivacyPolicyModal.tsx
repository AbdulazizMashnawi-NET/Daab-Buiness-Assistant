// Privacy policy dialog, opened from the landing page, sign-in and Settings (Figma 16c / M18c).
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
      eyebrow={t.privacyModal.eyebrow}
      closeAriaLabel={t.privacyModal.closeAria}
      maxWidthClass="max-w-[960px]"
      icon={<ShieldCheck className="size-4 min-[600px]:size-[18px] shrink-0" aria-hidden="true" />}
    >
      <PrivacyPolicyBody />
    </ResponsiveModal>
  );
}

/** The policy text, shared by the dialog and the page at /privacy. Each section's id is its anchor
 * (/privacy#choices is the data-deletion link given to Meta). */
export function PrivacyPolicyBody() {
  const { t } = useLanguage();
  const [dataHeader, whyHeader, whereHeader] = t.privacyModal.collectTableHeaders;

  return (
    <>
      {/* daab-page: every block rises in reading order (Sunrise + Cascade). */}
      <div className="daab-page flex flex-col gap-3.5 min-[600px]:gap-4 font-body text-ink-muted">
        <div data-rise>
          <p className="text-[1rem] min-[600px]:text-[1.125rem] leading-[1.7]">{t.privacyModal.policyIntro}</p>
        </div>
        <div data-rise>
          <p className="min-[600px]:inline-block rounded-2xl min-[600px]:rounded-full bg-surface px-3.5 py-2.5 min-[600px]:py-1.5 text-[0.75rem] min-[600px]:text-[0.8125rem] leading-[1.6]">
            {t.privacyModal.policyMeta}
          </p>
        </div>

        {t.privacyModal.policyBlocks.map((block) => (
          <section key={block.id} id={block.id} data-rise className="flex flex-col gap-3.5 min-[600px]:gap-4 pt-5 min-[600px]:pt-8">
            <h3 className="font-display text-[1.375rem] min-[600px]:text-[1.625rem] font-bold leading-[1.3] text-ink">
              {block.heading}
            </h3>

            {block.hasCollectTable && (
              <>
                {/* Wide screens: three-column table (16c). */}
                <div className="hidden min-[600px]:block rounded-[20px] bg-surface px-6 py-1">
                  <table className="w-full table-fixed border-collapse text-start">
                    <colgroup>
                      <col className="w-[42%]" />
                      <col className="w-[27%]" />
                      <col className="w-[31%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-line">
                        {t.privacyModal.collectTableHeaders.map((header) => (
                          <th key={header} scope="col" className="px-2.5 py-3.5 text-start text-[0.8125rem] font-medium">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {t.privacyModal.collectTableRows.map((row) => (
                        <tr key={row.data} className="align-top border-b border-line last:border-b-0">
                          <th scope="row" className="px-2.5 py-4 text-start text-[0.9375rem] font-medium leading-[1.65] text-ink">
                            {row.data}
                          </th>
                          <td className="px-2.5 py-4 text-[0.9375rem] leading-[1.65]">{row.why}</td>
                          <td className="px-2.5 py-4 text-[0.9375rem] leading-[1.65]">{row.where}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Phones: one stacked item per row (M18c). */}
                <ul className="min-[600px]:hidden rounded-[20px] bg-surface px-4">
                  {t.privacyModal.collectTableRows.map((row) => (
                    <li key={row.data} className="flex flex-col gap-2.5 border-b border-line py-4 last:border-b-0">
                      <p className="text-[0.9375rem] font-medium leading-[1.6] text-ink">
                        <span className="sr-only">{dataHeader}: </span>
                        {row.data}
                      </p>
                      <dl className="flex flex-col gap-2.5">
                        {[
                          [whyHeader, row.why],
                          [whereHeader, row.where],
                        ].map(([label, value]) => (
                          <div key={label} className="flex flex-col gap-0.5">
                            <dt className="text-[0.75rem] font-medium">{label}</dt>
                            <dd className="text-[0.875rem] leading-[1.6]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {block.paragraphs?.map((paragraph, idx) => (
              <p key={idx} className="text-[0.9375rem] min-[600px]:text-[1rem] leading-[1.7]">
                {paragraph}
              </p>
            ))}

            {block.bullets && (
              <ul className="list-disc ps-5 flex flex-col gap-1.5 text-[0.9375rem] min-[600px]:text-[1rem] leading-[1.7]">
                {block.bullets.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
