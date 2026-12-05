// How the owner may get in touch with a client: only by the channel he chose, and never by message
// once the client asked not to be messaged. Free of React so node:test can run it.
import type { ContactChannel } from '../../services/dauobExternal';
import type { Invoice } from '../../types/business';
import { ACTIVITY } from '../invoices/invoiceFormModel';
import { channelOf, isExcluded, type ExternalEvent } from '../../services/dauobInbox';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d\s()-]{7,20}$/;

export const isAddress = (value: string) => EMAIL.test(value) || (PHONE.test(value) && value.replace(/\D/g, '').length >= 7);

export interface Reach {
  call?: string;
  message?: string;
}

export interface Party {
  email?: string;
  phone?: string;
}

/** Whether any of a client's addresses belongs to a conversation in which he asked to be left alone. */
export const hasOptedOut = (optedOut: string[], party: Party): boolean =>
  optedOut.some((thread) => {
    // The number a client shared in a conversation of another channel.
    if (thread.startsWith('phone:')) return Boolean(party.phone) && isExcluded([thread.slice(6)], 'whatsapp', party.phone!);
    const channel = channelOf(thread);
    // A Telegram conversation is tied to no record.
    const address = channel === 'gmail' ? party.email : channel === 'whatsapp' ? party.phone : undefined;
    return Boolean(address) && isExcluded([thread.slice(channel.length + 1)], channel, address!);
  });

/** Two follow-ups, then Dauob stops offering one. */
export const MAX_REMINDERS = 2;

/** Whether Dauob may draft a reminder for this invoice, and if not, why. */
export type ReminderState = 'ready' | 'call' | 'capped' | 'stopped';

export interface ReachRules {
  channel?: ContactChannel;
  /** Conversations in which a client asked not to be messaged. */
  optedOut?: string[];
}

export function reminderState(invoice: Pick<Invoice, 'client' | 'activityHistory'>, rules: ReachRules): ReminderState {
  if (hasOptedOut(rules.optedOut ?? [], invoice.client)) return 'stopped';
  if (rules.channel === 'calls') return 'call';
  return (invoice.activityHistory ?? []).filter((a) => a.action === ACTIVITY.reminder).length >= MAX_REMINDERS ? 'capped' : 'ready';
}

const international = (phone: string) => phone.replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=5)/, '966').replace(/^(?=5\d{8}$)/, '966');

/** The links offered for one conversation, by the owner's channel. */
export function reachFor(event: Pick<ExternalEvent, 'channel' | 'thread' | 'username'>, party: Party | undefined, preference: ContactChannel, optedOut: boolean): Reach {
  const address = event.thread.slice(event.channel.length + 1);
  const phone = event.channel === 'whatsapp' ? address : party?.phone;
  const email = event.channel === 'gmail' ? address : party?.email;
  const written =
    event.channel === 'whatsapp'
      ? phone && `https://wa.me/${international(phone)}`
      : event.channel === 'gmail'
        ? email && `mailto:${email}`
        : event.username && /^\w{4,32}$/.test(event.username) && `https://t.me/${event.username}`;
  return {
    ...(preference !== 'messages' && phone ? { call: `tel:+${international(phone)}` } : {}),
    ...(preference !== 'calls' && !optedOut && written ? { message: written } : {}),
  };
}
