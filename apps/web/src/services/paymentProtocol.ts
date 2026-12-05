// Payment links on invoices: what the browser and Daab's server will exchange. Groundwork only: no
// provider is chosen and none is connected, so no link can be made. When one is, the client pays on
// the provider's own page: Daab never holds money or card details, and a provider's notice never
// marks an invoice paid by itself.

export const PAYMENT_BASE_PATH = '/api/payments';
export const PAYMENT_PATHS = { status: `${PAYMENT_BASE_PATH}/status`, links: `${PAYMENT_BASE_PATH}/links` } as const;

export type PaymentLinkStatus = 'open' | 'paid' | 'cancelled' | 'expired';

export interface PaymentLinkRequest {
  invoiceId: string;
  invoiceNumber: string;
  /** In halalas, as a whole number. */
  halalas: number;
}

export interface PaymentLink {
  /** The provider's own id for the link. */
  id: string;
  invoiceId: string;
  /** The provider's hosted payment page. */
  url: string;
  halalas: number;
  status: PaymentLinkStatus;
  createdAt: string;
}

/** What one provider's adapter has to do. None exists yet. */
export interface PaymentProvider {
  create(request: PaymentLinkRequest): Promise<PaymentLink>;
  /** Asked of the provider itself: a notice sent to Daab is checked against this before it is believed. */
  fetch(id: string): Promise<PaymentLink | null>;
  cancel(id: string): Promise<boolean>;
}

/** A riyal amount in halalas, or null when it is not a payable amount with at most two decimals. */
export function toHalalas(riyals: number): number | null {
  if (!Number.isFinite(riyals) || riyals <= 0) return null;
  const halalas = Math.round(riyals * 100);
  return Number.isSafeInteger(halalas) && halalas > 0 && Math.abs(riyals * 100 - halalas) < 1e-6 ? halalas : null;
}
