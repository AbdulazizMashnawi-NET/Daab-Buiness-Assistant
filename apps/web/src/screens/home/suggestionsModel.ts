// «اقتراحات دؤوب»: five clear rules find what needs the owner, and the screen words it. At most three,
// most urgent first, each can be dismissed or put off to tomorrow. Nothing here sends or saves a record.
// Kept free of React so it can be tested with node:test (see suggestionsModel.test.ts).
import type { ContactChannel } from '../../services/dauobExternal';
import { NEEDS_OWNER, type ExternalEvent } from '../../services/dauobInbox';
import { hasOptedOut } from '../dauob/clientReach';
import type { Contract, Invoice } from '../../types/business';
import { ACTIVITY } from '../invoices/invoiceFormModel';
import { daysBetween, invoiceRemaining, isOpenInvoice, isoDay } from './homeModel';

export const MAX_SUGGESTIONS = 3;
/** Client messages older than this are history, not someone waiting. */
const WAITING_DAYS = 7;
/** A client reminded this recently is left alone. */
const REMINDER_REST_DAYS = 7;
/** Two follow-ups, then Dauob stops suggesting one. */
export const MAX_REMINDERS = 2;

export interface Thresholds {
  /** Days an invoice is late before a reminder is suggested. */
  overdueDays: number;
  /** Days before a contract ends that a renewal is suggested. */
  endingDays: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { overdueDays: 5, endingDays: 14 };
export const OVERDUE_CHOICES = [1, 3, 5, 7, 14] as const;
export const ENDING_CHOICES = [7, 14, 30, 60, 90] as const;

export type Suggestion = { key: string } & (
  | { kind: 'overdueInvoice'; invoiceId: string; invoiceNumber: string; client: string; clientEmail?: string; clientPhone?: string; reach: 'message' | 'call' | 'stopped'; days: number; amount: number; currency: string; dueDate: string }
  | { kind: 'contractEnding'; contractId: string; title: string; party: string; days: number; endDate: string }
  | { kind: 'clientWaiting'; eventId: string; contact: string; days: number }
  | { kind: 'pendingDraft'; contractId: string; title: string; party: string }
  | { kind: 'noInvoice'; contractId: string; title: string; party: string; amount: number; currency: string }
  | { kind: 'firstTemplate' }
);

export interface SuggestionInput {
  contracts: Contract[];
  invoices: Invoice[];
  events?: ExternalEvent[];
  /** Client messages the owner already cleared from the brief. */
  clearedEvents?: string[];
  rules: { remindInvoices: boolean; contractRenewals: boolean };
  thresholds: Thresholds;
  savedTemplates: number;
  /** How the owner reaches clients; unset means by message. */
  channel?: ContactChannel;
  /** Conversations in which a client asked not to be messaged. */
  optedOut?: string[];
}

const remindedLately = (inv: Invoice, today: string) =>
  (inv.activityHistory ?? []).some((a) => a.action === ACTIVITY.reminder && -(daysBetween(today, isoDay(new Date(a.timestamp))) ?? -99) < REMINDER_REST_DAYS);

const reminders = (inv: Invoice) => (inv.activityHistory ?? []).filter((a) => a.action === ACTIVITY.reminder).length;

const hasInvoice = (c: Contract, invoices: Invoice[]) =>
  invoices.some((inv) => inv.status !== 'cancelled' && (inv.relatedContractId === c.id || (c.relatedInvoiceIds ?? []).includes(inv.id)));

/** Every rule that fires now, in urgency order: late money, ending contracts, waiting clients, drafts, unbilled contracts. */
export function findSuggestions(input: SuggestionInput, now: Date): Suggestion[] {
  const { contracts, invoices, thresholds, rules } = input;
  const today = isoDay(now);
  const out: Suggestion[] = [];

  if (rules.remindInvoices) {
    out.push(
      ...invoices
        .filter((inv) => isOpenInvoice(inv) && !remindedLately(inv, today) && reminders(inv) < MAX_REMINDERS)
        .map((inv) => ({ inv, days: -(daysBetween(today, inv.dueDate) ?? 0) }))
        .filter(({ days }) => days >= thresholds.overdueDays)
        .sort((a, b) => b.days - a.days)
        .map(({ inv, days }): Suggestion => ({
          key: `overdueInvoice:${inv.id}`, kind: 'overdueInvoice', invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name,
          clientEmail: inv.client.email, clientPhone: inv.client.phone,
          reach: input.channel === 'calls' ? 'call' : hasOptedOut(input.optedOut ?? [], inv.client) ? 'stopped' : 'message', days, amount: invoiceRemaining(inv), currency: inv.currency, dueDate: inv.dueDate,
        })),
    );
  }

  if (rules.contractRenewals) {
    out.push(
      ...contracts
        .filter((c) => c.status === 'active' || c.status === 'under_review')
        .map((c) => ({ c, days: daysBetween(today, c.endDate ?? null) }))
        .filter((x): x is { c: Contract; days: number } => x.days !== null && x.days >= 0 && x.days <= thresholds.endingDays)
        .sort((a, b) => a.days - b.days)
        .map(({ c, days }): Suggestion => ({
          // The end date is part of the key: a dismissed contract is raised again once its term changes.
          key: `contractEnding:${c.id}:${c.endDate}`, kind: 'contractEnding', contractId: c.id, title: c.title, party: c.secondParty.name, days, endDate: c.endDate as string,
        })),
    );
  }

  // Only the newest message of each conversation counts.
  const latest = new Map<string, ExternalEvent>();
  for (const e of input.events ?? []) if (!latest.has(e.thread) || latest.get(e.thread)!.at < e.at) latest.set(e.thread, e);
  const cleared = new Set(input.clearedEvents ?? []);
  out.push(
    ...[...latest.values()]
      .map((e) => ({ e, days: -(daysBetween(today, isoDay(new Date(e.at))) ?? 0) }))
      .filter(({ e, days }) => days >= 1 && days <= WAITING_DAYS && !cleared.has(e.id) && (!e.replied || NEEDS_OWNER.has(e.kind)))
      .sort((a, b) => b.days - a.days)
      .map(({ e, days }): Suggestion => ({ key: `clientWaiting:${e.id}`, kind: 'clientWaiting', eventId: e.id, contact: e.contact, days })),
  );

  out.push(
    ...contracts
      .filter((c) => c.status === 'draft')
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .map((c): Suggestion => ({ key: `pendingDraft:${c.id}`, kind: 'pendingDraft', contractId: c.id, title: c.title, party: c.secondParty.name })),
  );

  out.push(
    ...contracts
      .filter((c) => c.status === 'active' && c.financialTerms.totalValue > 0 && !hasInvoice(c, invoices))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((c): Suggestion => ({
        key: `noInvoice:${c.id}`, kind: 'noInvoice', contractId: c.id, title: c.title, party: c.secondParty.name, amount: c.financialTerms.totalValue, currency: c.financialTerms.currency,
      })),
  );

  // Nothing urgent: one useful step.
  if (out.length === 0 && input.savedTemplates === 0) out.push({ key: 'firstTemplate', kind: 'firstTemplate' });
  return out;
}

export interface SuggestionMemory {
  dismissed: string[];
  /** key → the day (YYYY-MM-DD) it was put off; it returns the next day. */
  later: Record<string, string>;
}

export const EMPTY_MEMORY: SuggestionMemory = { dismissed: [], later: {} };

/** The suggestions to show: what the owner has not dismissed or put off today, at most three. */
export function visibleSuggestions(all: Suggestion[], memory: SuggestionMemory, now: Date): Suggestion[] {
  const today = isoDay(now);
  const dismissed = new Set(memory.dismissed);
  return all.filter((s) => !dismissed.has(s.key) && memory.later[s.key] !== today).slice(0, MAX_SUGGESTIONS);
}

export const dismissSuggestion = (memory: SuggestionMemory, key: string): SuggestionMemory => ({
  ...memory,
  // The oldest entries fall off so device storage doesn't grow forever.
  dismissed: [...memory.dismissed.filter((k) => k !== key), key].slice(-200),
});

export function postponeSuggestion(memory: SuggestionMemory, key: string, now: Date): SuggestionMemory {
  const today = isoDay(now);
  const later = Object.fromEntries(Object.entries(memory.later).filter(([, day]) => day === today));
  return { ...memory, later: { ...later, [key]: today } };
}

export const restoreSuggestion = (memory: SuggestionMemory, key: string): SuggestionMemory => ({
  ...memory,
  dismissed: memory.dismissed.filter((k) => k !== key),
});

export function parseMemory(raw: string | null): SuggestionMemory {
  if (!raw) return EMPTY_MEMORY;
  try {
    const stored = JSON.parse(raw) as Partial<SuggestionMemory>;
    return {
      dismissed: Array.isArray(stored.dismissed) ? stored.dismissed.filter((k) => typeof k === 'string') : [],
      later: stored.later && typeof stored.later === 'object' ? stored.later : {},
    };
  } catch {
    return EMPTY_MEMORY;
  }
}
