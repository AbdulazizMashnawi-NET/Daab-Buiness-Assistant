import { IconDauob } from '../ui';
import { ResponsiveModal } from './ResponsiveModal';
import { createPortal } from 'react-dom';
import { useState, useMemo, useEffect, useRef } from 'react';
import { formatFullDate, formatMoney, plainMoneyText } from '../utils/format';
import {
  CheckCircle2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { contractStatusLabel, contractTypeLabel } from '../utils/businessLabels';
import { useLanguage } from '../context/LanguageContext';
import { ContractDetail, ContractsList } from '../screens/contracts/ContractsScreens';
import { ContractForm, type ContractFormMode } from '../screens/contracts/ContractForm';
import { contractFromForm, emptyForm, followUpTasks, formFromContract, renewalForm, type ContractFormState, type PartyForm } from '../screens/contracts/contractFormModel';
import type { TaskInput } from '../types/task';
import { getTodayIsoDate } from '../types/task';
import { useDauobDraft } from '../hooks/useDauobDraft';
import { isPlaceholderParty, withOwnerParty } from '../services/dauobDraftShape';
import { lockDraftCard, type ContractDraft } from '../screens/dauob/DauobScreen';
import type { OutboundSend } from '../hooks/useOutboundSend';
import { addDays } from '../screens/dauob/dauobModel';
import type {
  Contract,
  ContractStatus,
  Invoice,
} from '../types/business';
import { BandsLoader } from '../ui/BandsLoader';
import { Seal } from '../ui/Seal';
import type { AttachFile } from './UploadStatus';

interface ContractsViewProps {
  contracts: Contract[];
  invoices?: Invoice[];
  loading?: boolean;
  error?: string | null;
  attachFile: AttachFile;
  initialSelectedId?: string | null;
  onSaveContract: (
    contract: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }
  ) => Contract;
  onDeleteContract: (id: string) => void;
  onOpenUploadModal: () => void;
  onOpenInvoice?: (invoiceId: string) => void;
  onAskDauob?: (prompt: string) => void;
  /** Incrementing counter; each change opens the new-contract form. */
  createRequest?: number;
  onCreateRequestHandled?: () => void;
  /** Each new `key` opens the renewal form of this contract. */
  renewRequest?: { contractId: string; key: number } | null;
  onRenewRequestHandled?: () => void;
  /** Your side of new contracts (from the account / onboarding / your latest contract). */
  ownerParty?: Partial<PartyForm>;
  /** Owner key for the on-device autosave of an unfinished new contract. */
  ownerKey?: string | null;
  /** Adds the follow-up tasks offered when a contract is activated. */
  onCreateTasks?: (tasks: TaskInput[]) => unknown;
  /** A contract Dauob drafted on its own screen; each new `key` opens it on the form's review step. */
  draftRequest?: { draft: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>; key: number } | null;
  onDraftRequestHandled?: () => void;
  /** Opens approved messages in the mail app and offers the five-second undo. */
  send?: OutboundSend;
}

export function ContractsView({
  contracts,
  invoices = [],
  loading = false,
  error = null,
  attachFile,
  initialSelectedId = null,
  onSaveContract,
  onDeleteContract,
  onOpenUploadModal,
  onOpenInvoice,
  onAskDauob,
  createRequest = 0,
  onCreateRequestHandled,
  renewRequest = null,
  onRenewRequestHandled,
  ownerParty = {},
  ownerKey = null,
  onCreateTasks,
  draftRequest = null,
  onDraftRequestHandled,
  send,
}: ContractsViewProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === 'ar';

  const [selectedContractId, setSelectedContractId] = useState<string | null>(initialSelectedId);
  // Also follow later requests, e.g. a contract imported while this page is open.
  useEffect(() => {
    if (initialSelectedId) setSelectedContractId(initialSelectedId);
  }, [initialSelectedId]);
  const selectedContract = useMemo(
    () => contracts.find((c) => c.id === selectedContractId) ?? null,
    [contracts, selectedContractId]
  );
  const setSelectedContract = (c: Contract | null) => setSelectedContractId(c ? c.id : null);

  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [feedbackSealed, setFeedbackSealed] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmStatusChange, setConfirmStatusChange] = useState<{
    contract: Contract;
    nextStatus: ContractStatus;
  } | null>(null);

  const [form, setForm] = useState<{ mode: ContractFormMode; initial: ContractFormState; startStep: 1 | 2 | 3; key: number; dauobCardId?: string } | null>(null);

  // Method B: Create with Dauob (natural-language draft builder)
  const D = t.contractDraft;
  const [dauobOpen, setDauobOpen] = useState(false);
  const [dauobPrompt, setDauobPrompt] = useState('');
  const [dauobLoading, setDauobLoading] = useState(false);
  const [dauobError, setDauobError] = useState<string | null>(null);
  const [dauobNotice, setDauobNotice] = useState<string | null>(null);
  const [dauobIsMock, setDauobIsMock] = useState(false);
  const [dauobDraft, setDauobDraft] = useState<Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> | null>(null);


  // `sealed`: a signature is confirmed (the contract became active), so the check draws (Seal).
  const showToast = (msg: string, sealed = false) => {
    setFeedbackSealed(sealed);
    setFeedbackBanner(msg);
    window.setTimeout(() => setFeedbackBanner(null), 4000);
  };

  const todayIso = getTodayIsoDate();
  const blankOwner: PartyForm = { name: '', taxId: '', email: '', phone: '', address: '' };
  const owner: PartyForm = { ...blankOwner, ...ownerParty };
  const { draftContract, consentModal } = useDauobDraft(ownerKey);

  // Clients you already have contracts with, for the «عميل موجود» picker.
  const existingClients = useMemo(() => {
    const seen = new Map<string, PartyForm>();
    for (const c of contracts) {
      const name = c.secondParty.name.trim();
      if (name && !seen.has(name)) seen.set(name, formFromContract(c).second);
    }
    return [...seen.values()];
  }, [contracts]);

  const openNewWizard = () => {
    setForm({ mode: 'new', initial: emptyForm(owner, todayIso), startStep: 1, key: Date.now() });
  };

  // Open the create form when the workspace header / quick-add menu asks for it.
  const openNewRef = useRef(openNewWizard);
  openNewRef.current = openNewWizard;
  useEffect(() => {
    if (!createRequest) return;
    openNewRef.current();
    onCreateRequestHandled?.();
  }, [createRequest, onCreateRequestHandled]);

  const openEditWizard = (c: Contract) => {
    setForm({ mode: 'edit', initial: formFromContract(c), startStep: 1, key: Date.now() });
  };

  const openRenewWizard = (c: Contract) => {
    setForm({ mode: 'renew', startStep: 1, key: Date.now(), initial: renewalForm(formFromContract(c), todayIso, Date.now().toString(36)) });
  };

  const openRenewRef = useRef((_id: string) => {});
  openRenewRef.current = (id: string) => {
    const contract = contracts.find((c) => c.id === id);
    if (contract) openRenewWizard(contract);
  };
  useEffect(() => {
    if (!renewRequest) return;
    openRenewRef.current(renewRequest.contractId);
    onRenewRequestHandled?.();
  }, [renewRequest, onRenewRequestHandled]);

  const ACTION_OF: Partial<Record<ContractStatus, 'activate' | 'approval' | 'draft'>> = { active: 'activate', under_review: 'approval', draft: 'draft' };

  const saveRef = useRef(onSaveContract);
  saveRef.current = onSaveContract;
  const [printId, setPrintId] = useState<string | null>(null);

  // Print once the contract's own page (and so its printable document) is on screen.
  useEffect(() => {
    if (!printId || selectedContract?.id !== printId) return;
    const timer = window.setTimeout(() => {
      setPrintId(null);
      window.print();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [printId, selectedContract]);

  /** Daab has no mailbox: the message opens in the user's mail app and they attach the saved PDF. */
  const sendForSignature = (contract: Contract, previous: ContractStatus) => {
    if (!send || !contract.secondParty.email) {
      openEditWizard(contract);
      showToast(t.contractsUi.sign.needEmail);
      return;
    }
    const saved = onSaveContract({ ...contract, status: 'under_review' });
    setSelectedContract(saved);
    const M = t.contractsUi.sign;
    const created = onCreateTasks?.([
      { title: M.followUp(saved.secondParty.name), priority: 'medium', category: 'work', dueDate: addDays(todayIso, 3), dueTime: null, link: { type: 'contract', id: saved.id, label: saved.title.slice(0, 120) } },
    ]);
    const money = plainMoneyText(formatMoney(saved.financialTerms.totalValue, saved.financialTerms.currency, lang, t.dashboard.currency));
    send.openMail({
      to: saved.secondParty.email,
      subject: M.subject(saved.title),
      body: M.body(saved.secondParty.name, saved.title, money, formatFullDate(saved.startDate, lang), saved.firstParty.name),
    });
    showToast(M.attachReminder);
    send.offerUndo(M.opened, () => {
      send.removeTasks(created);
      saveRef.current({ ...saved, status: previous });
    });
  };

  const printForSignature = (contract: Contract) => {
    const saved = contract.status === 'under_review' ? contract : onSaveContract({ ...contract, status: 'under_review' });
    setSelectedContract(saved);
    setPrintId(saved.id);
  };

  const handleFormSave = (f: ContractFormState, status: ContractStatus, addFollowUps: boolean, action: 'activate' | 'approval' | 'paper' | 'draft') => {
    const existing = f.id ? contracts.find((c) => c.id === f.id) : undefined;
    const saved = onSaveContract({
      ...contractFromForm(f, status, t.contractForm.scheduleSummary),
      attachments: existing ? existing.attachments : [],
      relatedInvoiceIds: existing ? existing.relatedInvoiceIds : [],
      ...(existing?.notes ? { notes: existing.notes } : {}),
    });
    if (addFollowUps && onCreateTasks) {
      const F = t.contractForm;
      const link = { type: 'contract' as const, id: saved.id, label: saved.title.slice(0, 120) };
      const tasks = followUpTasks(f, todayIso, { first: F.followFirst, payment: F.followPayment, renewal: F.followRenewal });
      if (tasks.length) void onCreateTasks(tasks.map((task) => ({ ...task, link })));
    }
    if (form?.dauobCardId) lockDraftCard(ownerKey, form.dauobCardId);
    setForm(null);
    setSelectedContract(saved);
    window.scrollTo({ top: 0 });
    showToast(t.contractForm.saved[ACTION_OF[status] ?? 'draft'], status === 'active' && existing?.status !== 'active');
    if (action === 'approval') sendForSignature(saved, existing?.status ?? 'draft');
    if (action === 'paper') setPrintId(saved.id);
  };

  // Method B: Dauob Draft Generator (uses isolated services/dauob.ts)
  const handleGenerateDauobDraft = async () => {
    if (!dauobPrompt.trim()) return;
    setDauobLoading(true);
    setDauobError(null);
    try {
      const res = await draftContract(dauobPrompt, lang);
      setDauobDraft(withOwnerParty(res.draft, ownerParty));
      setDauobIsMock(res.isMock);
      setDauobNotice(res.notice || null);
    } catch {
      // Server errors are in English and meant for logs: show our own message.
      setDauobError(D.failed);
    } finally {
      setDauobLoading(false);
    }
  };

  // Open a Dauob draft on the review step so the user can check it and adjust it.
  const openDraftInForm = (contract: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => {
    const draft = formFromContract(withOwnerParty(contract, ownerParty));
    setSelectedContract(null);
    setForm({ mode: 'new', startStep: 3, key: Date.now(), dauobCardId: (contract as ContractDraft).dauobCardId, initial: { ...draft, id: undefined, status: undefined, first: draft.first.name ? draft.first : owner } });
  };

  const handleOpenDauobDraftInWizard = () => {
    if (!dauobDraft) return;
    setDauobOpen(false);
    openDraftInForm(dauobDraft);
  };

  const openDraftRef = useRef(openDraftInForm);
  openDraftRef.current = openDraftInForm;
  useEffect(() => {
    if (!draftRequest) return;
    openDraftRef.current(draftRequest.draft);
    onDraftRequestHandled?.();
  }, [draftRequest, onDraftRequestHandled]);

  const handleSaveDauobDraft = () => {
    if (!dauobDraft) return;
    const saved = onSaveContract({ ...dauobDraft, status: 'draft' });
    setDauobOpen(false);
    setDauobDraft(null);
    setDauobPrompt('');
    setSelectedContract(saved);
    showToast(isAr ? 'تم حفظ مسودة دؤوب للمراجعة' : 'Dauob draft saved for your review.');
  };

  const handleStatusChange = (c: Contract, nextStatus: ContractStatus) => {
    if ((nextStatus === 'active' || nextStatus === 'under_review') && isPlaceholderParty(c.secondParty.name)) {
      openEditWizard(c);
      showToast(t.contractsUi.sign.needName);
      return;
    }
    const updated = onSaveContract({ ...c, status: nextStatus });
    setSelectedContract(updated);
    showToast(
      isAr ? `تم تحديث حالة العقد إلى «${contractStatusLabel(nextStatus, true)}»` : `Contract status updated to ${contractStatusLabel(nextStatus, false)}.`,
      nextStatus === 'active' && c.status !== 'active',
    );
  };

  const handleToggleObligation = (obId: string) => {
    if (!selectedContract) return;
    const updated = onSaveContract({
      ...selectedContract,
      obligations: selectedContract.obligations.map((ob) =>
        ob.id === obId ? { ...ob, completed: !ob.completed } : ob
      ),
    });
    setSelectedContract(updated);
  };

  const handleAddObligationText = (text: string) => {
    if (!selectedContract || !text.trim()) return;
    setSelectedContract(
      onSaveContract({
        ...selectedContract,
        obligations: [
          ...selectedContract.obligations,
          { id: `ob_${Date.now()}`, description: text.trim(), responsibleParty: selectedContract.secondParty.name, completed: false },
        ],
      })
    );
  };

  const handleAddClauseText = (clauseTitle: string, clauseContent: string) => {
    if (!selectedContract || !clauseTitle.trim() || !clauseContent.trim()) return;
    setSelectedContract(
      onSaveContract({
        ...selectedContract,
        clauses: [...selectedContract.clauses, { id: `cl_${Date.now()}`, title: clauseTitle.trim(), content: clauseContent.trim(), clauseType: 'general' }],
      })
    );
  };

  const handleAttachFileToContract = async (file: File) => {
    if (!selectedContract) return;
    const att = await attachFile(file, selectedContract.attachments);
    if (!att) return;
    const updated = onSaveContract({
      ...selectedContract,
      attachments: [...selectedContract.attachments, att],
    });
    setSelectedContract(updated);
  };

  return (
    <div className="space-y-6">
      {feedbackBanner && (
        <div role="status" className="flex items-center justify-between gap-[var(--space-3)] rounded-field bg-success-bg px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] font-medium text-success">
          <span className="flex items-center gap-[var(--space-2)]">
            {feedbackSealed ? <Seal size={28} /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
            <span>{feedbackBanner}</span>
          </span>
          <button type="button" onClick={() => setFeedbackBanner(null)} aria-label={t.workspace.dismiss} className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {form ? (
        <ContractForm
          key={form.key}
          mode={form.mode}
          initial={form.initial}
          startStep={form.startStep}
          existingClients={existingClients}
          autosaveKey={ownerKey}
          todayIso={todayIso}
          onSave={handleFormSave}
          onCancel={() => setForm(null)}
          onUpload={onOpenUploadModal}
        />
      ) : selectedContract ? (
        <ContractDetail
          contract={selectedContract}
          invoices={invoices}
          todayIso={todayIso}
          onBack={() => setSelectedContract(null)}
          onEdit={() => openEditWizard(selectedContract)}
          onRenew={() => openRenewWizard(selectedContract)}
          onDelete={() => setConfirmDeleteId(selectedContract.id)}
          onStatus={(next) => setConfirmStatusChange({ contract: selectedContract, nextStatus: next })}
          onToggleObligation={handleToggleObligation}
          onAddObligation={(text) => handleAddObligationText(text)}
          onAddClause={(clauseTitle, clauseContent) => handleAddClauseText(clauseTitle, clauseContent)}
          onAttach={(file) => void handleAttachFileToContract(file)}
          onSendForSignature={() => sendForSignature(selectedContract, selectedContract.status)}
          onPrintForSignature={() => (isPlaceholderParty(selectedContract.secondParty.name) ? handleStatusChange(selectedContract, 'under_review') : printForSignature(selectedContract))}
          onOpenInvoice={onOpenInvoice}
          onAskDauob={onAskDauob}
        />
      ) : (
        <ContractsList
          contracts={contracts}
          todayIso={todayIso}
          loading={loading}
          error={error}
          onOpen={(id) => {
            setSelectedContractId(id);
            window.scrollTo({ top: 0 });
          }}
          onNew={openNewWizard}
          onDauob={() => {
            setDauobDraft(null);
            setDauobError(null);
            setDauobNotice(null);
            setDauobOpen(true);
          }}
          onUpload={onOpenUploadModal}
        />
      )}

      {/* Confirmation Dialog for Deleting Contract */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75 daab-scrim-in" onClick={() => setConfirmDeleteId(null)} />
          <div className="daab-dialog-in relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-bold">{isAr ? 'تأكيد حذف العقد' : 'Confirm Contract Deletion'}</h3>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {isAr ? 'هل أنت متأكد من حذف هذا العقد نهائياً؟ لا يمكن التراجع عن هذا الإجراء.' : 'Are you sure you want to permanently delete this contract? This cannot be undone.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteContract(confirmDeleteId);
                  if (selectedContract?.id === confirmDeleteId) setSelectedContract(null);
                  setConfirmDeleteId(null);
                  showToast(isAr ? 'تم حذف العقد' : 'Contract deleted.');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-rose-600 text-white"
              >
                {isAr ? 'حذف' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Status Transition */}
      {confirmStatusChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75 daab-scrim-in" onClick={() => setConfirmStatusChange(null)} />
          <div className="daab-dialog-in relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isAr ? 'تأكيد تغيير حالة العقد' : 'Confirm Status Change'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {isAr
                ? `هل تريد تغيير حالة العقد "${confirmStatusChange.contract.title}" إلى «${contractStatusLabel(confirmStatusChange.nextStatus, true)}»؟`
                : `Change status of "${confirmStatusChange.contract.title}" to "${contractStatusLabel(confirmStatusChange.nextStatus, false)}"?`}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmStatusChange(null)} className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]">
                {t.header.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleStatusChange(confirmStatusChange.contract, confirmStatusChange.nextStatus);
                  setConfirmStatusChange(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]"
              >
                {isAr ? 'تأكيد' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Create with Dauob (Figma «17 — حوار: إنشاء عقد مع دؤوب» / M19) */}
      {createPortal(
        <ResponsiveModal
          confirm
          maxWidthClass="max-w-[560px]"
          open={dauobOpen}
          onClose={() => setDauobOpen(false)}
          titleId="contract-draft-title"
          title={D.title}
          closeAriaLabel={t.privacyModal.closeAria}
          icon={
            <span aria-hidden="true" className="flex size-[52px] items-center justify-center rounded-pill bg-tint text-on-tint">
              <IconDauob size={24} />
            </span>
          }
        >
          <div className="flex flex-col gap-[var(--space-4)]">
            <p className="font-body text-[14px] leading-[1.8] text-ink-muted">{D.message}</p>
            <label className="flex flex-col gap-[var(--space-2)]">
              <span className="font-body text-[13px] font-medium text-ink">{D.label}</span>
              <textarea
                rows={4}
                value={dauobPrompt}
                onChange={(e) => setDauobPrompt(e.target.value)}
                placeholder={D.placeholder}
                className="w-full resize-none rounded-[14px] border border-line bg-surface-raised px-[var(--space-4)] py-[14px] font-body text-[14px] leading-[1.7] text-ink outline-none placeholder:text-ink-muted focus:border-2 focus:border-brand"
              />
            </label>

            {dauobError && <p role="alert" className="rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-danger">{dauobError}</p>}

            {dauobDraft && (
              <button
                type="button"
                disabled={!dauobPrompt.trim() || dauobLoading}
                onClick={() => void handleGenerateDauobDraft()}
                className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center gap-[var(--space-2)] self-start rounded-field font-body text-[14px] font-medium text-brand-text hover:underline disabled:opacity-50"
              >
                {dauobLoading && <BandsLoader size={14} className="text-current" />}
                {D.again}
              </button>
            )}

            {dauobDraft && (
              <section className="flex flex-col gap-[var(--space-3)] rounded-field bg-surface p-[var(--space-4)]">
                <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
                  <h3 className="font-display text-[16px] font-semibold text-ink" dir="auto">{dauobDraft.title}</h3>
                  <span className="rounded-pill bg-tint px-[var(--space-3)] py-[var(--space-1)] font-body text-[12px] font-medium text-on-tint">{D.needsReview}</span>
                </div>
                {dauobIsMock && <p className="font-body text-[12px] text-ink-muted">{D.mockNote}</p>}
                <dl className="grid grid-cols-1 gap-x-[var(--space-4)] gap-y-[var(--space-1)] font-body text-[13px] min-[600px]:grid-cols-2">
                  {[
                    [D.type, dauobDraft.contractType ? contractTypeLabel(dauobDraft.contractType, lang === 'ar') : '—'],
                    [D.value, formatMoney(dauobDraft.financialTerms.totalValue, dauobDraft.financialTerms.currency, lang, t.dashboard.currency)],
                    [D.firstParty, dauobDraft.firstParty.name],
                    [D.secondParty, dauobDraft.secondParty.name],
                    [D.dates, dauobDraft.startDate && dauobDraft.endDate ? D.period(formatFullDate(dauobDraft.startDate, lang), formatFullDate(dauobDraft.endDate, lang)) : '—'],
                    [D.items, `\u2066${dauobDraft.obligations.length} / ${dauobDraft.clauses.length}\u2069`],
                  ].map(([term, detail]) => (
                    <div key={term} className="flex gap-[var(--space-2)]">
                      <dt className="shrink-0 text-ink-muted">{term}</dt>
                      <dd className="min-w-0 font-medium text-ink">{detail}</dd>
                    </div>
                  ))}
                </dl>
                <p className="font-body text-[13px] leading-[1.7] text-ink-muted" dir="auto">{dauobDraft.scopeOfWork}</p>
              </section>
            )}

            <div className="flex flex-col gap-[10px] min-[600px]:flex-row">
              <button
                type="button"
                disabled={!dauobDraft && (!dauobPrompt.trim() || dauobLoading)}
                onClick={() => (dauobDraft ? handleSaveDauobDraft() : void handleGenerateDauobDraft())}
                className="daab-focus-ring inline-flex min-h-[52px] flex-1 items-center justify-center gap-[var(--space-2)] rounded-pill bg-brand px-[var(--space-5)] font-body text-[15px] font-medium text-on-brand disabled:opacity-50"
              >
                {!dauobDraft && dauobLoading && <BandsLoader size={14} className="text-current" />}
                {dauobDraft ? D.save : D.submit}
              </button>
              <button type="button" onClick={() => (dauobDraft ? handleOpenDauobDraftInWizard() : setDauobOpen(false))} className="daab-focus-ring inline-flex min-h-[52px] flex-1 items-center justify-center rounded-pill border border-ink px-[var(--space-5)] font-body text-[15px] font-medium text-ink">
                {dauobDraft ? D.edit : D.cancel}
              </button>
            </div>
          </div>
        </ResponsiveModal>,
        document.body,
      )}
      {consentModal}
    </div>
  );
}
