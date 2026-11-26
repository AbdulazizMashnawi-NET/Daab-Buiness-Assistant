import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Sparkles,
  CheckCircle2,
  X,
  Mic,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { contractStatusLabel } from '../utils/businessLabels';
import { useLanguage } from '../context/LanguageContext';
import { ContractDetail, ContractsList } from '../screens/contracts/ContractsScreens';
import { getTodayIsoDate } from '../types/task';
import { organizeContractWithDauob } from '../services/dauob';
import type {
  Contract,
  ContractClause,
  ContractObligation,
  ContractStatus,
  ContractType,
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
  /** Incrementing counter; each change opens the new-contract wizard. */
  createRequest?: number;
  onCreateRequestHandled?: () => void;
}

const CONTRACT_TYPES: { id: ContractType; en: string; ar: string }[] = [
  { id: 'service', en: 'Service Agreement', ar: 'اتفاقية خدمات' },
  { id: 'consulting', en: 'Consulting Agreement', ar: 'عقد استشارات' },
  { id: 'supply', en: 'Supply & Procurement', ar: 'عقد توريد ومشتريات' },
  { id: 'nda', en: 'Non-Disclosure Agreement (NDA)', ar: 'اتفاقية عدم إفصاح (NDA)' },
  { id: 'employment', en: 'Employment / Contractor', ar: 'عقد عمل / متعاقد' },
  { id: 'partnership', en: 'Strategic Partnership', ar: 'اتفاقية شراكة استراتيجية' },
  { id: 'other', en: 'Other Agreement', ar: 'اتفاقية أخرى' },
];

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
  const [confirmDiscardWizard, setConfirmDiscardWizard] = useState(false);
  const [confirmStatusChange, setConfirmStatusChange] = useState<{
    contract: Contract;
    nextStatus: ContractStatus;
  } | null>(null);

  // Method A: 10-Step Manual Wizard State
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);

  const [contractType, setContractType] = useState<ContractType>('service');
  const [partyAName, setPartyAName] = useState('Daab Technologies Ltd.');
  const [partyATaxId, setPartyATaxId] = useState('300123456700003');
  const [partyAEmail, setPartyAEmail] = useState('legal@daab.ai');
  const [partyAPhone, setPartyAPhone] = useState('');
  const [partyAAddress, setPartyAAddress] = useState('Digital City, Riyadh, KSA');

  const [partyBName, setPartyBName] = useState('');
  const [partyBTaxId, setPartyBTaxId] = useState('');
  const [partyBEmail, setPartyBEmail] = useState('');
  const [partyBPhone, setPartyBPhone] = useState('');
  const [partyBAddress, setPartyBAddress] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scopeOfWork, setScopeOfWork] = useState('');
  const [wizardObligations, setWizardObligations] = useState<ContractObligation[]>([]);
  const [draftOblDesc, setDraftOblDesc] = useState('');
  const [draftOblParty, setDraftOblParty] = useState('');
  const [draftOblDate, setDraftOblDate] = useState('');

  const [totalValue, setTotalValue] = useState(0);
  const [currency, setCurrency] = useState('SAR');
  const [vatRate, setVatRate] = useState(15);
  const [paymentSchedule, setPaymentSchedule] = useState('Milestone-based (Net 30)');

  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');

  const [wizardClauses, setWizardClauses] = useState<ContractClause[]>([]);
  const [draftClauseTitle, setDraftClauseTitle] = useState('');
  const [draftClauseContent, setDraftClauseContent] = useState('');
  const [notes, setNotes] = useState('');
  const [wizardError, setWizardError] = useState<string | null>(null);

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

  const openNewWizard = () => {
    setEditingContractId(null);
    setWizardStep(1);
    setWizardError(null);
    setContractType('service');
    setPartyAName('Daab Technologies Ltd.');
    setPartyATaxId('300123456700003');
    setPartyAEmail('legal@daab.ai');
    setPartyAPhone('');
    setPartyAAddress('Digital City, Riyadh, KSA');
    setPartyBName('');
    setPartyBTaxId('');
    setPartyBEmail('');
    setPartyBPhone('');
    setPartyBAddress('');
    setTitle('');
    setDescription('');
    setScopeOfWork('');
    setWizardObligations([]);
    setTotalValue(0);
    setCurrency('SAR');
    setVatRate(15);
    setPaymentSchedule(isAr ? 'حسب المراحل (خلال 30 يوماً)' : 'Milestone-based (Net 30)');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
    setWizardClauses([
      {
        id: `cl_init_1`,
        title: isAr ? 'السرية وعدم الإفصاح' : 'Confidentiality',
        content: isAr
          ? 'يلتزم الطرفان بالحفاظ على سرية كافة البيانات والمستندات المتبادلة.'
          : 'Both parties agree to maintain strict confidentiality of all proprietary information.',
        clauseType: 'confidentiality',
      },
    ]);
    setNotes('');
    setWizardOpen(true);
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
    setEditingContractId(c.id);
    setWizardStep(1);
    setWizardError(null);
    setContractType(c.contractType || 'service');
    setPartyAName(c.firstParty.name);
    setPartyATaxId(c.firstParty.taxId || '');
    setPartyAEmail(c.firstParty.email || '');
    setPartyAPhone(c.firstParty.phone || '');
    setPartyAAddress(c.firstParty.address || '');
    setPartyBName(c.secondParty.name);
    setPartyBTaxId(c.secondParty.taxId || '');
    setPartyBEmail(c.secondParty.email || '');
    setPartyBPhone(c.secondParty.phone || '');
    setPartyBAddress(c.secondParty.address || '');
    setTitle(c.title);
    setDescription(c.description || '');
    setScopeOfWork(c.scopeOfWork || '');
    setWizardObligations(c.obligations);
    setTotalValue(c.financialTerms.totalValue);
    setCurrency(c.financialTerms.currency);
    setVatRate(c.financialTerms.vatRate ?? 15);
    setPaymentSchedule(c.financialTerms.paymentSchedule || '');
    setStartDate(c.startDate);
    setEndDate(c.endDate || '');
    setWizardClauses(c.clauses);
    setNotes(c.notes || '');
    setWizardOpen(true);
  };

  const openRenewWizard = (c: Contract) => {
    openEditWizard(c);
    setEditingContractId(null);
    const shift = (iso: string, days: number) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d + days);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    if (c.endDate) {
      const lengthDays = Math.round((Date.parse(c.endDate) - Date.parse(c.startDate)) / 86_400_000);
      const nextStart = shift(c.endDate, 1);
      setStartDate(nextStart);
      setEndDate(shift(nextStart, lengthDays));
    }
    setWizardObligations(c.obligations.map((ob) => ({ ...ob, id: `ob_${Date.now()}_${ob.id}`, completed: false, dueDate: undefined })));
  };

  const validateWizardStep = (step: number): boolean => {
    setWizardError(null);
    if (step === 2 && !partyAName.trim()) {
      setWizardError(isAr ? 'يرجى إدخال اسم الطرف الأول' : 'First party name is required.');
      return false;
    }
    if (step === 3 && !partyBName.trim()) {
      setWizardError(isAr ? 'يرجى إدخال اسم الطرف الثاني' : 'Second party name is required.');
      return false;
    }
    if (step === 4 && !title.trim()) {
      setWizardError(isAr ? 'يرجى إدخال عنوان العقد' : 'Contract title is required.');
      return false;
    }
    if (step === 7) {
      if (!startDate) {
        setWizardError(isAr ? 'يرجى تحديد تاريخ البدء' : 'Start date is required.');
        return false;
      }
      if (endDate && endDate < startDate) {
        setWizardError(isAr ? 'يجب أن يكون تاريخ الانتهاء بعد تاريخ البدء' : 'End date must be after start date.');
        return false;
      }
    }
    return true;
  };

  const handleWizardSave = (targetStatus: ContractStatus) => {
    if (!title.trim() || !partyAName.trim() || !partyBName.trim()) {
      setWizardError(isAr ? 'يرجى استكمال الحقول المطلوبة' : 'Please complete required contract fields.');
      return;
    }

    const existing = editingContractId ? contracts.find((c) => c.id === editingContractId) : undefined;
    const saved = onSaveContract({
      ...(editingContractId ? { id: editingContractId } : {}),
      title: title.trim(),
      contractType,
      description: description.trim() || undefined,
      scopeOfWork: scopeOfWork.trim() || undefined,
      status: targetStatus,
      firstParty: {
        name: partyAName.trim(),
        role: 'vendor',
        taxId: partyATaxId.trim() || undefined,
        email: partyAEmail.trim() || undefined,
        phone: partyAPhone.trim() || undefined,
        address: partyAAddress.trim() || undefined,
      },
      secondParty: {
        name: partyBName.trim(),
        role: 'client',
        taxId: partyBTaxId.trim() || undefined,
        email: partyBEmail.trim() || undefined,
        phone: partyBPhone.trim() || undefined,
        address: partyBAddress.trim() || undefined,
      },
      financialTerms: {
        totalValue: Number(totalValue),
        currency: currency.trim() || 'SAR',
        vatRate: Number(vatRate),
        paymentSchedule: paymentSchedule.trim() || undefined,
      },
      startDate,
      endDate: endDate.trim() ? endDate.trim() : null,
      obligations: wizardObligations,
      clauses: wizardClauses,
      attachments: existing ? existing.attachments : [],
      relatedInvoiceIds: existing ? existing.relatedInvoiceIds : [],
      notes: notes.trim() || undefined,
    });

    setWizardOpen(false);
    setSelectedContract(saved);
    showToast(
      targetStatus === 'draft'
        ? isAr ? 'تم حفظ العقد كمسودة' : 'Contract saved as draft.'
        : isAr ? 'تم إرسال العقد للاعتماد' : 'Contract submitted for approval.'
    );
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
    setEditingContractId(null);
    setContractType(dauobDraft.contractType || 'service');
    setTitle(dauobDraft.title);
    setDescription(dauobDraft.description || '');
    setScopeOfWork(dauobDraft.scopeOfWork || '');
    setPartyAName(dauobDraft.firstParty.name);
    setPartyBName(dauobDraft.secondParty.name);
    setTotalValue(dauobDraft.financialTerms.totalValue);
    setCurrency(dauobDraft.financialTerms.currency);
    setVatRate(dauobDraft.financialTerms.vatRate ?? 15);
    setPaymentSchedule(dauobDraft.financialTerms.paymentSchedule || '');
    setStartDate(dauobDraft.startDate);
    setEndDate(dauobDraft.endDate || '');
    setWizardObligations(dauobDraft.obligations);
    setWizardClauses(dauobDraft.clauses);
    setDauobOpen(false);
    setWizardStep(9); // Open directly on Review step so user can inspect & adjust
    setWizardOpen(true);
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

  const WIZARD_STEPS = isAr
    ? ['نوع العقد', 'الطرف الأول', 'الطرف الثاني', 'العنوان والوصف', 'النطاق والالتزامات', 'المالية والدفع', 'التواريخ', 'البنود والشروط', 'المراجعة', 'الحفظ / الاعتماد']
    : ['Type', 'First Party', 'Second Party', 'Title & Info', 'Scope & Obligations', 'Financials', 'Dates', 'Clauses', 'Review', 'Save / Submit'];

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

      {selectedContract && !wizardOpen ? (
        <ContractDetail
          contract={selectedContract}
          invoices={invoices}
          todayIso={getTodayIsoDate()}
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
          todayIso={getTodayIsoDate()}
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

      {/* Confirmation Dialog for Discarding Wizard Changes */}
      {confirmDiscardWizard && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmDiscardWizard(false)} />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{t.business.contracts.discardConfirm}</h3>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDiscardWizard(false)} className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]">
                {t.header.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardWizard(false);
                  setWizardOpen(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-rose-600 text-white"
              >
                {isAr ? 'تجاهل' : 'Discard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* METHOD A: 10-Step Manual Contract Creation / Edit Wizard */}
      {wizardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmDiscardWizard(true)} />
          <div className="relative z-10 w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
            {/* Wizard Header */}
            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {editingContractId ? (isAr ? 'تعديل العقد' : 'Edit Contract') : (isAr ? 'معالج إنشاء عقد جديد' : 'New Contract Wizard')}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {isAr ? `الخطوة ${wizardStep} من 10: ${WIZARD_STEPS[wizardStep - 1]}` : `Step ${wizardStep} of 10: ${WIZARD_STEPS[wizardStep - 1]}`}
                </p>
              </div>
              <button type="button" onClick={() => setConfirmDiscardWizard(true)} className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-alt)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="px-6 pt-3">
              <div className="flex gap-1">
                {WIZARD_STEPS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => idx + 1 <= wizardStep && setWizardStep(idx + 1)}
                    title={label}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      idx + 1 <= wizardStep ? 'bg-[var(--accent)]' : 'bg-[var(--bg-surface-alt)]'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Wizard Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
              {wizardError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-medium">
                  {wizardError}
                </div>
              )}

              {wizardStep === 1 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '1. اختر نوع العقد' : '1. Select Contract Type'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CONTRACT_TYPES.map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => setContractType(ct.id)}
                        className={`p-3 rounded-xl border text-start transition-colors ${
                          contractType === ct.id
                            ? 'border-[var(--accent)] bg-[var(--accent)]/10 font-bold text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] hover:bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {isAr ? ct.ar : ct.en}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '2. معلومات الطرف الأول (المورّد / مقدم الخدمة)' : '2. First Party Information (Vendor / Provider)'}
                  </p>
                  <input type="text" placeholder={isAr ? 'الاسم القانوني *' : 'Legal Name *'} value={partyAName} onChange={(e) => setPartyAName(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" placeholder={isAr ? 'الرقم الضريبي' : 'Tax / VAT ID'} value={partyATaxId} onChange={(e) => setPartyATaxId(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    <input type="email" placeholder={isAr ? 'البريد الإلكتروني' : 'Email'} value={partyAEmail} onChange={(e) => setPartyAEmail(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" placeholder={isAr ? 'رقم الهاتف' : 'Phone'} value={partyAPhone} onChange={(e) => setPartyAPhone(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                    <input type="text" placeholder={isAr ? 'العنوان' : 'Address'} value={partyAAddress} onChange={(e) => setPartyAAddress(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '3. معلومات الطرف الثاني (العميل / المستفيد)' : '3. Second Party Information (Client / Counterparty)'}
                  </p>
                  <input type="text" placeholder={isAr ? 'الاسم القانوني *' : 'Legal Name *'} value={partyBName} onChange={(e) => setPartyBName(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" placeholder={isAr ? 'الرقم الضريبي' : 'Tax / VAT ID'} value={partyBTaxId} onChange={(e) => setPartyBTaxId(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    <input type="email" placeholder={isAr ? 'البريد الإلكتروني' : 'Email'} value={partyBEmail} onChange={(e) => setPartyBEmail(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" placeholder={isAr ? 'رقم الهاتف' : 'Phone'} value={partyBPhone} onChange={(e) => setPartyBPhone(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                    <input type="text" placeholder={isAr ? 'العنوان' : 'Address'} value={partyBAddress} onChange={(e) => setPartyBAddress(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                </div>
              )}

              {wizardStep === 4 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '4. عنوان العقد والوصف العام' : '4. Contract Title & Description'}
                  </p>
                  <input type="text" placeholder={isAr ? 'عنوان العقد *' : 'Contract Title *'} value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm" />
                  <textarea rows={4} placeholder={isAr ? 'وصف موجز للغرض من العقد...' : 'Brief summary of the agreement purpose...'} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                </div>
              )}

              {wizardStep === 5 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '5. نطاق العمل والمسؤوليات' : '5. Scope of Work & Obligations'}
                  </p>
                  <textarea rows={3} placeholder={isAr ? 'تفاصيل نطاق العمل والمخرجات...' : 'Describe scope of work and deliverables...'} value={scopeOfWork} onChange={(e) => setScopeOfWork(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <span className="font-semibold block">{isAr ? 'الالتزامات التعاقدية:' : 'Obligations:'}</span>
                    {wizardObligations.map((ob, idx) => (
                      <div key={ob.id} className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface-alt)]">
                        <span>{ob.description} ({ob.responsibleParty})</span>
                        <button type="button" onClick={() => setWizardObligations((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-2">
                      <input type="text" placeholder={isAr ? 'الالتزام' : 'Obligation'} value={draftOblDesc} onChange={(e) => setDraftOblDesc(e.target.value)} className="col-span-2 px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                      <input type="text" placeholder={isAr ? 'الطرف المسؤول' : 'Responsible party'} value={draftOblParty} onChange={(e) => setDraftOblParty(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    </div>
                    <div className="flex gap-2">
                      <input type="date" value={draftOblDate} onChange={(e) => setDraftOblDate(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                      <button
                        type="button"
                        onClick={() => {
                          if (!draftOblDesc.trim()) return;
                          setWizardObligations((prev) => [
                            ...prev,
                            {
                              id: `ob_${Date.now()}`,
                              description: draftOblDesc.trim(),
                              responsibleParty: draftOblParty.trim() || partyAName,
                              dueDate: draftOblDate || undefined,
                              completed: false,
                            },
                          ]);
                          setDraftOblDesc('');
                          setDraftOblParty('');
                          setDraftOblDate('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                      >
                        + {isAr ? 'إضافة التزام' : 'Add Obligation'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {wizardStep === 6 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '6. القيمة المالية وشروط الدفع' : '6. Financial Value & Payment Terms'}
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block mb-1 font-medium">{isAr ? 'القيمة الإجمالية' : 'Total Value'}</label>
                      <input type="number" min={0} value={totalValue} onChange={(e) => setTotalValue(Number(e.target.value))} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">{isAr ? 'العملة' : 'Currency'}</label>
                      <input type="text" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">{isAr ? 'الضريبة (%)' : 'VAT (%)'}</label>
                      <input type="number" min={0} max={100} value={vatRate} onChange={(e) => setVatRate(Number(e.target.value))} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    </div>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">{isAr ? 'جدول وشروط الدفع' : 'Payment Schedule & Terms'}</label>
                    <input type="text" value={paymentSchedule} onChange={(e) => setPaymentSchedule(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                </div>
              )}

              {wizardStep === 7 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '7. تاريخ البدء والانتهاء' : '7. Start Date & End Date'}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block mb-1 font-medium">{isAr ? 'تاريخ البدء *' : 'Start Date *'}</label>
                      <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">{isAr ? 'تاريخ الانتهاء' : 'End Date'}</label>
                      <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono" />
                    </div>
                  </div>
                </div>
              )}

              {wizardStep === 8 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '8. البنود والشروط الإضافية' : '8. Clauses & Additional Conditions'}
                  </p>
                  {wizardClauses.map((cl, idx) => (
                    <div key={cl.id} className="p-2.5 rounded-xl bg-[var(--bg-surface-alt)] flex justify-between gap-2">
                      <div>
                        <p className="font-semibold">{cl.title}</p>
                        <p className="text-[var(--text-muted)]">{cl.content}</p>
                      </div>
                      <button type="button" onClick={() => setWizardClauses((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500 self-start">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <input type="text" placeholder={isAr ? 'عنوان البند' : 'Clause title'} value={draftClauseTitle} onChange={(e) => setDraftClauseTitle(e.target.value)} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <textarea rows={2} placeholder={isAr ? 'نص البند' : 'Clause text'} value={draftClauseContent} onChange={(e) => setDraftClauseContent(e.target.value)} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <button
                      type="button"
                      onClick={() => {
                        if (!draftClauseTitle.trim() || !draftClauseContent.trim()) return;
                        setWizardClauses((prev) => [
                          ...prev,
                          { id: `cl_${Date.now()}`, title: draftClauseTitle.trim(), content: draftClauseContent.trim(), clauseType: 'general' },
                        ]);
                        setDraftClauseTitle('');
                        setDraftClauseContent('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] font-semibold"
                    >
                      + {isAr ? 'إضافة بند' : 'Add Clause'}
                    </button>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">{isAr ? 'ملاحظات إضافية' : 'Additional Notes'}</label>
                    <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl" />
                  </div>
                </div>
              )}

              {wizardStep === 9 && (
                <div className="space-y-3">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    {isAr ? '9. مراجعة العقد بالكامل' : '9. Review Complete Contract'}
                  </p>
                  <div className="p-4 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] space-y-2">
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'العنوان:' : 'Title:'}</span><span className="font-bold">{title || '—'}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'النوع:' : 'Type:'}</span><span className="uppercase font-mono">{contractType}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'الطرف الأول:' : 'First Party:'}</span><span>{partyAName}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'الطرف الثاني:' : 'Second Party:'}</span><span>{partyBName || '—'}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'القيمة:' : 'Value:'}</span><span className="font-mono font-bold">{totalValue.toLocaleString()} {currency} (+{vatRate}% VAT)</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'المدة:' : 'Dates:'}</span><span className="font-mono">{startDate} → {endDate || 'Open'}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--text-muted)]">{isAr ? 'الالتزامات / البنود:' : 'Obligations / Clauses:'}</span><span>{wizardObligations.length} / {wizardClauses.length}</span></div>
                  </div>
                </div>
              )}

              {wizardStep === 10 && (
                <div className="py-6 text-center space-y-4">
                  <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500" />
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {isAr ? '10. العقد جاهز للحفظ أو الإرسال للاعتماد' : '10. Ready to Save Draft or Submit for Approval'}
                  </h3>
                  <p className="text-[var(--text-muted)] max-w-md mx-auto">
                    {isAr
                      ? 'يمكنك حفظ العقد كمسودة لمراجعته لاحقاً أو إرساله مباشرة للاعتماد.'
                      : 'Choose whether to save this contract as a draft for further editing or submit it for approval.'}
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleWizardSave('draft')}
                      className="px-5 py-2.5 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] font-semibold"
                    >
                      {isAr ? 'حفظ كمسودة' : 'Save as Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWizardSave('under_review')}
                      className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-semibold"
                    >
                      {isAr ? 'إرسال للاعتماد' : 'Submit for Approval'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Wizard Footer */}
            <div className="px-6 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]/50 flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={wizardStep === 1}
                onClick={() => setWizardStep((s) => Math.max(1, s - 1))}
                className="px-4 py-2 rounded-xl hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 flex items-center gap-1.5 font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isAr ? 'السابق' : 'Back'}</span>
              </button>

              {wizardStep < 10 && (
                <button
                  type="button"
                  onClick={() => {
                    if (validateWizardStep(wizardStep)) {
                      setWizardStep((s) => Math.min(10, s + 1));
                    }
                  }}
                  className="px-5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-semibold flex items-center gap-1.5"
                >
                  <span>{isAr ? 'التالي' : 'Next'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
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
