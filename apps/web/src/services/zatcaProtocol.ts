// Sending e-invoices to ZATCA's Fatoora platform (phase two, integration). Groundwork only: nothing is
// signed or sent. The phase-one QR on a tax invoice is utils/zatcaQr.ts.
import { VAT_ID } from '../screens/contracts/contractFormModel';
import type { Invoice } from '../types/business';

export const ZATCA_BASE_PATH = '/api/zatca';
export const ZATCA_PATHS = { status: `${ZATCA_BASE_PATH}/status`, submissions: `${ZATCA_BASE_PATH}/submissions` } as const;

/** ZATCA's test environments. Production is left out until onboarding and signing are built and tried. */
export const ZATCA_ENVIRONMENTS = ['sandbox', 'simulation'] as const;
export type ZatcaEnvironment = (typeof ZATCA_ENVIRONMENTS)[number];
export const isZatcaEnvironment = (value: unknown): value is ZatcaEnvironment => ZATCA_ENVIRONMENTS.includes(value as ZatcaEnvironment);

/** A standard (business) tax invoice is cleared before it reaches the buyer; a simplified one is reported afterwards. */
export type ZatcaFlow = 'clearance' | 'reporting';

export type ZatcaSubmissionStatus = 'pending' | 'cleared' | 'reported' | 'rejected';

export interface ZatcaSubmission {
  invoiceId: string;
  flow: ZatcaFlow;
  status: ZatcaSubmissionStatus;
  /** ISO time. */
  sentAt: string;
  errors?: string[];
}

/** What keeps an invoice from being a candidate at all. */
export type ZatcaGap = 'draft' | 'noVat' | 'sellerName' | 'sellerVatNumber' | 'buyerVatNumber';

/**
 * Which way an invoice would go, or what its record lacks. A buyer with a VAT number is taken as a
 * business; this is a first reading of the record, not ZATCA's full validation.
 */
export function zatcaCandidate(inv: Invoice): { flow: ZatcaFlow } | { gaps: ZatcaGap[] } {
  const gaps: ZatcaGap[] = [];
  const buyer = inv.client.taxId?.trim();
  if (inv.status === 'draft' || inv.status === 'cancelled') gaps.push('draft');
  if (!(inv.taxRate > 0)) gaps.push('noVat');
  if (!inv.vendor.name.trim()) gaps.push('sellerName');
  if (!VAT_ID.test(inv.vendor.taxId?.trim() ?? '')) gaps.push('sellerVatNumber');
  if (buyer && !VAT_ID.test(buyer)) gaps.push('buyerVatNumber');
  return gaps.length ? { gaps } : { flow: buyer ? 'clearance' : 'reporting' };
}
