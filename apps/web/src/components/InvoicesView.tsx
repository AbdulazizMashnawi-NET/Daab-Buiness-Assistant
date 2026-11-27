// Invoices: the list (Figma 05 / M09), details (12 / M14) and the new / edit form (13a, 13b / M15a, M15b).
// This component only holds which screen is showing and talks to the records hook; the screens live in
// src/screens/invoices.
import { CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useDauobActivity } from '../hooks/useDauobActivity';
import { useOnboardingProfile } from '../hooks/useOnboardingProfile';
import { followUpTask, mailtoHref, reminderFor } from '../screens/dauob/dauobModel';
import { InvoiceDetail, type PaymentMethod } from '../screens/invoices/InvoiceDetail';
import { InvoiceForm, type InvoicePayload, type OutgoingMail } from '../screens/invoices/InvoiceForm';
import { InvoicesList } from '../screens/invoices/InvoicesScreens';
import { ACTIVITY, emptyInvoiceForm, invoiceFormFromInvoice, nextInvoiceNumber, type InvoiceFormState } from '../screens/invoices/invoiceFormModel';
import { getTodayIsoDate, type TaskInput } from '../types/task';
import type { Contract, DocumentAttachment, DocumentParty, Invoice, InvoiceStatus } from '../types/business';
import { ConfirmDialog } from './ConfirmDialog';

interface InvoicesViewProps {
  invoices: Invoice[];
  contracts?: Contract[];
  loading?: boolean;
  error?: string | null;
  initialSelectedId?: string | null;
  onSaveInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }) => Invoice;
  onDeleteInvoice: (id: string) => void;
  onOpenContract?: (contractId: string) => void;
  /** Incrementing counter; each change opens the new-invoice form. */
  createRequest?: number;
  onCreateRequestHandled?: () => void;
  /** Top-bar search text; filters by invoice number or client. */
  searchQuery?: string;
  /** Your details as the seller on new invoices. */
  ownerParty?: { name?: string; taxId?: string; email?: string; address?: string };
  /** 'guest' or the Firebase uid: Dauob's rules, its activity log and the form autosave. */
  ownerKey?: string | null;
  /** Adds the follow-up task when a reminder is approved. */
  onCreateTasks?: (tasks: TaskInput[]) => unknown;
  /** True while the details or form screen is showing (the phone shell hides its header and FAB). */
  onSubpageChange?: (open: boolean) => void;
}

type FormState = { key: number; initial: InvoiceFormState; originalId?: string };

export function InvoicesView({
  invoices,
  contracts = [],
  loading = false,
  error = null,
  initialSelectedId = null,
  onSaveInvoice,
  onDeleteInvoice,
  onOpenContract,
  createRequest = 0,
  onCreateRequestHandled,
  searchQuery = '',
  ownerParty = {},
  ownerKey = null,
  onCreateTasks,
  onSubpageChange,
}: InvoicesViewProps) {
  const { t } = useLanguage();
  const D = t.invoiceDetail;
  const F = t.invoiceForm;
  const todayIso = getTodayIsoDate();
  const { profile, save: saveProfile } = useOnboardingProfile(ownerKey);
  const { log } = useDauobActivity(ownerKey);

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

  const openEdit = (inv: Invoice) => {
    setForm({ key: Date.now(), initial: invoiceFormFromInvoice(inv), originalId: inv.id });
    toTop();
  };

  const handleSave = (payload: InvoicePayload, kind: 'draft' | 'issue' | 'amend' | 'save', mail?: OutgoingMail) => {
    const saved = onSaveInvoice(payload);
    setForm(null);
    setSelectedId(saved.id);
    toTop();
    showToast(kind === 'draft' ? F.draftSaved : kind === 'issue' ? F.issued : kind === 'amend' ? F.amended : F.saved);
    // Daab has no mailbox connection: the message opens in the user's own mail app.
    if (mail) window.location.href = mailtoHref(mail.to, mail.subject.replace(/[⁦⁩]/g, ''), mail.body.replace(/[⁦⁩]/g, ''));
  };

  const recordPayment = (inv: Invoice, amount: number, date: string, method: PaymentMethod) => {
    const nextPaid = Math.min(inv.total, Math.round(((inv.amountPaid ?? 0) + amount) * 100) / 100);
    const remaining = Math.max(0, Math.round((inv.total - nextPaid) * 100) / 100);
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
      activityHistory: [],
    });
    setSelectedId(copy.id);
    toTop();
    showToast(D.duplicated);
  };

  const attach = (inv: Invoice, file: File) => {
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
      onSaveInvoice({ ...inv, attachments: [...inv.attachments, att] });
      showToast(D.attached);
    };
    reader.readAsDataURL(file);
  };

  const approveReminder = (inv: Invoice, subject: string, body: string, deadline: string) => {
    onSaveInvoice({
      ...inv,
      activityHistory: [
        { id: `iact_remind_${Date.now()}`, action: ACTIVITY.reminder, actor: 'dauob', timestamp: new Date().toISOString() },
        ...(inv.activityHistory ?? []),
      ],
    });
    const reminder = { ...reminderFor(inv, todayIso, inv.currency), deadline };
    onCreateTasks?.([followUpTask(reminder, t.dauob.card.followUpTask(inv.invoiceNumber, inv.client.name))]);
    log('reminderApproved', inv.client.name);
    window.location.href = mailtoHref(inv.client.email, subject, body);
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
          onRecordPayment={(amount, date, method) => recordPayment(selected, amount, date, method)}
          onDuplicate={() => duplicate(selected)}
          onDelete={() => setConfirmDelete(selected)}
          onAttach={(file) => attach(selected, file)}
          onOpenContract={onOpenContract}
          onApproveReminder={(subject, body, deadline) => approveReminder(selected, subject, body, deadline)}
        />
      ) : (
        <InvoicesList invoices={invoices} todayIso={todayIso} query={searchQuery} loading={loading} error={error} onOpen={(id) => {
          setSelectedId(id);
          toTop();
        }} onNew={openNew} />
      )}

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
