// What the server and the app share about client conversations: the owner's settings the server answers
// with, and the brief of everything Dauob did while the owner was away.
import { isOpenInvoice } from '../screens/home/homeModel';
import type { Invoice } from '../types/business';
import type { BriefKind, Channel, ContactChannel, UnavailableHours } from './dauobExternal';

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
  /** The clients in the owner's records. Gmail from anyone else is neither read nor answered. */
  contacts: ClientContact[];
  /** How clients are to be reached; unset means by message. */
  channel?: ContactChannel;
  unavailable?: UnavailableHours;
  /** Addresses and numbers Dauob never reads. */
  excluded?: string[];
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
  /** A Telegram sender's public username, for a link back to the chat. */
  username?: string;
  kind: BriefKind;
  /** Whether Dauob answered. Neither the client's words nor the answer's are kept. */
  replied: boolean;
  hasAttachment?: boolean;
  /** The percent or days a discount or deferral request names. */
  requested?: number;
  claim?: PaymentClaim;
  /** The way the client chose when asked. */
  prefers?: ContactChannel;
}

/** Kinds that wait for the owner. */
export const NEEDS_OWNER = new Set<BriefKind>(['payment_claim', 'discount_request', 'deferral_request', 'opt_out']);

const digits = (phone: string) => phone.replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=5)/, '966').replace(/^(?=5\d{8}$)/, '966');

/** The record's client behind an address, if any. */
export function findContact(contacts: ClientContact[], channel: Channel, address: string): ClientContact | undefined {
  if (channel === 'gmail') {
    const email = address.trim().toLowerCase();
    return contacts.find((c) => c.email?.trim().toLowerCase() === email);
  }
  // A Telegram chat id is a number but not a phone number: it names nobody in the records.
  if (channel !== 'whatsapp') return undefined;
  const phone = digits(address);
  return phone ? contacts.find((c) => c.phone && digits(c.phone) === phone) : undefined;
}

/** The channel a conversation key names. */
export const channelOf = (thread: string): Channel => (thread.startsWith('gmail:') ? 'gmail' : thread.startsWith('telegram:') ? 'telegram' : 'whatsapp');

/** Whether the owner told Dauob never to read this sender. */
export function isExcluded(excluded: string[] | undefined, channel: Channel, address: string): boolean {
  const entries = (excluded ?? []).map((value) => (value.includes('@') ? { name: value, email: value } : { name: value, phone: value }));
  return Boolean(findContact(entries, channel, address));
}

/** One channel and address: the key of a client conversation. */
export const threadKey = (channel: Channel, address: string) => `${channel}:${address.toLowerCase()}`;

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
