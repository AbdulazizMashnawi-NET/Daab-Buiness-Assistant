import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import { GUEST_TASKS_CLEARED_EVENT, GUEST_TASKS_STORAGE_KEY } from '../hooks/useTasks';
import { clearGuestBusinessStorage } from '../hooks/useBusinessRecords';
import { ConfirmDialog } from './ConfirmDialog';
import { ResponsiveModal } from './ResponsiveModal';

interface PrivacyAndAccountModalProps {
  open: boolean;
  mode?: 'policy' | 'account';
  onClose: () => void;
}

export function PrivacyAndAccountModal({
  open,
  mode = 'policy',
  onClose,
}: PrivacyAndAccountModalProps) {
  const { user, isGuest, deleteAccountAndData } = useFirebase();
  const { aiConsent, setAiConsent } = usePreferences();
  const { t } = useLanguage();
  const [viewMode, setViewMode] = useState<'policy' | 'account'>(mode);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmClearGuest, setConfirmClearGuest] = useState(false);
  const [guestClearedMsg, setGuestClearedMsg] = useState(false);

  const guestActive = isGuest && !user;
  const aiEnabled = aiConsent === 'granted';

  useEffect(() => {
    if (open) {
      setViewMode(mode);
      setConfirmingDelete(false);
      setDeleteError(null);
      setConfirmClearGuest(false);
      setGuestClearedMsg(false);
    }
  }, [open, mode]);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteAccountAndData();
    setDeleting(false);
    if (result.ok) {
      onClose();
    } else if (result.error) {
      setDeleteError(result.error);
    }
  };

  const handleClearGuestData = () => {
    try {
      window.localStorage.removeItem(GUEST_TASKS_STORAGE_KEY);
    } catch {
      // Ignore storage access failures
    }
    clearGuestBusinessStorage();
    window.dispatchEvent(new Event(GUEST_TASKS_CLEARED_EVENT));
    setConfirmClearGuest(false);
    setGuestClearedMsg(true);
  };

  const title =
    viewMode === 'policy'
      ? t.privacyModal.policyTitle
      : t.privacyModal.accountTitle;

  return (
    <>
      <ResponsiveModal
        open={open}
        onClose={onClose}
        titleId="privacy-modal-title"
        title={title}
        closeAriaLabel={t.privacyModal.closeAria}
        disabled={deleting}
        maxWidthClass={viewMode === 'policy' ? 'max-w-2xl' : 'max-w-lg'}
        icon={
          <ShieldCheck
            className="w-5 h-5 text-[var(--accent-text)] shrink-0"
            aria-hidden="true"
          />
        }
      >
        {viewMode === 'policy' ? (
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
        ) : (
          <div className="space-y-5 text-[0.875rem] text-[var(--text-secondary)] leading-relaxed">
            <button
              type="button"
              onClick={() => setViewMode('policy')}
              className="daab-focus-ring w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[0.875rem] font-medium text-[var(--text-primary)] transition-colors motion-reduce:transition-none min-h-[44px]"
            >
              <span className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <span>{t.privacyModal.viewPolicyBtn}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] rtl:rotate-180 shrink-0" aria-hidden="true" />
            </button>

            <div className="p-4 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Sparkles
                    className="w-4 h-4 text-[var(--accent-text)] mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {t.privacyModal.aiConsentHeading}
                    </p>
                    <p className="mt-1 text-[0.8125rem] text-[var(--text-muted)] leading-relaxed">
                      {t.privacyModal.aiConsentDescription}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={aiEnabled}
                  aria-label={t.privacyModal.aiConsentToggleAria}
                  onClick={() => setAiConsent(aiEnabled ? 'declined' : 'granted')}
                  className="daab-focus-ring min-w-[48px] min-h-[44px] inline-flex items-center justify-center shrink-0 rounded-xl"
                >
                  <span
                    className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                      aiEnabled
                        ? 'bg-[var(--accent)] border-[var(--accent)]'
                        : 'bg-[var(--bg-input)] border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-5 w-5 rounded-full transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                        aiEnabled
                          ? 'bg-white shadow-sm translate-x-[22px] rtl:-translate-x-[22px]'
                          : 'bg-[#90a1b9] translate-x-[3px] rtl:-translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>
              </div>
              <p className="text-[0.75rem] font-medium text-[var(--accent-text)] ps-6.5">
                {aiEnabled
                  ? t.privacyModal.aiConsentOnLabel
                  : t.privacyModal.aiConsentOffLabel}
              </p>
            </div>

            {guestActive && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-start gap-3">
                  <UserCheck
                    className="w-5 h-5 text-[var(--accent-text)] mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="text-[0.875rem] text-[var(--text-primary)]">
                    <p className="font-semibold">{t.privacyModal.guestNoteTitle}</p>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {t.privacyModal.guestNoteBody}
                    </p>
                  </div>
                </div>

                {guestClearedMsg && (
                  <div
                    role="status"
                    className="p-3 text-[0.875rem] text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 rounded-xl"
                  >
                    {t.privacyModal.clearedGuestDataMsg}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmClearGuest(true)}
                  className="daab-focus-ring inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[0.875rem] font-medium text-red-700 dark:text-red-300 bg-[var(--bg-surface-alt)] border border-red-300 dark:border-red-900/70 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/60 min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>{t.privacyModal.clearGuestDataBtn}</span>
                </button>
              </div>
            )}

            {user && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-3">
                  <AlertTriangle
                    className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="text-[0.875rem] text-red-800 dark:text-red-200">
                    <p className="font-semibold">{t.privacyModal.dangerTitle}</p>
                    <p className="mt-1 text-red-700 dark:text-red-300">
                      {t.privacyModal.dangerBody(
                        user.email || t.privacyModal.signedInUserFallback
                      )}
                    </p>
                  </div>
                </div>

                {deleteError && (
                  <div
                    role="alert"
                    className="p-3 text-[0.875rem] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 rounded-xl"
                  >
                    {deleteError}
                  </div>
                )}

                {!confirmingDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="daab-focus-ring inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[0.875rem] font-medium text-red-700 dark:text-red-300 bg-[var(--bg-surface-alt)] border border-red-300 dark:border-red-900/70 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/60 min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.privacyModal.deleteBtn}</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleConfirmDelete}
                      disabled={deleting}
                      className="daab-focus-ring inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[0.875rem] font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl min-h-[44px] whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {deleting ? t.privacyModal.deletingBtn : t.privacyModal.confirmDeleteBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingDelete(false);
                        setDeleteError(null);
                      }}
                      disabled={deleting}
                      className="daab-focus-ring px-4 py-2.5 text-[0.875rem] font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-xl hover:bg-[var(--bg-surface-hover)] min-h-[44px] whitespace-nowrap"
                    >
                      {t.privacyModal.cancel}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ResponsiveModal>

      <ConfirmDialog
        open={confirmClearGuest}
        title={t.privacyModal.clearGuestConfirmTitle}
        body={t.privacyModal.clearGuestConfirmBody}
        confirmLabel={t.privacyModal.clearGuestConfirmAction}
        cancelLabel={t.privacyModal.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        destructive
        onConfirm={handleClearGuestData}
        onCancel={() => setConfirmClearGuest(false)}
      />
    </>
  );
}
