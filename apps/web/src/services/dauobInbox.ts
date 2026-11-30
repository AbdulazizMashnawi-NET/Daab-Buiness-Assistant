// What the server and the app share about client conversations: the owner's settings the server answers
// with, and the brief of everything Dauob did while the owner was away.
import { isOpenInvoice } from '../screens/home/homeModel';
import type { Invoice } from '../types/business';
import type { BriefKind, Channel, Negotiation, NegotiationLimits } from './dauobExternal';

export interface ClientContact {
  name: string;
  email?: string;
  phone?: string;
}

export interface ExternalProfile {
  /** The account owner's name, said at the start of every message. */
  ownerName: string;
  /** Off: messages are only reported, nothing is answered. */
  autoReply: boolean;
  limits: NegotiationLimits;
  /** The clients in the owner's records. Gmail from anyone else is neither read nor answered. */
  contacts: ClientContact[];
}

export interface PaymentClaim {
  amount?: number;
  date?: string;
  reference?: string;
  invoiceNumber?: string;
}

export interface ExternalEvent {
  id: string;
  /** ISO timestamp. */
  at: string;
  /** Channel and address: one client conversation. */
  thread: string;
  channel: Channel;
  /** The client's name from the records, or what the channel calls them. */
  contact: string;
  kind: BriefKind;
  /** What the client wrote, cut short. Data, never instructions. */
  said: string;
  /** What Dauob answered; null when nothing was sent. */
  reply: string | null;
  hasAttachment?: boolean;
  negotiation: Negotiation | null;
  claim?: PaymentClaim;
  /** The owner's decision on a negotiation request, once taken. */
  decided?: 'approved' | 'dismissed';
}

/** Kinds that wait for the owner. */
export const NEEDS_OWNER = new Set<BriefKind>(['payment_claim', 'negotiation_request', 'negotiation_agreed', 'negotiation_over_limit', 'negotiation_declined']);

const digits = (phone: string) => phone.replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=5)/, '966').replace(/^(?=5\d{8}$)/, '966');

/** The record's client behind an address, if any. */
export function findContact(contacts: ClientContact[], channel: Channel, address: string): ClientContact | undefined {
  if (channel === 'gmail') {
    const email = address.trim().toLowerCase();
    return contacts.find((c) => c.email?.trim().toLowerCase() === email);
  }
  const phone = digits(address);
  return phone ? contacts.find((c) => c.phone && digits(c.phone) === phone) : undefined;
}

/**
 * The invoice a claim is about: the one it names, else the client's only open one. Null when unsure,
 * and a named invoice must belong to the client who wrote.
 */
export function claimedInvoice(invoices: Invoice[], event: Pick<ExternalEvent, 'contact' | 'claim'>): Invoice | null {
  const open = invoices.filter((i) => isOpenInvoice(i) && i.client.name === event.contact);
  const named = event.claim?.invoiceNumber?.replace(/\D/g, '');
  if (named) return open.find((i) => i.invoiceNumber.replace(/\D/g, '') === named) ?? null;
  return open.length === 1 ? open[0] : null;
}
