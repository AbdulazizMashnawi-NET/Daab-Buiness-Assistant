import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Sparkles,
  CheckCircle2,
  X,
  Mic,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { contractStatusLabel } from '../utils/businessLabels';
import { useLanguage } from '../context/LanguageContext';
import { ContractDetail, ContractsList } from '../screens/contracts/ContractsScreens';
import { ContractForm, type ContractFormMode } from '../screens/contracts/ContractForm';
import { contractFromForm, emptyForm, followUpTasks, formFromContract, type ContractFormState, type PartyForm } from '../screens/contracts/contractFormModel';
import type { TaskInput } from '../types/task';
import { getTodayIsoDate } from '../types/task';
import { organizeContractWithDauob } from '../services/dauob';
import type {
  Contract,
  ContractStatus,
  DocumentAttachment,
  Invoice,
} from '../types/business';

interface ContractsViewProps {
  contracts: Contract[];
  invoices?: Invoice[];
  loading?: boolean;
  error?: string | null;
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
  /** Your side of new contracts (from the account / onboarding / your latest contract). */
  ownerParty?: Partial<PartyForm>;
  /** Owner key for the on-device autosave of an unfinished new contract. */
  ownerKey?: string | null;
  /** Adds the follow-up tasks offered when a contract is activated. */
  onCreateTasks?: (tasks: TaskInput[]) => unknown;
}

export function ContractsView({
  contracts,
  invoices = [],
  loading = false,
  error = null,
  initialSelectedId = null,
  onSaveContract,
  onDeleteContract,
  onOpenUploadModal,
  onOpenInvoice,
  onAskDauob,
  createRequest = 0,
  onCreateRequestHandled,
  ownerParty = {},
  ownerKey = null,
  onCreateTasks,
}: ContractsViewProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === 'ar';

  const [selectedContractId, setSelectedContractId] = useState<string | null>(initialSelectedId);
  const selectedContract = useMemo(
    () => contracts.find((c) => c.id === selectedContractId) ?? null,
    [contracts, selectedContractId]
  );
  const setSelectedContract = (c: Contract | null) => setSelectedContractId(c ? c.id : null);

  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmStatusChange, setConfirmStatusChange] = useState<{
    contract: Contract;
    nextStatus: ContractStatus;
  } | null>(null);

  const [form, setForm] = useState<{ mode: ContractFormMode; initial: ContractFormState; startStep: 1 | 2 | 3; key: number } | null>(null);

  // Method B: Create with Dauob (NL + Voice Draft Builder)
  const [dauobOpen, setDauobOpen] = useState(false);
  const [dauobPrompt, setDauobPrompt] = useState('');
  const [dauobLoading, setDauobLoading] = useState(false);
  const [dauobError, setDauobError] = useState<string | null>(null);
  const [dauobNotice, setDauobNotice] = useState<string | null>(null);
  const [dauobIsMock, setDauobIsMock] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [dauobDraft, setDauobDraft] = useState<Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> | null>(null);


  const showToast = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => setFeedbackBanner(null), 4000);
  };

  const todayIso = getTodayIsoDate();
  const blankOwner: PartyForm = { name: '', taxId: '', email: '', phone: '', address: '' };
  const owner: PartyForm = { ...blankOwner, ...ownerParty };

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
    const base = formFromContract(c);
    const shift = (iso: string, days: number) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d + days);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    const stamp = Date.now().toString(36);
    let startDate = todayIso;
    let endDate = '';
    let offset = 0;
    if (c.endDate) {
      offset = Math.round((Date.parse(c.endDate) - Date.parse(c.startDate)) / 86_400_000) + 1;
      startDate = shift(c.endDate, 1);
      endDate = shift(startDate, offset - 1);
    }
    setForm({
      mode: 'renew',
      startStep: 1,
      key: Date.now(),
      initial: {
        ...base,
        id: undefined,
        status: undefined,
        startDate,
        endDate,
        firstObligations: base.firstObligations.map((o) => ({ id: `ob_${stamp}_${o.id}`, description: o.description })),
        secondObligations: base.secondObligations.map((o) => ({ id: `ob_${stamp}_${o.id}`, description: o.description })),
        payments: base.payments.map((p, i) => ({ ...p, id: `pay_${p.percent}_${stamp}${i}`, dueDate: offset ? shift(p.dueDate, offset) : p.dueDate })),
      },
    });
  };

  const ACTION_OF: Partial<Record<ContractStatus, 'activate' | 'approval' | 'draft'>> = { active: 'activate', under_review: 'approval', draft: 'draft' };

  const handleFormSave = (f: ContractFormState, status: ContractStatus, addFollowUps: boolean) => {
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
    setForm(null);
    setSelectedContract(saved);
    window.scrollTo({ top: 0 });
    showToast(t.contractForm.saved[ACTION_OF[status] ?? 'draft']);
  };

  // Method B: Dauob Draft Generator (uses isolated services/dauob.ts)
  const handleGenerateDauobDraft = async () => {
    if (!dauobPrompt.trim()) return;
    setDauobLoading(true);
    setDauobError(null);
    try {
      const res = await organizeContractWithDauob(dauobPrompt, lang);
      setDauobDraft(res.draft);
      setDauobIsMock(res.isMock);
      setDauobNotice(res.notice || null);
    } catch (err: any) {
      setDauobError(err.message || (isAr ? 'تعذر تنظيم المسودة' : 'Failed to organize draft'));
    } finally {
      setDauobLoading(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast(isAr ? 'الإدخال الصوتي غير مدعوم في هذا المتصفح' : 'Voice recognition is not supported in this browser.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = isAr ? 'ar-SA' : 'en-US';
    recognition.interimResults = false;
    setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setDauobPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleOpenDauobDraftInWizard = () => {
    if (!dauobDraft) return;
    const draft = formFromContract(dauobDraft);
    setDauobOpen(false);
    // Open on the review step so the user can check Dauob's draft and adjust it.
    setForm({ mode: 'new', startStep: 3, key: Date.now(), initial: { ...draft, id: undefined, status: undefined, first: draft.first.name ? draft.first : owner } });
  };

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
    const updated = onSaveContract({ ...c, status: nextStatus });
    setSelectedContract(updated);
    showToast(isAr ? `تم تحديث حالة العقد إلى «${contractStatusLabel(nextStatus, true)}»` : `Contract status updated to ${contractStatusLabel(nextStatus, false)}.`);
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

  const handleAttachFileToContract = (file: File) => {
    if (!selectedContract) return;
    const reader = new FileReader();
    reader.onload = () => {
      const att: DocumentAttachment = {
        id: `att_${Date.now()}`,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
        uploadedAt: new Date().toISOString(),
      };
      const updated = onSaveContract({
        ...selectedContract,
        attachments: [...selectedContract.attachments, att],
      });
      setSelectedContract(updated);
      showToast(isAr ? 'تم إرفاق الملف بالعقد' : 'Attachment added to contract.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {feedbackBanner && (
        <div role="status" className="flex items-center justify-between gap-[var(--space-3)] rounded-field bg-success-bg px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] font-medium text-success">
          <span className="flex items-center gap-[var(--space-2)]">
            <CheckCircle2 className="size-4" aria-hidden="true" />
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
          onAttach={handleAttachFileToContract}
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
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmDeleteId(null)} />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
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
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmStatusChange(null)} />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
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


      {/* METHOD B: Create with Dauob (NL + Voice Draft Builder) */}
      {dauobOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setDauobOpen(false)} />
          <div className="relative z-10 w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-[var(--accent-text)]" />
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    {isAr ? 'إنشاء عقد مع دؤوب' : 'Create Contract with Dauob'}
                  </h2>
                  <p className="text-[0.6875rem] text-[var(--text-muted)]">
                    {isAr ? 'وضع العرض التوضيحي للواجهة — بانتظار ربط واجهة برمجة دؤوب' : 'Frontend demonstration mode (Agent API pending)'}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setDauobOpen(false)} className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-alt)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-2">
                <label className="font-semibold text-[var(--text-secondary)] block">
                  {isAr ? 'صف الاتفاقية بلغة طبيعية أو عبر الصوت:' : 'Describe the agreement in natural language or by voice:'}
                </label>
                <div className="relative">
                  <textarea
                    rows={3}
                    value={dauobPrompt}
                    onChange={(e) => setDauobPrompt(e.target.value)}
                    placeholder={isAr ? 'مثال: عقد استشارات تقنية لمدة سنة بقيمة 80,000 SAR...' : 'Example: 1-year IT consulting agreement for 80,000 SAR with milestone payments...'}
                    className="w-full px-3 py-2.5 pe-12 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={handleVoiceInput}
                    title={isAr ? 'إدخال صوتي' : 'Voice Input'}
                    className={`absolute end-2.5 bottom-2.5 p-2 rounded-lg transition-colors ${
                      isListening ? 'bg-rose-500 text-white animate-pulse' : 'bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!dauobPrompt.trim() || dauobLoading}
                  onClick={() => void handleGenerateDauobDraft()}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-semibold disabled:opacity-40 inline-flex items-center gap-2"
                >
                  {dauobLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isAr ? 'تنظيم المسودة بواسطة دؤوب' : 'Organize Draft with Dauob'}</span>
                </button>
              </div>

              {dauobError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400">
                  {dauobError}
                </div>
              )}

              {dauobDraft && (
                <div className="p-4 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--accent)]/30 space-y-3">
                  {dauobIsMock && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[0.6875rem] text-sky-700 dark:text-sky-300 font-semibold">
                      <span>{dauobNotice || t.business.demoDataBadge}</span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[0.625rem] uppercase">{t.business.demoDataBadge}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-[var(--text-primary)]">{dauobDraft.title}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[0.625rem] uppercase">
                      {isAr ? 'مسودة تتطلب مراجعتك' : 'Draft — Review Required'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[0.6875rem]">
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'النوع:' : 'Type:'}</span> <span className="font-semibold uppercase">{dauobDraft.contractType}</span></div>
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'القيمة:' : 'Financials:'}</span> <span className="font-mono font-bold">{dauobDraft.financialTerms.totalValue.toLocaleString()} {dauobDraft.financialTerms.currency}</span></div>
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'الطرف الأول:' : 'First Party:'}</span> {dauobDraft.firstParty.name}</div>
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'الطرف الثاني:' : 'Second Party:'}</span> {dauobDraft.secondParty.name}</div>
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'التواريخ:' : 'Dates:'}</span> <span className="font-mono">{dauobDraft.startDate} → {dauobDraft.endDate}</span></div>
                    <div><span className="text-[var(--text-muted)]">{isAr ? 'الالتزامات / البنود:' : 'Obligations / Clauses:'}</span> {dauobDraft.obligations.length} / {dauobDraft.clauses.length}</div>
                  </div>
                  <p className="text-[0.6875rem] text-[var(--text-secondary)]">{dauobDraft.scopeOfWork}</p>
                  <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={handleOpenDauobDraftInWizard}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-semibold"
                    >
                      {isAr ? 'تعديل ومراجعة في المعالج' : 'Edit in Wizard'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDauobDraft}
                      className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold"
                    >
                      {isAr ? 'حفظ كمسودة للمراجعة' : 'Save Draft'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
