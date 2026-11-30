// Pure logic for the Dauob screen (Figma «06 — دؤوب» / «M11 — دؤوب»). Dauob answers from the user's
// real tasks, contracts and invoices: it never invents records. Replies are structured data; the
// screen turns them into text through translations.ts so both languages stay in one place.
// Kept free of React so it can be tested with node:test (see dauobModel.test.ts).
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import { buildHomeModel, daysBetween, invoiceRemaining, isOpenInvoice, isoDay, primaryCurrency } from '../home/homeModel';
import { plainMoneyText } from '../../utils/format';

/** Days a reminder gives the client to pay, counted from today. */
export const REMINDER_GRACE_DAYS = 7;
const WEEK_DAYS = 7;
const ENDING_SOON_DAYS = 30;

export interface DauobData {
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
  /** Dauob's own log, newest first. */
  activity?: { at: string; kind: string; subject?: string }[];
  /** The brief of client conversations, without what the clients wrote. */
  clientMessages?: { at: string; channel: string; contact: string; kind: string }[];
}

export interface ReminderDraft {
  invoiceId: string;
  invoiceNumber: string;
  client: string;
  clientEmail?: string;
  amount: number;
  currency: string;
  dueDate: string;
  daysOverdue: number;
  /** Pay-by date offered in the email (YYYY-MM-DD). */
  deadline: string;
}

export interface DueItem {
  invoiceId: string;
  invoiceNumber: string;
  client: string;
  amount: number;
  dueDate: string;
}

export type DauobReply =
  | { kind: 'reminder'; reminder: ReminderDraft }
  | { kind: 'noOverdue' }
  | { kind: 'invoicePaid'; invoiceNumber: string; client: string }
  | { kind: 'invoiceNotDue'; invoiceNumber: string; client: string; amount: number; currency: string; dueDate: string }
  | { kind: 'dueThisWeek'; items: DueItem[]; total: number; currency: string; overdueCount: number }
  | {
      kind: 'monthReport';
      /** YYYY-MM */
      month: string;
      income: number;
      changePct: number | null;
      paid: number;
      issued: number;
      remainingCount: number;
      remainingAmount: number;
      currency: string;
    }
  | {
      kind: 'monthContracts';
      month: string;
      newCount: number;
      activeCount: number;
      draftCount: number;
      activeValue: number;
      currency: string;
      endingSoon: { id: string; title: string; party: string; days: number }[];
    }
  | { kind: 'draftContract'; prompt: string }
  | { kind: 'help' }
  | { kind: 'safety' };

export type DauobIntent = 'reminder' | 'dueThisWeek' | 'monthReport' | 'monthContracts' | 'draftContract' | 'help';

/** Lower-case, drop Arabic diacritics and tatweel, and unify alef / yaa / taa marbuta forms. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

const DRAFT_CONTRACT = /((صغ|اكتب|جهز|سو|انشي|انشئ|اعمل|ابي|ابغي|ابغا|حضر)\S*\s+(لي\s+|لنا\s+)?عقد)|(\bdraft\b.*\bcontract)|(\b(write|create|new|prepare)\b.*\bcontract\b)/;
const CONTRACTS = /عقود|عقد|\bcontracts?\b/;
const REPORT = /تقرير|دخل|ايراد|\breport\b|\bincome\b|\brevenue\b/;
const DUE = /مستحق|هالاسبوع|الاسبوع|هذا الاسبوع|\bthis week\b|\bdue\b/;
const REMINDER = /متاخر|تذكير|ذكر|\boverdue\b|\blate\b|\bremind|\bchase\b/;
// \b doesn't see Arabic letters as word characters, so end each word explicitly.
const YES = /^(ايه|اي|ايوه|نعم|اكيد|طيب|تمام|ابدا|يلا|yes|yeah|yep|sure|ok|okay|go ahead)(?=$|[\s،,.!؟?])/;

export function detectIntent(text: string): DauobIntent {
  const q = normalize(text);
  if (DRAFT_CONTRACT.test(q)) return 'draftContract';
  if (REPORT.test(q)) return 'monthReport';
  if (CONTRACTS.test(q)) return 'monthContracts';
  if (REMINDER.test(q)) return 'reminder';
  if (DUE.test(q)) return 'dueThisWeek';
  if (YES.test(q)) return 'reminder';
  return 'help';
}

/** A bare yes, or a reminder asked for a named invoice: no AI is needed to draft the card. */
export function isPlainReminder(text: string, invoices: Invoice[]): boolean {
  const q = normalize(text);
  if (YES.test(q) && q.split(' ').length <= 2) return true;
  return /(ذكر|تذكير|\bremind|\bchase\b)/.test(q) && detectIntent(text) === 'reminder' && findMentionedInvoice(text, invoices) !== null;
}

const DANGER = /انتحر|انتحار|اقتل (نفسي|روحي)|انهي حياتي|اذي (نفسي|روحي)|ابي اموت|ابغي اموت|ودي اموت|ما(عاد)? ?(ابي|ابغي) (اعيش|الحياه)|ما عاد (ابي|ابغي) اعيش|\bsuicid|kill myself|end my life|hurt myself|want to die/;

/** Words about self-harm get a fixed answer from the app itself: it never depends on a model. */
export function isInDanger(text: string): boolean {
  return DANGER.test(normalize(text));
}

/** The invoice the text names, by its number's digits («1042») or by client name («مؤسسة النخبة»). */
export function findMentionedInvoice(text: string, invoices: Invoice[]): Invoice | null {
  const q = normalize(text);
  const digits: string[] = q.match(/\d{3,}/g) ?? [];
  const byNumber = invoices.find((inv) => {
    const num = inv.invoiceNumber.replace(/\D/g, '');
    return num.length >= 3 && digits.includes(num);
  });
  if (byNumber) return byNumber;
  // Client name: prefer open invoices, most overdue first.
  const candidates = invoices
    .filter((inv) => inv.client.name.trim().length >= 3 && q.includes(normalize(inv.client.name)))
    .sort((a, b) => Number(isOpenInvoice(b)) - Number(isOpenInvoice(a)) || a.dueDate.localeCompare(b.dueDate));
  return candidates[0] ?? null;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return isoDay(new Date(y, m - 1, d + days));
}

/** Reminder draft for an overdue invoice (also used on the invoice details screen). */
export function reminderFor(inv: Invoice, today: string, currency: string): ReminderDraft {
  return {
    invoiceId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    client: inv.client.name,
    clientEmail: inv.client.email,
    amount: invoiceRemaining(inv),
    currency: inv.currency || currency,
    dueDate: inv.dueDate,
    daysOverdue: Math.max(1, -(daysBetween(today, inv.dueDate) ?? 0)),
    deadline: addDays(today, REMINDER_GRACE_DAYS),
  };
}

const isOverdue = (inv: Invoice, today: string) =>
  isOpenInvoice(inv) && (inv.status === 'overdue' || (daysBetween(today, inv.dueDate) ?? 0) < 0);

/** Opening line: how many things need a decision today, and whether to start with overdue invoices. */
export function buildGreeting(data: DauobData, now: Date): { decisions: number; overdue: number } {
  const model = buildHomeModel(data.tasks, data.contracts, data.invoices, now);
  return { decisions: model.attention.filter((item) => item.status !== 'paid').length, overdue: model.overdueCount };
}

/** Dauob's answer to one message. */
export function answer(text: string, data: DauobData, now: Date): DauobReply {
  const today = isoDay(now);
  const currency = primaryCurrency(data.invoices);
  if (isInDanger(text)) return { kind: 'safety' };
  const intent = detectIntent(text);

  if (intent === 'draftContract') return { kind: 'draftContract', prompt: text.trim() };

  const mentioned = intent === 'reminder' || intent === 'help' ? findMentionedInvoice(text, data.invoices) : null;
  if (mentioned) {
    if (isOverdue(mentioned, today)) return { kind: 'reminder', reminder: reminderFor(mentioned, today, currency) };
    if (isOpenInvoice(mentioned)) {
      return {
        kind: 'invoiceNotDue',
        invoiceNumber: mentioned.invoiceNumber,
        client: mentioned.client.name,
        amount: invoiceRemaining(mentioned),
        currency: mentioned.currency || currency,
        dueDate: mentioned.dueDate,
      };
    }
    if (mentioned.status === 'paid') return { kind: 'invoicePaid', invoiceNumber: mentioned.invoiceNumber, client: mentioned.client.name };
  }

  switch (intent) {
    case 'reminder': {
      const overdue = data.invoices
        .filter((inv) => isOverdue(inv, today))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return overdue.length ? { kind: 'reminder', reminder: reminderFor(overdue[0], today, currency) } : { kind: 'noOverdue' };
    }
    case 'dueThisWeek': {
      const items = data.invoices
        .filter((inv) => isOpenInvoice(inv) && inv.currency === currency && !isOverdue(inv, today))
        .map((inv) => ({ inv, days: daysBetween(today, inv.dueDate) }))
        .filter((x): x is { inv: Invoice; days: number } => x.days !== null && x.days >= 0 && x.days <= WEEK_DAYS)
        .sort((a, b) => a.days - b.days)
        .map(({ inv }) => ({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name, amount: invoiceRemaining(inv), dueDate: inv.dueDate }));
      return {
        kind: 'dueThisWeek',
        items,
        total: items.reduce((sum, item) => sum + item.amount, 0),
        currency,
        overdueCount: data.invoices.filter((inv) => isOverdue(inv, today)).length,
      };
    }
    case 'monthReport': {
      const model = buildHomeModel(data.tasks, data.contracts, data.invoices, now);
      return {
        kind: 'monthReport',
        month: today.slice(0, 7),
        income: model.monthIncome,
        changePct: model.incomeChangePct,
        paid: model.monthInvoices.paid,
        issued: model.monthInvoices.total,
        remainingCount: model.monthInvoices.remainingCount,
        remainingAmount: model.monthInvoices.remainingAmount,
        currency: model.currency,
      };
    }
    case 'monthContracts': {
      const month = today.slice(0, 7);
      const contractCurrency = data.contracts[0]?.financialTerms.currency ?? currency;
      const active = data.contracts.filter((c) => c.status === 'active');
      return {
        kind: 'monthContracts',
        month,
        newCount: data.contracts.filter((c) => (c.createdAt ?? '').slice(0, 7) === month || (c.startDate ?? '').slice(0, 7) === month).length,
        activeCount: active.length,
        draftCount: data.contracts.filter((c) => c.status === 'draft').length,
        activeValue: active
          .filter((c) => c.financialTerms.currency === contractCurrency)
          .reduce((sum, c) => sum + (c.financialTerms.totalValue || 0), 0),
        currency: contractCurrency,
        endingSoon: data.contracts
          .filter((c) => c.status === 'active' || c.status === 'under_review')
          .map((c) => ({ id: c.id, title: c.title, party: c.secondParty.name, days: daysBetween(today, c.endDate ?? null) }))
          .filter((x): x is { id: string; title: string; party: string; days: number } => x.days !== null && x.days >= 0 && x.days <= ENDING_SOON_DAYS)
          .sort((a, b) => a.days - b.days),
      };
    }
    default:
      return { kind: 'help' };
  }
}

/** The follow-up task created when a reminder is approved: check payment the day after the deadline. */
export function followUpTask(reminder: ReminderDraft, title: string): TaskInput {
  return {
    title,
    priority: 'medium',
    dueDate: addDays(reminder.deadline, 1),
    dueTime: null,
    category: 'finance',
    link: { type: 'invoice', id: reminder.invoiceId, label: reminder.client || reminder.invoiceNumber },
  };
}

/** mailto: link that opens the approved reminder in the user's own mail app. */
export function mailtoHref(to: string | undefined, rawSubject: string, rawBody: string): string {
  // Mail apps don't have the riyal font: send «4,200 ر.س» / «SAR 4,200» instead of the symbol.
  const subject = plainMoneyText(rawSubject);
  const body = plainMoneyText(rawBody);
  return `mailto:${to ? encodeURIComponent(to) : ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
