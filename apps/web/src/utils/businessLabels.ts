// Human-readable, bilingual labels for business record enums and invoice documents.
// Keep every user-facing status/type string here so Arabic and English never mix.
import type { ContractStatus, ContractType, InvoiceStatus } from '../types/business';

type Bilingual = { en: string; ar: string };

const CONTRACT_STATUS: Record<ContractStatus | 'expiring_soon' | 'ended', Bilingual> = {
  draft: { en: 'Draft', ar: 'مسودة' },
  active: { en: 'Active', ar: 'ساري' },
  under_review: { en: 'Under review', ar: 'قيد المراجعة' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  terminated: { en: 'Terminated', ar: 'منتهٍ' },
  expiring_soon: { en: 'Expiring soon', ar: 'ينتهي قريباً' },
  // Still marked active, but its end date has passed.
  ended: { en: 'Term ended', ar: 'انتهت مدته' },
};

const INVOICE_STATUS: Record<InvoiceStatus, Bilingual> = {
  draft: { en: 'Draft', ar: 'مسودة' },
  pending: { en: 'Unpaid', ar: 'غير مدفوعة' },
  partially_paid: { en: 'Partially paid', ar: 'مدفوعة جزئياً' },
  paid: { en: 'Paid', ar: 'مدفوعة' },
  overdue: { en: 'Overdue', ar: 'متأخرة' },
  cancelled: { en: 'Cancelled', ar: 'ملغاة' },
};

const CONTRACT_TYPE: Record<ContractType, Bilingual> = {
  service: { en: 'Service', ar: 'خدمات' },
  consulting: { en: 'Consulting', ar: 'استشارات' },
  supply: { en: 'Supply', ar: 'توريد' },
  nda: { en: 'NDA', ar: 'عدم إفصاح' },
  employment: { en: 'Employment', ar: 'عمل' },
  partnership: { en: 'Partnership', ar: 'شراكة' },
  other: { en: 'Other', ar: 'أخرى' },
};

const pick = (b: Bilingual | undefined, isAr: boolean, fallback: string) =>
  b ? (isAr ? b.ar : b.en) : fallback;

export const contractStatusLabel = (s: ContractStatus | 'expiring_soon' | 'ended', isAr: boolean) =>
  pick(CONTRACT_STATUS[s], isAr, s);

/** The contract history stores «Contract created (active)»; show it in the screen's language. */
export function contractActivityLabel(action: string, isAr: boolean): string {
  const m = /^Contract (created|updated) \((\w+)\)$/.exec(action);
  if (!m) return action;
  const status = contractStatusLabel(m[2] as ContractStatus, isAr);
  if (isAr) return `${m[1] === 'created' ? 'أُنشئ العقد' : 'عُدّل العقد'} (${status})`;
  return `Contract ${m[1]} (${status})`;
}

export const invoiceStatusLabel = (s: InvoiceStatus, isAr: boolean) =>
  pick(INVOICE_STATUS[s], isAr, s);

export const contractTypeLabel = (s: ContractType, isAr: boolean) =>
  pick(CONTRACT_TYPE[s], isAr, s);

/** Labels used on the invoice preview and the printable invoice. */
export const invoiceDocLabels = (isAr: boolean) =>
  isAr
    ? {
        title: 'فاتورة ضريبية',
        vat: 'الرقم الضريبي',
        billedTo: 'فاتورة إلى',
        issueDate: 'تاريخ الإصدار',
        dueDate: 'تاريخ الاستحقاق',
        status: 'الحالة',
        item: 'البند',
        qty: 'الكمية',
        rate: 'السعر',
        amount: 'المبلغ',
        subtotal: 'المجموع الفرعي',
        discount: 'الخصم',
        vatAmount: 'ضريبة القيمة المضافة',
        total: 'الإجمالي',
        paid: 'المدفوع',
        remaining: 'المتبقي',
        sellerPlaceholder: 'اسم البائع',
        print: 'طباعة / حفظ PDF',
        close: 'إغلاق',
      }
    : {
        title: 'Tax invoice',
        vat: 'VAT no.',
        billedTo: 'Billed to',
        issueDate: 'Issue date',
        dueDate: 'Due date',
        status: 'Status',
        item: 'Item',
        qty: 'Qty',
        rate: 'Rate',
        amount: 'Amount',
        subtotal: 'Subtotal',
        discount: 'Discount',
        vatAmount: 'VAT',
        total: 'Total',
        paid: 'Amount paid',
        remaining: 'Remaining balance',
        sellerPlaceholder: 'Seller name',
        print: 'Print / Save as PDF',
        close: 'Close',
      };
