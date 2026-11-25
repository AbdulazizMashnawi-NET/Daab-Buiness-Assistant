import { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
  Sparkles,
  Printer,
  CheckCircle2,
  X,
  Trash2,
  FileText,
  AlertTriangle,
  History,
  Paperclip,
  Copy,
  Loader2,
} from 'lucide-react';
import { invoiceDocLabels, invoiceStatusLabel } from '../utils/businessLabels';
import { useLanguage } from '../context/LanguageContext';
import { calculateInvoiceTotals } from '../utils/invoiceCalculations';
import type { Contract, DocumentAttachment, Invoice, InvoiceStatus, InvoiceLineItem } from '../types/business';

interface InvoicesViewProps {
  invoices: Invoice[];
  contracts?: Contract[];
  loading?: boolean;
  error?: string | null;
  initialSelectedId?: string | null;
  onSaveInvoice: (
    invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }
  ) => Invoice;
  onDeleteInvoice: (id: string) => void;
  onOpenUploadModal: () => void;
  onOpenContract?: (contractId: string) => void;
  onAskDauob?: (prompt: string) => void;
  /** Incrementing counter; each change opens the new-invoice form. */
  createRequest?: number;
  onCreateRequestHandled?: () => void;
}

export function InvoicesView({
  invoices,
  contracts = [],
  loading = false,
  error = null,
  initialSelectedId = null,
  onSaveInvoice,
  onDeleteInvoice,
  onOpenUploadModal,
  onOpenContract,
  onAskDauob,
  createRequest = 0,
  onCreateRequestHandled,
}: InvoicesViewProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === 'ar';
  const doc = invoiceDocLabels(isAr);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(initialSelectedId);
  useEffect(() => {
    if (initialSelectedId) setSelectedInvoiceId(initialSelectedId);
  }, [initialSelectedId]);

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === selectedInvoiceId) ?? null,
    [invoices, selectedInvoiceId]
  );
  const setSelectedInvoice = (inv: Invoice | null) => setSelectedInvoiceId(inv ? inv.id : null);

  const [isEditing, setIsEditing] = useState(false);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmPaymentAmount, setConfirmPaymentAmount] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit / Create states
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [vendorName, setVendorName] = useState('Daab Technologies Ltd.');
  const [vendorTaxId, setVendorTaxId] = useState('300123456700003');
  const [vendorEmail, setVendorEmail] = useState('billing@daab.ai');
  const [vendorAddress, setVendorAddress] = useState('Digital City, Riyadh, KSA');

  const [clientName, setClientName] = useState('');
  const [clientTaxId, setClientTaxId] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');

  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<InvoiceStatus>('pending');
  const [items, setItems] = useState<InvoiceLineItem[]>([]);
  const [taxRate, setTaxRate] = useState(15);
  const [discount, setDiscount] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [currency, setCurrency] = useState('SAR');
  const [relatedContractId, setRelatedContractId] = useState<string>('');
  const [notes, setNotes] = useState('');

  // Partial payment quick input in detail drawer
  const [paymentInput, setPaymentInput] = useState<number>(0);

  const calcResult = useMemo(
    () => calculateInvoiceTotals(items, discount, taxRate, amountPaid),
    [items, discount, taxRate, amountPaid]
  );
  const subtotal = calcResult.subtotal;
  const discountTotal = calcResult.discountTotal;
  const taxAmount = calcResult.taxTotal;
  const total = calcResult.total;
  const remainingBalance = calcResult.remainingBalance;

  const overviewStats = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    let partiallyPaid = 0;
    let overdue = 0;
    let outstandingBalance = 0;

    for (const inv of invoices) {
      if (inv.status === 'paid') paid += 1;
      else if (inv.status === 'pending') unpaid += 1;
      else if (inv.status === 'partially_paid') partiallyPaid += 1;
      else if (inv.status === 'overdue') overdue += 1;

      if (inv.status !== 'paid' && inv.status !== 'cancelled') {
        const paidVal = inv.amountPaid ?? 0;
        const rem = inv.remainingBalance ?? Math.max(0, inv.total - paidVal);
        outstandingBalance += rem;
      }
    }

    return {
      totalCount: invoices.length,
      paid,
      unpaid,
      partiallyPaid,
      overdue,
      outstandingBalance,
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesNum = inv.invoiceNumber.toLowerCase().includes(q);
        const matchesParty =
          inv.client.name.toLowerCase().includes(q) ||
          inv.vendor.name.toLowerCase().includes(q);
        if (!matchesNum && !matchesParty) return false;
      }
      return true;
    });
  }, [invoices, statusFilter, search]);

  const showToast = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => setFeedbackBanner(null), 4000);
  };

  const suggestNextInvoiceNumber = () => {
    const year = new Date().getFullYear();
    let maxSeq = 0;
    for (const inv of invoices) {
      const m = inv.invoiceNumber.match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `INV-${year}-${nextSeq}`;
  };

  const openNewInvoice = () => {
    setSelectedInvoice(null);
    setFormError(null);
    setInvoiceNumber(suggestNextInvoiceNumber());
    setVendorName('Daab Technologies Ltd.');
    setVendorTaxId('300123456700003');
    setVendorEmail('billing@daab.ai');
    setVendorAddress('Digital City, Riyadh, KSA');
    setClientName('');
    setClientTaxId('');
    setClientEmail('');
    setClientAddress('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setStatus('pending');
    setItems([
      { id: 'item_1', description: isAr ? 'خدمات استشارية' : 'Consulting services', quantity: 1, unitPrice: 10000, amount: 10000 },
    ]);
    setDiscount(0);
    setTaxRate(15);
    setAmountPaid(0);
    setCurrency('SAR');
    setRelatedContractId('');
    setNotes('');
    setIsEditing(true);
  };

  // Open the create form when the workspace header / quick-add menu asks for it.
  const openNewRef = useRef(openNewInvoice);
  openNewRef.current = openNewInvoice;
  useEffect(() => {
    if (!createRequest) return;
    openNewRef.current();
    onCreateRequestHandled?.();
  }, [createRequest, onCreateRequestHandled]);


  const openEditInvoice = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setFormError(null);
    setInvoiceNumber(inv.invoiceNumber);
    setVendorName(inv.vendor.name);
    setVendorTaxId(inv.vendor.taxId || '');
    setVendorEmail(inv.vendor.email || '');
    setVendorAddress(inv.vendor.address || '');
    setClientName(inv.client.name);
    setClientTaxId(inv.client.taxId || '');
    setClientEmail(inv.client.email || '');
    setClientAddress(inv.client.address || '');
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate);
    setStatus(inv.status);
    setItems(inv.items);
    setDiscount(inv.discount);
    setTaxRate(inv.taxRate);
    setAmountPaid(inv.amountPaid ?? (inv.status === 'paid' ? inv.total : 0));
    setCurrency(inv.currency || 'SAR');
    setRelatedContractId(inv.relatedContractId || '');
    setNotes(inv.notes || '');
    setIsEditing(true);
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      { id: `item_${Date.now()}`, description: '', quantity: 1, unitPrice: 0, amount: 0 },
    ]);
  };

  const handleUpdateItem = (index: number, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const updated = { ...item, ...patch };
        updated.amount = Number(updated.quantity || 0) * Number(updated.unitPrice || 0);
        return updated;
      })
    );
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveInvoice = (targetStatus?: InvoiceStatus) => {
    setFormError(null);
    if (!invoiceNumber.trim() || !clientName.trim() || !vendorName.trim()) {
      setFormError(isAr ? 'يرجى إدخال رقم الفاتورة واسم البائع والعميل.' : 'Invoice number, seller name, and customer name are required.');
      return;
    }
    if (items.length === 0) {
      setFormError(isAr ? 'يرجى إضافة بند واحد على الأقل.' : 'Please add at least one line item.');
      return;
    }
    if (!calcResult.isPaidValid) {
      setFormError(isAr ? 'لا يمكن أن يتجاوز المبلغ المدفوع إجمالي الفاتورة.' : calcResult.validationError || 'Amount paid cannot exceed total.');
      return;
    }

    let resolvedStatus = targetStatus ?? status;
    if (!targetStatus) {
      if (amountPaid >= total && total > 0) resolvedStatus = 'paid';
      else if (amountPaid > 0 && amountPaid < total) resolvedStatus = 'partially_paid';
    }

    const saved = onSaveInvoice({
      ...(selectedInvoice ? { id: selectedInvoice.id } : {}),
      invoiceNumber: invoiceNumber.trim(),
      status: resolvedStatus,
      vendor: {
        name: vendorName.trim(),
        role: 'vendor',
        taxId: vendorTaxId.trim() || undefined,
        email: vendorEmail.trim() || undefined,
        address: vendorAddress.trim() || undefined,
      },
      client: {
        name: clientName.trim(),
        role: 'client',
        taxId: clientTaxId.trim() || undefined,
        email: clientEmail.trim() || undefined,
        address: clientAddress.trim() || undefined,
      },
      issueDate,
      dueDate,
      items: calcResult.items,
      subtotal,
      discount: discountTotal,
      taxRate,
      taxAmount,
      total,
      amountPaid,
      remainingBalance,
      currency: currency.trim() || 'SAR',
      paymentHistory: selectedInvoice ? selectedInvoice.paymentHistory : [],
      relatedContractId: relatedContractId || null,
      attachments: selectedInvoice ? selectedInvoice.attachments : [],
      notes: notes.trim() || undefined,
    });

    setIsEditing(false);
    setSelectedInvoice(saved);
    showToast(
      resolvedStatus === 'draft'
        ? isAr ? 'تم حفظ الفاتورة كمسودة' : 'Invoice saved as draft.'
        : isAr ? 'تم حفظ الفاتورة بنجاح' : 'Invoice saved.'
    );
  };

  const handleDuplicateInvoice = (inv: Invoice) => {
    const dup = onSaveInvoice({
      ...inv,
      id: undefined,
      invoiceNumber: suggestNextInvoiceNumber(),
      status: 'draft',
      amountPaid: 0,
      remainingBalance: inv.total,
      paymentHistory: [],
      activityHistory: undefined,
    });
    setSelectedInvoice(dup);
    showToast(isAr ? 'تم نسخ الفاتورة كمسودة جديدة' : 'Invoice duplicated as new draft.');
  };

  const handleRecordPayment = (amountToPay: number) => {
    if (!selectedInvoice || amountToPay <= 0) return;
    const prevPaid = selectedInvoice.amountPaid ?? 0;
    const nextPaid = Math.min(selectedInvoice.total, prevPaid + amountToPay);
    const nextRemaining = Math.max(0, selectedInvoice.total - nextPaid);
    const nextStatus: InvoiceStatus = nextRemaining === 0 ? 'paid' : 'partially_paid';

    const updated = onSaveInvoice({
      ...selectedInvoice,
      status: nextStatus,
      amountPaid: nextPaid,
      remainingBalance: nextRemaining,
      paymentHistory: [
        ...selectedInvoice.paymentHistory,
        {
          id: `pay_${Date.now()}`,
          amount: amountToPay,
          date: new Date().toISOString().slice(0, 10),
          method: 'Bank Transfer',
        },
      ],
    });
    setSelectedInvoice(updated);
    setPaymentInput(0);
    showToast(isAr ? 'تم تسجيل الدفعة بنجاح' : 'Payment recorded.');
  };

  const handleAttachFileToInvoice = (file: File) => {
    if (!selectedInvoice) return;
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
      const updated = onSaveInvoice({
        ...selectedInvoice,
        attachments: [...selectedInvoice.attachments, att],
      });
      setSelectedInvoice(updated);
      showToast(isAr ? 'تم إرفاق الملف بالفاتورة' : 'Attachment added to invoice.');
    };
    reader.readAsDataURL(file);
  };

  const getStatusBadge = (st: InvoiceStatus) => {
    switch (st) {
      case 'paid':
        return 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30';
      case 'partially_paid':
        return 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/30';
      case 'pending':
        return 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30';
      case 'overdue':
        return 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30';
      case 'draft':
        return 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/30';
      case 'cancelled':
        return 'text-gray-500 bg-gray-500/10 border-gray-500/30';
    }
  };

  return (
    <div className="space-y-6">
      {feedbackBanner && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{feedbackBanner}</span>
          </span>
          <button type="button" onClick={() => setFeedbackBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">{t.business.invoices.title}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.business.invoices.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="daab-focus-ring px-3.5 py-2 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2 transition-colors min-h-[40px]"
          >
            <Upload className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{t.business.importDocument}</span>
          </button>

          <button
            type="button"
            onClick={openNewInvoice}
            className="daab-focus-ring px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-2 transition-colors min-h-[40px]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t.business.invoices.newInvoice}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{t.loadingWorkspace}</span>
        </div>
      )}

      {/* Invoice Overview Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button type="button" onClick={() => setStatusFilter('all')} className="text-start p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]">
          <p className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{isAr ? 'إجمالي الفواتير' : 'Total Invoices'}</p>
          <p className="text-lg font-bold font-mono text-[var(--text-primary)] mt-1">{overviewStats.totalCount}</p>
        </button>

        <button type="button" onClick={() => setStatusFilter('paid')} className="text-start p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-emerald-500/40">
          <p className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{isAr ? 'المدفوعة' : 'Paid'}</p>
          <p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">{overviewStats.paid}</p>
        </button>

        <button type="button" onClick={() => setStatusFilter('pending')} className="text-start p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-amber-500/40">
          <p className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{isAr ? 'غير المدفوعة' : 'Unpaid'}</p>
          <p className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400 mt-1">{overviewStats.unpaid}</p>
        </button>

        <button type="button" onClick={() => setStatusFilter('partially_paid')} className="text-start p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-sky-500/40">
          <p className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{isAr ? 'مدفوعة جزئياً' : 'Partially Paid'}</p>
          <p className="text-lg font-bold font-mono text-sky-600 dark:text-sky-400 mt-1">{overviewStats.partiallyPaid}</p>
        </button>

        <button type="button" onClick={() => setStatusFilter('overdue')} className="text-start p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-rose-500/40">
          <p className="text-[0.6875rem] font-medium text-[var(--text-muted)]">{isAr ? 'المتأخرة' : 'Overdue'}</p>
          <p className="text-lg font-bold font-mono text-rose-600 dark:text-rose-400 mt-1">{overviewStats.overdue}</p>
        </button>

        <div className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[0.6875rem] font-medium text-[var(--text-muted)] truncate">{isAr ? 'الرصيد المستحق' : 'Outstanding'}</p>
            <p className="text-base font-bold font-mono text-[var(--accent-text)] mt-1 truncate">
              {overviewStats.outstandingBalance.toLocaleString()} SAR
            </p>
          </div>
          {onAskDauob && overviewStats.overdue > 0 && (
            <button
              type="button"
              onClick={() => onAskDauob(isAr ? 'ابحث عن الفواتير المتأخرة واقترح خطة متابعة التحصيل' : 'Find overdue invoices and suggest follow-up actions')}
              title={isAr ? 'اسأل دؤوب عن المتأخرات' : 'Ask Dauob about overdue'}
              className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'بحث برقم الفاتورة أو العميل...' : 'Search invoice number or customer...'}
            className="w-full ps-9 pe-3 py-1.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
          {(['all', 'pending', 'partially_paid', 'paid', 'overdue', 'draft'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              {st === 'all' ? (isAr ? 'الكل' : 'All') : invoiceStatusLabel(st, isAr)}
            </button>
          ))}
        </div>
      </div>

      {/* Invoices Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredInvoices.map((inv) => {
          const paidVal = inv.amountPaid ?? (inv.status === 'paid' ? inv.total : 0);
          const remVal = inv.remainingBalance ?? Math.max(0, inv.total - paidVal);
          return (
            <div
              key={inv.id}
              onClick={() => setSelectedInvoice(inv)}
              className={`p-4 rounded-2xl bg-[var(--bg-surface)] border transition-all cursor-pointer hover:shadow-md flex flex-col justify-between ${
                selectedInvoice?.id === inv.id
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20'
                  : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-bold border ${getStatusBadge(inv.status)} uppercase`}>
                      {invoiceStatusLabel(inv.status, isAr)}
                    </span>
                    {inv.isImported && (
                      <span className="px-1.5 py-0.5 rounded text-[0.625rem] font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/30">
                        {t.business.importedBadge}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                    {inv.total.toLocaleString()} {inv.currency}
                  </span>
                </div>

                <div>
                  <p className="font-mono text-xs font-semibold text-[var(--accent-text)]">{inv.invoiceNumber}</p>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{inv.client.name}</h3>
                </div>

                <div className="text-xs text-[var(--text-muted)] space-y-0.5">
                  <p>{inv.items.length} {isAr ? 'بنود' : 'items'} · VAT {inv.taxRate}%</p>
                  <p className="font-mono text-[0.6875rem]">
                    {isAr ? 'الاستحقاق:' : 'Due:'} {inv.dueDate}
                    {remVal > 0 && inv.status !== 'draft' ? ` · ${isAr ? 'المتبقي:' : 'Bal:'} ${remVal.toLocaleString()}` : ''}
                  </p>
                </div>
              </div>

              <div className="pt-3 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-[0.6875rem] text-[var(--text-muted)] font-mono">
                <span>{isAr ? 'الإصدار:' : 'Issued:'} {inv.issueDate}</span>
                {inv.relatedContractId && <span className="text-[var(--accent-text)]">{isAr ? 'مرتبطة بعقد' : 'Linked Contract'}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {filteredInvoices.length === 0 && (
        <div className="py-12 text-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl">
          <FileSpreadsheet className="w-10 h-10 mx-auto text-[var(--text-muted)] mb-2" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {isAr ? 'لا توجد فواتير مطابقة' : 'No invoices found'}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isAr ? 'أنشئ فاتورة جديدة أو استورد فاتورة حالية' : 'Create a new invoice or import an existing document.'}
          </p>
        </div>
      )}

      {/* Invoice Detail Drawer */}
      {selectedInvoice && !isEditing && (
        <div className="fixed inset-y-0 end-0 z-40 w-full max-w-xl bg-[var(--bg-surface)] border-s border-[var(--border-subtle)] shadow-2xl p-6 overflow-y-auto space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <span className={`px-2.5 py-1 rounded-md text-xs font-bold border ${getStatusBadge(selectedInvoice.status)} uppercase`}>
              {invoiceStatusLabel(selectedInvoice.status, isAr)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowPdfPreview(true)}
                className="px-3 py-1 text-xs font-medium rounded-lg bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isAr ? 'معاينة / PDF' : 'PDF Preview'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDuplicateInvoice(selectedInvoice)}
                title={t.business.invoices.duplicate}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-text)] rounded-lg hover:bg-[var(--bg-surface-alt)]"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openEditInvoice(selectedInvoice)}
                className="px-3 py-1 text-xs font-medium rounded-lg bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)]"
              >
                {isAr ? 'تعديل' : 'Edit'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedInvoice.id)}
                title={isAr ? 'حذف الفاتورة' : 'Delete Invoice'}
                className="p-1.5 text-[var(--text-muted)] hover:text-rose-500 rounded-lg hover:bg-rose-500/10"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="p-1 hover:text-red-500 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div>
            <span className="font-mono text-xs text-[var(--text-muted)]">{selectedInvoice.invoiceNumber}</span>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">{selectedInvoice.client.name}</h2>
            <p className="text-xl font-mono font-bold text-[var(--accent-text)] mt-1">
              {selectedInvoice.total.toLocaleString()} {selectedInvoice.currency}
            </p>
          </div>

          {/* Seller & Customer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-alt)] text-xs">
            <div>
              <span className="font-semibold text-[var(--text-secondary)] block">{isAr ? 'البائع:' : 'Seller:'}</span>
              <p className="font-bold text-[var(--text-primary)] mt-0.5">{selectedInvoice.vendor.name}</p>
              {selectedInvoice.vendor.taxId && <p className="font-mono text-[0.6875rem] text-[var(--text-muted)]">{doc.vat}: {selectedInvoice.vendor.taxId}</p>}
              {selectedInvoice.vendor.address && <p className="text-[0.6875rem] text-[var(--text-muted)]">{selectedInvoice.vendor.address}</p>}
            </div>
            <div>
              <span className="font-semibold text-[var(--text-secondary)] block">{isAr ? 'العميل:' : 'Customer:'}</span>
              <p className="font-bold text-[var(--text-primary)] mt-0.5">{selectedInvoice.client.name}</p>
              {selectedInvoice.client.taxId && <p className="font-mono text-[0.6875rem] text-[var(--text-muted)]">{doc.vat}: {selectedInvoice.client.taxId}</p>}
              {selectedInvoice.client.address && <p className="text-[0.6875rem] text-[var(--text-muted)]">{selectedInvoice.client.address}</p>}
            </div>
          </div>

          {/* Contextual Dauob Prompt Action */}
          {onAskDauob && (
            <button
              type="button"
              onClick={() =>
                onAskDauob(
                  isAr
                    ? `قارن الفاتورة "${selectedInvoice.invoiceNumber}" بالعقد المرتبط وتأكد من صحة المبالغ`
                    : `Compare invoice "${selectedInvoice.invoiceNumber}" with its contract and verify amounts`
                )
              }
              className="w-full py-2.5 px-3.5 rounded-xl bg-[var(--accent)]/10 hover:bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center gap-2 text-xs font-semibold text-[var(--accent-text)]"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isAr ? 'اطلب من "دؤوب" التحقق ومقارنة الفاتورة بالعقد' : 'Ask Dauob to compare invoice against contract'}</span>
            </button>
          )}

          {/* Line items table */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-[var(--text-primary)] block">{isAr ? 'بنود الفاتورة' : 'Line Items'}</span>
            <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden text-xs">
              <table className="w-full text-start">
                <thead className="bg-[var(--bg-surface-alt)] text-[var(--text-muted)] font-medium">
                  <tr>
                    <th className="p-2.5 text-start">{isAr ? 'البند' : 'Description'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'الكمية' : 'Qty'}</th>
                    <th className="p-2.5 text-end">{isAr ? 'السعر' : 'Price'}</th>
                    <th className="p-2.5 text-end">{isAr ? 'المجموع' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {selectedInvoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="p-2.5 font-medium">{it.description}</td>
                      <td className="p-2.5 text-center font-mono">{it.quantity}</td>
                      <td className="p-2.5 text-end font-mono">{it.unitPrice.toLocaleString()}</td>
                      <td className="p-2.5 text-end font-mono font-bold">{it.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial breakdown */}
            {(() => {
              const paidVal = selectedInvoice.amountPaid ?? (selectedInvoice.status === 'paid' ? selectedInvoice.total : 0);
              const remVal = selectedInvoice.remainingBalance ?? Math.max(0, selectedInvoice.total - paidVal);
              return (
                <div className="p-3.5 rounded-xl bg-[var(--bg-surface-alt)] space-y-1.5 text-xs font-mono">
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>{isAr ? 'المجموع الفرعي:' : 'Subtotal:'}</span>
                    <span>{selectedInvoice.subtotal.toLocaleString()} {selectedInvoice.currency}</span>
                  </div>
                  {selectedInvoice.discount > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>{isAr ? 'الخصم:' : 'Discount:'}</span>
                      <span>-{selectedInvoice.discount.toLocaleString()} {selectedInvoice.currency}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>{isAr ? `ضريبة القيمة المضافة (${selectedInvoice.taxRate}%):` : `VAT (${selectedInvoice.taxRate}%):`}</span>
                    <span>{selectedInvoice.taxAmount.toLocaleString()} {selectedInvoice.currency}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[var(--text-primary)] pt-1 border-t border-[var(--border-subtle)]">
                    <span>{isAr ? 'الإجمالي:' : 'Total:'}</span>
                    <span>{selectedInvoice.total.toLocaleString()} {selectedInvoice.currency}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>{isAr ? 'المبلغ المدفوع:' : 'Amount Paid:'}</span>
                    <span>{paidVal.toLocaleString()} {selectedInvoice.currency}</span>
                  </div>
                  <div className="flex justify-between font-bold text-rose-600 dark:text-rose-400">
                    <span>{isAr ? 'الرصيد المتبقي:' : 'Remaining Balance:'}</span>
                    <span>{remVal.toLocaleString()} {selectedInvoice.currency}</span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Record Partial / Full Payment */}
          {selectedInvoice.status !== 'paid' && selectedInvoice.status !== 'cancelled' && (() => {
            const paidVal = selectedInvoice.amountPaid ?? 0;
            const remVal = selectedInvoice.remainingBalance ?? Math.max(0, selectedInvoice.total - paidVal);
            return (
              <div className="p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] space-y-2.5">
                <span className="text-xs font-bold block">{isAr ? 'تسجيل دفعة مالية' : 'Record Payment'}</span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={remVal}
                    value={paymentInput || ''}
                    onChange={(e) => setPaymentInput(Number(e.target.value))}
                    placeholder={isAr ? `المبلغ (المتبقي ${remVal})` : `Amount (max ${remVal})`}
                    className="flex-1 px-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl font-mono outline-none"
                  />
                  <button
                    type="button"
                    disabled={!paymentInput || paymentInput <= 0 || paymentInput > remVal}
                    onClick={() => setConfirmPaymentAmount(paymentInput)}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-40"
                  >
                    {isAr ? 'تسجيل دفعة' : 'Add Payment'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmPaymentAmount(remVal)}
                  className="w-full py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isAr ? 'سداد كامل الرصيد المتبقي' : 'Pay Full Remaining Balance'}</span>
                </button>
              </div>
            );
          })()}

          {/* Related Contract */}
          {selectedInvoice.relatedContractId && (() => {
            const linkedContract = contracts.find((c) => c.id === selectedInvoice.relatedContractId);
            return (
              <button
                type="button"
                onClick={() => onOpenContract?.(selectedInvoice.relatedContractId!)}
                className="w-full text-start p-3 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs space-y-1 transition-colors"
              >
                <span className="font-semibold text-[var(--text-secondary)] block">
                  {isAr ? 'العقد المرتبط:' : 'Related Contract:'}
                </span>
                <p className="font-medium text-[var(--accent-text)]">
                  {linkedContract ? linkedContract.title : selectedInvoice.relatedContractId}
                </p>
              </button>
            );
          })()}

          {/* Payment History */}
          {selectedInvoice.paymentHistory.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-[var(--text-primary)] block">
                {isAr ? 'سجل المدفوعات' : 'Payment History'}
              </span>
              <div className="space-y-1.5">
                {selectedInvoice.paymentHistory.map((pay) => (
                  <div
                    key={pay.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{pay.method}</p>
                      <p className="text-[0.6875rem] font-mono text-[var(--text-muted)]">{pay.date}</p>
                    </div>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      +{pay.amount.toLocaleString()} {selectedInvoice.currency}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Attachments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                <span>{isAr ? `المرفقات (${selectedInvoice.attachments.length})` : `Attachments (${selectedInvoice.attachments.length})`}</span>
              </span>
              <label className="text-[0.6875rem] font-semibold text-[var(--accent-text)] cursor-pointer hover:underline">
                + {isAr ? 'إرفاق ملف' : 'Attach File'}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleAttachFileToInvoice(e.target.files[0])}
                />
              </label>
            </div>
            {selectedInvoice.attachments.map((att) => (
              <div
                key={att.id}
                className="p-2.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span className="truncate font-medium">{att.name}</span>
                </div>
                {att.dataUrl && (
                  <a
                    href={att.dataUrl}
                    download={att.name}
                    className="text-[0.6875rem] font-semibold text-[var(--accent-text)] hover:underline shrink-0"
                  >
                    {isAr ? 'تحميل' : 'Download'}
                  </a>
                )}
              </div>
            ))}
          </div>

          {/* Activity History */}
          {selectedInvoice.activityHistory && selectedInvoice.activityHistory.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>{isAr ? 'سجل النشاط' : 'Activity History'}</span>
              </span>
              <div className="space-y-1.5">
                {selectedInvoice.activityHistory.map((act) => (
                  <div key={act.id} className="p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{act.action}</p>
                      <p className="text-[0.6875rem] text-[var(--text-muted)]">{act.actor}</p>
                    </div>
                    <span className="font-mono text-[0.625rem] text-[var(--text-muted)] shrink-0">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Dialog for Recording Payment */}
      {confirmPaymentAmount !== null && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmPaymentAmount(null)} />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{t.business.invoices.paymentConfirmTitle}</h3>
            <p className="text-xs text-[var(--text-muted)]">
              {isAr
                ? `تأكيد تسجيل دفعة بقيمة ${confirmPaymentAmount.toLocaleString()} ${selectedInvoice.currency} للفاتورة ${selectedInvoice.invoiceNumber}؟`
                : `Record payment of ${confirmPaymentAmount.toLocaleString()} ${selectedInvoice.currency} for invoice ${selectedInvoice.invoiceNumber}?`}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmPaymentAmount(null)} className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]">
                {t.header.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRecordPayment(confirmPaymentAmount);
                  setConfirmPaymentAmount(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-emerald-600 text-white"
              >
                {isAr ? 'تأكيد السداد' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Deleting Invoice */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setConfirmDeleteId(null)} />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-bold">{isAr ? 'تأكيد حذف الفاتورة' : 'Confirm Invoice Deletion'}</h3>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {isAr ? 'هل أنت متأكد من حذف هذه الفاتورة نهائياً؟' : 'Are you sure you want to permanently delete this invoice?'}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteInvoice(confirmDeleteId);
                  if (selectedInvoice?.id === confirmDeleteId) setSelectedInvoice(null);
                  setConfirmDeleteId(null);
                  showToast(isAr ? 'تم حذف الفاتورة' : 'Invoice deleted.');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-rose-600 text-white"
              >
                {isAr ? 'حذف' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Create / Edit Modal with Live Invoice Preview */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setIsEditing(false)} />
          <div className="relative z-10 w-full max-w-5xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {selectedInvoice ? (isAr ? 'تعديل الفاتورة' : 'Edit Invoice') : (isAr ? 'إنشاء فاتورة جديدة' : 'Create New Invoice')}
              </h2>
              <button type="button" onClick={() => setIsEditing(false)} className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-alt)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: Interactive Form */}
              <div className="space-y-4 text-xs">
                {formError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-medium">
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'رقم الفاتورة *' : 'Invoice Number *'}</label>
                    <input type="text" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl font-mono text-sm outline-none" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'الحالة' : 'Status'}</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as InvoiceStatus)} className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-xs outline-none">
                      {(['draft', 'pending', 'partially_paid', 'paid', 'overdue'] as const).map((st) => (
                        <option key={st} value={st}>{invoiceStatusLabel(st, isAr)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Seller Details */}
                <div className="p-3 rounded-xl bg-[var(--bg-surface-alt)] space-y-2">
                  <span className="font-bold text-[var(--text-primary)] block">{isAr ? 'بيانات البائع' : 'Seller Details'}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" placeholder={isAr ? 'اسم البائع *' : 'Seller Name *'} value={vendorName} onChange={(e) => setVendorName(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <input type="text" placeholder={isAr ? 'الرقم الضريبي' : 'Tax / VAT ID'} value={vendorTaxId} onChange={(e) => setVendorTaxId(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                    <input type="email" placeholder={isAr ? 'البريد الإلكتروني' : 'Email'} value={vendorEmail} onChange={(e) => setVendorEmail(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <input type="text" placeholder={isAr ? 'العنوان' : 'Address'} value={vendorAddress} onChange={(e) => setVendorAddress(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                  </div>
                </div>

                {/* Customer Details */}
                <div className="p-3 rounded-xl bg-[var(--bg-surface-alt)] space-y-2">
                  <span className="font-bold text-[var(--text-primary)] block">{isAr ? 'بيانات العميل' : 'Customer Details'}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" placeholder={isAr ? 'اسم العميل *' : 'Customer Name *'} value={clientName} onChange={(e) => setClientName(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <input type="text" placeholder={isAr ? 'الرقم الضريبي' : 'Tax / VAT ID'} value={clientTaxId} onChange={(e) => setClientTaxId(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                    <input type="email" placeholder={isAr ? 'البريد الإلكتروني' : 'Email'} value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                    <input type="text" placeholder={isAr ? 'العنوان' : 'Address'} value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                  </div>
                </div>

                {/* Dates, Currency & Contract */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'تاريخ الإصدار' : 'Issue Date'}</label>
                    <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'تاريخ الاستحقاق' : 'Due Date'}</label>
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'العملة' : 'Currency'}</label>
                    <input type="text" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'العقد' : 'Contract'}</label>
                    <select value={relatedContractId} onChange={(e) => setRelatedContractId(e.target.value)} className="w-full px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg">
                      <option value="">{isAr ? 'بدون' : 'None'}</option>
                      {contracts.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Line Items */}
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--text-primary)]">{isAr ? 'بنود الفاتورة' : 'Line Items'}</span>
                    <button type="button" onClick={handleAddItem} className="px-2.5 py-1 text-[0.6875rem] font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]">
                      + {isAr ? 'إضافة بند' : 'Add Item'}
                    </button>
                  </div>

                  {items.map((it, idx) => (
                    <div key={it.id} className="flex items-center gap-2">
                      <input type="text" placeholder={isAr ? 'وصف المنتج/الخدمة' : 'Product / service'} value={it.description} onChange={(e) => handleUpdateItem(idx, { description: e.target.value })} className="flex-1 px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs" />
                      <input type="number" min={1} placeholder={doc.qty} value={it.quantity} onChange={(e) => handleUpdateItem(idx, { quantity: Number(e.target.value) })} className="w-16 px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs font-mono text-center" />
                      <input type="number" min={0} placeholder="Price" value={it.unitPrice} onChange={(e) => handleUpdateItem(idx, { unitPrice: Number(e.target.value) })} className="w-24 px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs font-mono text-end" />
                      <button type="button" onClick={() => handleRemoveItem(idx)} className="p-1 hover:text-red-500">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Discount, VAT, Amount Paid */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'الخصم' : 'Discount'}</label>
                    <input type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'الضريبة (%)' : 'VAT (%)'}</label>
                    <input type="number" min={0} max={100} value={taxRate} onChange={(e) => setTaxRate(Number(e.target.value))} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'المبلغ المدفوع' : 'Amount Paid'}</label>
                    <input type="number" min={0} max={total} value={amountPaid} onChange={(e) => setAmountPaid(Number(e.target.value))} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg font-mono" />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[var(--text-secondary)] block mb-1">{isAr ? 'ملاحظات' : 'Notes'}</label>
                  <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg" />
                </div>
              </div>

              {/* Right Column: Live Invoice Preview */}
              <div className="rounded-2xl bg-white text-slate-900 border border-slate-200 p-6 space-y-5 shadow-inner flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex justify-between items-start border-b border-slate-200 pb-3">
                    <div>
                      <span className="text-[0.625rem] font-bold uppercase tracking-wider text-amber-600">{isAr ? 'معاينة حية' : 'LIVE PREVIEW'}</span>
                      <h3 className="text-lg font-bold text-slate-900">{doc.title}</h3>
                      <p className="font-mono text-xs text-slate-500">{invoiceNumber || 'INV-XXXX'}</p>
                    </div>
                    <div className="text-end text-xs">
                      <p className="font-bold text-slate-900">{vendorName || doc.sellerPlaceholder}</p>
                      {vendorTaxId && <p className="font-mono text-[0.6875rem] text-slate-500">{doc.vat}: {vendorTaxId}</p>}
                      {vendorAddress && <p className="text-[0.6875rem] text-slate-500">{vendorAddress}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[0.6875rem] font-semibold text-slate-500 block">{isAr ? 'فاتورة إلى:' : 'Billed To:'}</span>
                      <p className="font-bold text-slate-900">{clientName || (isAr ? 'اسم العميل' : 'Customer Name')}</p>
                      {clientTaxId && <p className="font-mono text-[0.6875rem] text-slate-500">{doc.vat}: {clientTaxId}</p>}
                      {clientAddress && <p className="text-[0.6875rem] text-slate-500">{clientAddress}</p>}
                    </div>
                    <div className="text-end font-mono text-[0.6875rem] space-y-0.5 text-slate-600">
                      <p>{doc.issueDate}: {issueDate || '—'}</p>
                      <p>{doc.dueDate}: {dueDate || '—'}</p>
                    </div>
                  </div>

                  <table className="w-full text-xs border-t border-b border-slate-200">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <th className="p-2 text-start">{doc.item}</th>
                        <th className="p-2 text-center">{doc.qty}</th>
                        <th className="p-2 text-end">{doc.rate}</th>
                        <th className="p-2 text-end">{doc.amount}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((it) => (
                        <tr key={it.id}>
                          <td className="p-2">{it.description || '—'}</td>
                          <td className="p-2 text-center font-mono">{it.quantity}</td>
                          <td className="p-2 text-end font-mono">{it.unitPrice.toLocaleString()}</td>
                          <td className="p-2 text-end font-mono font-semibold">{it.amount.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-3">
                  <div className="flex justify-between text-slate-500"><span>{doc.subtotal}:</span><span>{subtotal.toLocaleString()} {currency}</span></div>
                  {discountTotal > 0 && <div className="flex justify-between text-emerald-600"><span>{doc.discount}:</span><span>-{discountTotal.toLocaleString()} {currency}</span></div>}
                  <div className="flex justify-between text-slate-500"><span>{doc.vatAmount} ({taxRate}%):</span><span>{taxAmount.toLocaleString()} {currency}</span></div>
                  <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200"><span>{doc.total}:</span><span>{total.toLocaleString()} {currency}</span></div>
                  <div className="flex justify-between text-emerald-600"><span>{doc.paid}:</span><span>{amountPaid.toLocaleString()} {currency}</span></div>
                  <div className="flex justify-between font-bold text-rose-600"><span>{doc.remaining}:</span><span>{remainingBalance.toLocaleString()} {currency}</span></div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]/50 flex flex-wrap items-center justify-end gap-2.5 text-xs">
              <button type="button" onClick={() => setIsEditing(false)} className="px-4 py-2 font-medium rounded-xl hover:bg-[var(--bg-surface-hover)]">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="button" onClick={() => handleSaveInvoice('draft')} className="px-4 py-2 font-semibold rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]">
                {isAr ? 'حفظ كمسودة' : 'Save as Draft'}
              </button>
              <button type="button" onClick={() => handleSaveInvoice()} className="px-5 py-2 font-semibold rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)]">
                {isAr ? 'حفظ وإصدار الفاتورة' : 'Save Invoice'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Export & Print Preview Interface */}
      {showPdfPreview && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75" onClick={() => setShowPdfPreview(false)} />
          <div className="relative z-10 w-full max-w-2xl bg-white text-slate-900 rounded-2xl shadow-2xl p-8 space-y-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-start border-b pb-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{doc.title}</h2>
                <p className="font-mono text-sm text-slate-500">{selectedInvoice.invoiceNumber}</p>
              </div>
              <div className="text-end">
                <span className="font-bold text-lg text-amber-600">{selectedInvoice.vendor.name}</span>
                {selectedInvoice.vendor.taxId && <p className="text-xs text-slate-500">{doc.vat}: {selectedInvoice.vendor.taxId}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="font-bold text-slate-600 block">{doc.billedTo}:</span>
                <p className="font-bold text-sm text-slate-900">{selectedInvoice.client.name}</p>
                {selectedInvoice.client.address && <p className="text-slate-500">{selectedInvoice.client.address}</p>}
                {selectedInvoice.client.taxId && <p className="font-mono text-slate-500">{doc.vat}: {selectedInvoice.client.taxId}</p>}
              </div>
              <div className="text-end font-mono space-y-1">
                <p><span className="text-slate-500">{doc.issueDate}:</span> {selectedInvoice.issueDate}</p>
                <p><span className="text-slate-500">{doc.dueDate}:</span> {selectedInvoice.dueDate}</p>
                <p><span className="text-slate-500">{doc.status}:</span> {invoiceStatusLabel(selectedInvoice.status, isAr)}</p>
              </div>
            </div>

            <table className="w-full text-xs text-start border-t border-b">
              <thead>
                <tr className="border-b bg-slate-50 font-bold">
                  <th className="p-2 text-start">{doc.item}</th>
                  <th className="p-2 text-center">{doc.qty}</th>
                  <th className="p-2 text-end">{doc.rate}</th>
                  <th className="p-2 text-end">{doc.amount}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {selectedInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2 font-medium">{it.description}</td>
                    <td className="p-2 text-center font-mono">{it.quantity}</td>
                    <td className="p-2 text-end font-mono">{it.unitPrice.toLocaleString()}</td>
                    <td className="p-2 text-end font-mono font-bold">{it.amount.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end text-xs font-mono">
              <div className="w-64 space-y-1">
                <div className="flex justify-between"><span>{doc.subtotal}:</span><span>{selectedInvoice.subtotal.toLocaleString()} {selectedInvoice.currency}</span></div>
                {selectedInvoice.discount > 0 && <div className="flex justify-between text-emerald-600"><span>{doc.discount}:</span><span>-{selectedInvoice.discount.toLocaleString()} {selectedInvoice.currency}</span></div>}
                <div className="flex justify-between"><span>{doc.vatAmount} ({selectedInvoice.taxRate}%):</span><span>{selectedInvoice.taxAmount.toLocaleString()} {selectedInvoice.currency}</span></div>
                <div className="flex justify-between font-bold text-base border-t pt-1"><span>{doc.total}:</span><span>{selectedInvoice.total.toLocaleString()} {selectedInvoice.currency}</span></div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>{doc.print}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPdfPreview(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
              >
                {doc.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
