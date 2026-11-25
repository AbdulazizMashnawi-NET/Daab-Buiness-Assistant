export interface InvoiceLineInput {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number; // fixed amount discount on line item
  taxRate?: number; // percentage e.g. 15 for 15%
}

export interface CalculatedLineItem extends InvoiceLineInput {
  grossAmount: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  amount: number; // net after discount + tax
}

export interface InvoiceTotalsResult {
  items: CalculatedLineItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  amountPaid: number;
  remainingBalance: number;
  isPaidValid: boolean;
  validationError: string | null;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateInvoiceTotals(
  rawItems: InvoiceLineInput[],
  invoiceDiscount = 0,
  defaultTaxRate = 15,
  rawAmountPaid = 0
): InvoiceTotalsResult {
  let subtotal = 0;
  let lineDiscountTotal = 0;
  let taxTotal = 0;

  const items: CalculatedLineItem[] = rawItems.map((item) => {
    const qty = Math.max(0, Number.isFinite(item.quantity) ? item.quantity : 0);
    const price = Math.max(0, Number.isFinite(item.unitPrice) ? item.unitPrice : 0);
    const gross = round2(qty * price);
    const lineDisc = round2(Math.min(gross, Math.max(0, Number(item.discount ?? 0))));
    const netBeforeTax = round2(Math.max(0, gross - lineDisc));
    const rate = Math.max(0, Math.min(100, Number(item.taxRate ?? defaultTaxRate)));
    const lineTax = round2((netBeforeTax * rate) / 100);
    const lineTotal = round2(netBeforeTax + lineTax);

    subtotal = round2(subtotal + gross);
    lineDiscountTotal = round2(lineDiscountTotal + lineDisc);
    taxTotal = round2(taxTotal + lineTax);

    return {
      ...item,
      quantity: qty,
      unitPrice: price,
      grossAmount: gross,
      discount: lineDisc,
      taxRate: rate,
      taxAmount: lineTax,
      amount: lineTotal,
    };
  });

  const safeInvoiceDiscount = round2(Math.max(0, invoiceDiscount));
  const netAfterLineDiscounts = round2(Math.max(0, subtotal - lineDiscountTotal));
  const clampedInvoiceDiscount = round2(Math.min(netAfterLineDiscounts, safeInvoiceDiscount));
  const discountTotal = round2(lineDiscountTotal + clampedInvoiceDiscount);

  // Scale tax proportionally if an invoice-level discount is applied
  if (clampedInvoiceDiscount > 0 && netAfterLineDiscounts > 0) {
    const ratio = (netAfterLineDiscounts - clampedInvoiceDiscount) / netAfterLineDiscounts;
    taxTotal = round2(taxTotal * ratio);
  }

  const total = round2(Math.max(0, subtotal - discountTotal + taxTotal));
  const safePaid = round2(Math.max(0, Number.isFinite(rawAmountPaid) ? rawAmountPaid : 0));
  const isPaidValid = safePaid <= total;
  const clampedPaid = isPaidValid ? safePaid : total;
  const remainingBalance = round2(Math.max(0, total - clampedPaid));

  return {
    items,
    subtotal,
    discountTotal,
    taxTotal,
    total,
    amountPaid: safePaid,
    remainingBalance,
    isPaidValid,
    validationError: isPaidValid ? null : 'Amount paid cannot exceed total.',
  };
}
