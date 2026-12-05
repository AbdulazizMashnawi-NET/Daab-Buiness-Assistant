// Invoices: the list (Figma 05 / M09), details (12 / M14) and the new / edit form (13a, 13b / M15a, M15b).
// This component only holds which screen is showing and talks to the records hook; the screens live in
// src/screens/invoices.
import { CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useOnboardingProfile } from '../hooks/useOnboardingProfile';
import type { OutboundSend } from '../hooks/useOutboundSend';
import { lockDraftCard } from '../screens/dauob/DauobScreen';
import { InvoiceDetail, type PaymentMethod } from '../screens/invoices/InvoiceDetail';
import { InvoiceForm, type InvoicePayload, type OutgoingMail } from '../screens/invoices/InvoiceForm';
import { InvoicesList } from '../screens/invoices/InvoicesScreens';
import { ACTIVITY, emptyInvoiceForm, invoiceFormForContract, invoiceFormFromInvoice, nextInvoiceNumber, type InvoiceFormState, invoiceFormForMail, type MailInvoicePrefill } from '../screens/invoices/invoiceFormModel';
import { getTodayIsoDate } from '../types/task';
import type { AttachFile } from './UploadStatus';
import type { Contract, DocumentParty, Invoice, InvoiceStatus } from '../types/business';
import { balanceOf, netTotal, withAdjustment, type AdjustmentKind } from '../utils/invoiceAdjustments';
import { ConfirmDialog } from './ConfirmDialog';

interface InvoicesViewProps {
  send: OutboundSend;
  invoices: Invoice[];
  contracts?: Contract[];
  loading?: boolean;
  error?: string | null;
  attachFile: AttachFile;
  initialSelectedId?: string | null;
  onSaveInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }) => Invoice;
  onDeleteInvoice: (id: string) => void;
  onOpenContract?: (contractId: string) => void;
  /** Incrementing counter; each change opens the new-invoice form. */
  createRequest?: number;
  onCreateRequestHandled?: () => void;
  /** Each new `key` opens a new invoice filled from this contract. */
  contractRequest?: { contractId: string; key: number } | null;
  onContractRequestHandled?: () => void;
  /** Each new `key` opens a new invoice proposed from a mail; `cardId` is its Dauob card. */
  mailRequest?: (MailInvoicePrefill & { cardId: string; key: number }) | null;
  onMailRequestHandled?: () => void;
  /** Top-bar search text; filters by invoice number or client. */
  searchQuery?: string;
  /** Your details as the seller on new invoices. */
  ownerParty?: { name?: string; taxId?: string; email?: string; address?: string };
  /** 'guest' or the Firebase uid: Dauob's rules, its activity log and the form autosave. */
  ownerKey?: string | null;
  /** Adds the follow-up task when a reminder is approved. */
  /** True while the details or form screen is showing (the phone shell hides its header and FAB). */
  onSubpageChange?: (open: boolean) => void;
}

type FormState = { key: number; initial: InvoiceFormState; originalId?: string; dauobCardId?: string };

export function InvoicesView({
  invoices,
  contracts = [],
  loading = false,
  error = null,
  attachFile,
  initialSelectedId = null,
  onSaveInvoice,
  onDeleteInvoice,
  onOpenContract,
  createRequest = 0,
  onCreateRequestHandled,
  contractRequest = null,
  onContractRequestHandled,
  mailRequest = null,
  onMailRequestHandled,
  searchQuery = '',
  ownerParty = {},
  ownerKey = null,
  onSubpageChange,
  send,
}: InvoicesViewProps) {
  const { t } = useLanguage();
  const D = t.invoiceDetail;
  const F = t.invoiceForm;
  const todayIso = getTodayIsoDate();
  const { profile, save: saveProfile } = useOnboardingProfile(ownerKey);

  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);
  const selected = useMemo(() => invoices.find((inv) => inv.id === selectedId) ?? null, [invoices, selectedId]);
  const [form, setForm] = useState<FormState | null>(null);
  const original = form?.originalId ? invoices.find((inv) => inv.id === form.originalId) : undefined;
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Invoice | null>(null);
  const subpage = form !== null || selected !== null;
  useEffect(() => {
    onSubpageChange?.(subpage);
  }, [subpage, onSubpageChange]);
  useEffect(() => () => onSubpageChange?.(false), [onSubpageChange]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((current) => (current === msg ? null : current)), 4000);
  };
  const toTop = () => window.scrollTo({ top: 0 });

  // Your seller details: the latest invoice's vendor (it has the VAT number and address), else the account.
  const vendor: DocumentParty = useMemo(() => {
    const latest = [...invoices].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]?.vendor;
    if (latest?.name) return latest;
    return {
      name: ownerParty.name ?? '',
      role: 'vendor',
      ...(ownerParty.taxId ? { taxId: ownerParty.taxId } : {}),
      ...(ownerParty.email ? { email: ownerParty.email } : {}),
      ...(ownerParty.address ? { address: ownerParty.address } : {}),
    };
  }, [invoices, ownerParty]);

  const openNew = useCallback(() => {
    setForm({ key: Date.now(), initial: emptyInvoiceForm(todayIso, vendor, nextInvoiceNumber(invoices)) });
    toTop();
  }, [todayIso, vendor, invoices]);

  // Open the create form when the workspace header / quick-add menu asks for it.
  const openNewRef = useRef(openNew);
  openNewRef.current = openNew;
  useEffect(() => {
    if (!createRequest) return;
    openNewRef.current();
    onCreateRequestHandled?.();
  }, [createRequest, onCreateRequestHandled]);

  const openForContractRef = useRef((_id: string) => {});
  openForContractRef.current = (id: string) => {
    const contract = contracts.find((c) => c.id === id);
    if (!contract) return;
    setForm({ key: Date.now(), initial: invoiceFormForContract(emptyInvoiceForm(todayIso, vendor, nextInvoiceNumber(invoices)), contract, invoices, todayIso) });
    toTop();
  };
  useEffect(() => {
    if (!contractRequest) return;
    openForContractRef.current(contractRequest.contractId);
    onContractRequestHandled?.();
  }, [contractRequest, onContractRequestHandled]);

  const openForMailRef = useRef((_request: NonNullable<InvoicesViewProps['mailRequest']>) => {});
  openForMailRef.current = (request) => {
    setForm({ key: Date.now(), initial: invoiceFormForMail(emptyInvoiceForm(todayIso, vendor, nextInvoiceNumber(invoices)), request), dauobCardId: request.cardId });
    toTop();
  };
  useEffect(() => {
    if (!mailRequest) return;
    openForMailRef.current(mailRequest);
    onMailRequestHandled?.();
  }, [mailRequest, onMailRequestHandled]);

  const openEdit = (inv: Invoice) => {
    setForm({ key: Date.now(), initial: invoiceFormFromInvoice(inv), originalId: inv.id });
    toTop();
  };

  const [confirmIssue, setConfirmIssue] = useState<{ payload: InvoicePayload; mail?: OutgoingMail } | null>(null);
  const handleSave = (payload: InvoicePayload, kind: 'draft' | 'issue' | 'amend' | 'save', mail?: OutgoingMail, confirmed = false) => {
    // Issuing approves the invoice: asked once more before anything is saved.
    if (kind === 'issue' && !confirmed) {
      setConfirmIssue({ payload, mail });
      return;
    }
    const before = payload.id ? invoices.find((i) => i.id === payload.id) : undefined;
    const saved = onSaveInvoice(payload);
    if (form?.dauobCardId) lockDraftCard(ownerKey, form.dauobCardId);
    setForm(null);
    setSelectedId(saved.id);
    toTop();
    if (!mail) {
      showToast(kind === 'draft' ? F.draftSaved : kind === 'issue' ? F.issued : kind === 'amend' ? F.amended : F.saved);
      return;
    }
    // Daab has no mailbox connection: the message opens in the user's own mail app.
    send.openMail(mail);
    // Undo restores the stored invoice; a brand-new one stays as a draft so the work isn't lost.
    send.offerUndo(kind === 'amend' ? t.workspace.amendOpened : t.workspace.issueOpened, () => {
      send.saveInvoice(before ? { ...before, activityHistory: before.activityHistory ?? [] } : { ...saved, status: 'draft' });
    });
  };

  const recordPayment = (inv: Invoice, amount: number, date: string, method: PaymentMethod) => {
    const nextPaid = Math.min(netTotal(inv), Math.round(((inv.amountPaid ?? 0) + amount) * 100) / 100);
    const remaining = balanceOf(inv, nextPaid);
    const status: InvoiceStatus = remaining === 0 ? 'paid' : 'partially_paid';
    onSaveInvoice({
      ...inv,
      status,
      amountPaid: nextPaid,
      remainingBalance: remaining,
      paymentHistory: [...inv.paymentHistory, { id: `pay_${Date.now()}`, amount, date, method }],
    });
    showToast(remaining === 0 ? D.payment.paidInFull : D.payment.done);
  };

  const duplicate = (inv: Invoice) => {
    const copy = onSaveInvoice({
      ...inv,
      id: undefined,
      invoiceNumber: nextInvoiceNumber(invoices),
      status: 'draft',
      issueDate: todayIso,
      amountPaid: 0,
      remainingBalance: inv.total,
      paymentHistory: [],
      adjustments: undefined,
      activityHistory: [],
    });
    setSelectedId(copy.id);
    toTop();
    showToast(D.duplicated);
  };

  const adjust = (inv: Invoice, input: { kind: AdjustmentKind; amount: number; reason: string }) => {
    onSaveInvoice(withAdjustment(inv, invoices, input, todayIso));
    showToast(D.notes.done);
  };

  const attach = async (inv: Invoice, file: File) => {
    const att = await attachFile(file, inv.attachments);
    if (att) onSaveInvoice({ ...inv, attachments: [...inv.attachments, att] });
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div role="status" className="flex items-center justify-between gap-[var(--space-3)] rounded-field bg-success-bg px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] font-medium text-success">
          <span className="flex items-center gap-[var(--space-2)]">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span>{toast}</span>
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label={t.workspace.dismiss} className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {form ? (
        <InvoiceForm
          key={form.key}
          initial={form.initial}
          original={original}
          invoices={invoices}
          contracts={contracts}
          todayIso={todayIso}
          autosaveKey={ownerKey}
          remindEnabled={profile.rules.remindInvoices}
          onToggleRemind={(next) => saveProfile({ ...profile, rules: { ...profile.rules, remindInvoices: next } })}
          onSave={handleSave}
          onCancel={() => {
            setForm(null);
            toTop();
          }}
        />
      ) : selected ? (
        <InvoiceDetail
          invoice={selected}
          contracts={contracts}
          todayIso={todayIso}
          remindEnabled={profile.rules.remindInvoices}
          onBack={() => {
            setSelectedId(null);
            toTop();
          }}
          onEdit={() => openEdit(selected)}
          onAdjust={(input) => adjust(selected, input)}
          onRecordPayment={(amount, date, method) => recordPayment(selected, amount, date, method)}
          onDuplicate={() => duplicate(selected)}
          onDelete={() => setConfirmDelete(selected)}
          onAttach={(file) => void attach(selected, file)}
          onOpenContract={onOpenContract}
          onApproveReminder={(subject, body, deadline, reset) => send.approveReminder(selected, { subject, body, deadline }, reset)}
        />
      ) : (
        <InvoicesList send={send} invoices={invoices} todayIso={todayIso} query={searchQuery} loading={loading} error={error} onOpen={(id) => {
          setSelectedId(id);
          toTop();
        }} onNew={openNew} />
      )}

      <ConfirmDialog
        open={confirmIssue !== null}
        title={t.invoiceForm.issueConfirm.title}
        body={t.invoiceForm.issueConfirm.body}
        confirmLabel={t.invoiceForm.issueConfirm.confirm}
        cancelLabel={t.invoiceForm.issueConfirm.cancel}
        closeAriaLabel={t.invoiceForm.issueConfirm.cancel}
        destructive={false}
        onConfirm={() => {
          const pending = confirmIssue;
          setConfirmIssue(null);
          if (pending) handleSave(pending.payload, 'issue', pending.mail, true);
        }}
        onCancel={() => setConfirmIssue(null)}
      />

      <ConfirmDialog
        open={confirmDelete !== null}
        title={D.deleteTitle}
        body={confirmDelete ? D.deleteBody(confirmDelete.invoiceNumber) : ''}
        confirmLabel={D.deleteConfirm}
        cancelLabel={D.keep}
        closeAriaLabel={D.keep}
        destructive
        onConfirm={() => {
          if (confirmDelete) onDeleteInvoice(confirmDelete.id);
          setConfirmDelete(null);
          setSelectedId(null);
          showToast(D.deleted);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
