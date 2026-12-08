// Pure logic for the Dauob screen (Figma «06 — دؤوب» / «M11 — دؤوب»). Dauob answers from the user's
// real tasks, contracts and invoices: it never invents records. Replies are structured data; the
// screen turns them into text through translations.ts so both languages stay in one place.
// Kept free of React so it can be tested with node:test (see dauobModel.test.ts).
import type { BriefKind, Channel } from '../../services/dauobExternal';
import { reminderState, type ReachRules, type ReminderState } from './clientReach';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import type { ContractLibrary } from '../../utils/contractLibrary';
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
  clientMessages?: ClientNews[];
  /** Channels the server has keys for; empty or missing means client messages are not connected. */
  clientChannels?: string[];
  /** Clauses and templates saved on this device. */
  library?: ContractLibrary;
  /** How early the owner wants an ending contract raised. */
  endingDays?: number;
  /** How clients are reached, and who asked not to be messaged. */
  reach?: ReachRules;
  /** The owner's names as saved now: his account's, the client-facing one he typed, and the business. */
  names?: { account: string; intro?: string; business: string; guest: boolean };
}

export interface ClientNews {
  at: string;
  channel: Channel;
  contact: string;
  kind: BriefKind;
  requested?: number;
  claim?: { amount?: number };
}

/** Client messages listed in one answer. */
const NEWS_ROWS = 5;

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
  | { kind: 'reminderHeld'; invoiceNumber: string; client: string; why: Exclude<ReminderState, 'ready'> }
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
  | { kind: 'openInvoices'; items: DueItem[]; total: number; currency: string; overdueCount: number }
  | { kind: 'clientNews'; connected: boolean; items: ClientNews[] }
  | { kind: 'draftContract'; prompt: string }
  | { kind: 'help' }
  | { kind: 'safety' };

export type DauobIntent = 'invoices' | 'clientNews' | 'reminder' | 'dueThisWeek' | 'monthReport' | 'monthContracts' | 'draftContract' | 'digest' | 'help';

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
const MY_INVOICES = /(اعرض|وريني|ورني)\s+(لي\s+)?(كل\s+)?فواتيري|\b(show|list)\b( me)? my invoices/;
const CLIENT_NEWS = /(الجديد|جديد)\s+(من|عند)\s+(عملائي|عملاي|العملاء)|\bnew from (my )?clients\b/;
const CONTRACTS = /عقود|عقد|\bcontracts?\b/;
const REPORT = /تقرير|دخل|ايراد|\breport\b|\bincome\b|\brevenue\b/;
const DUE = /مستحق|هالاسبوع|الاسبوع|هذا الاسبوع|\bthis week\b|\bdue\b/;
const REMINDER = /متاخر|تذكير|ذكر|\boverdue\b|\blate\b|\bremind|\bchase\b/;
// \b doesn't see Arabic letters as word characters, so end each word explicitly.
// «وش عندي؟»: what Dauob did and what waits on the owner. Checked after every specific question.
const DIGEST = /(وش|ايش|شو|ويش)\s+(عندي|معي|صار|فاتني|الجديد|السالفه|الاخبار|اخر الاخبار)|(طمني|بشرني|لخص لي)(?=$|[\s،,.!؟?])|what'?s (new|up|waiting)|what (did i miss|happened)|catch me up|any(thing)? new/;
const YES = /^(ايه|اي|ايوه|نعم|اكيد|طيب|تمام|ابدا|يلا|yes|yeah|yep|sure|ok|okay|go ahead)(?=$|[\s،,.!؟?])/;

export function detectIntent(text: string): DauobIntent {
  const q = normalize(text);
  if (DRAFT_CONTRACT.test(q)) return 'draftContract';
  if (CLIENT_NEWS.test(q)) return 'clientNews';
  if (MY_INVOICES.test(q)) return 'invoices';
  if (REPORT.test(q)) return 'monthReport';
  if (CONTRACTS.test(q)) return 'monthContracts';
  if (REMINDER.test(q)) return 'reminder';
  if (DUE.test(q)) return 'dueThisWeek';
  if (YES.test(q)) return 'reminder';
  if (DIGEST.test(q)) return 'digest';
  return 'help';
}

/** «وش عندي؟» with no invoice named: the app's own summary card answers it, with no AI. */
export function isDigestAsk(text: string, invoices: Invoice[]): boolean {
  return detectIntent(text) === 'digest' && findMentionedInvoice(text, invoices) === null;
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

/** What opens a new chat: tasks due, invoices due this week or late, and drafts waiting for the owner. */
export function dailySummary(data: DauobData, now: Date): { tasks: number; invoices: number; drafts: number } {
  const today = isoDay(now);
  return {
    tasks: data.tasks.filter((task) => !task.completed && task.dueDate && task.dueDate.slice(0, 10) <= today).length,
    invoices: data.invoices.filter((inv) => isOpenInvoice(inv) && (daysBetween(today, inv.dueDate) ?? Infinity) <= WEEK_DAYS).length,
    drafts: data.invoices.filter((inv) => inv.status === 'draft').length + data.contracts.filter((c) => c.status === 'draft').length,
  };
}

function remind(inv: Invoice, data: DauobData, today: string, currency: string): DauobReply {
  const state = reminderState(inv, data.reach ?? {});
  return state === 'ready' ? { kind: 'reminder', reminder: reminderFor(inv, today, currency) } : { kind: 'reminderHeld', invoiceNumber: inv.invoiceNumber, client: inv.client.name, why: state };
}

/** Dauob's answer to one message. */
export function answer(text: string, data: DauobData, now: Date): DauobReply {
  const today = isoDay(now);
  const currency = primaryCurrency(data.invoices);
  if (isInDanger(text)) return { kind: 'safety' };
  const intent = detectIntent(text);

  if (intent === 'draftContract') return { kind: 'draftContract', prompt: text.trim() };

  const mentioned = intent === 'reminder' || intent === 'help' || intent === 'digest' ? findMentionedInvoice(text, data.invoices) : null;
  if (mentioned) {
    if (isOverdue(mentioned, today)) return remind(mentioned, data, today, currency);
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
    case 'clientNews':
      return { kind: 'clientNews', connected: Boolean(data.clientChannels?.length), items: (data.clientMessages ?? []).slice(0, NEWS_ROWS) };
    case 'invoices': {
      const open = data.invoices.filter((inv) => isOpenInvoice(inv) && inv.currency === currency).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return {
        kind: 'openInvoices',
        items: open.map((inv) => ({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name, amount: invoiceRemaining(inv), dueDate: inv.dueDate })),
        total: open.reduce((sum, inv) => sum + invoiceRemaining(inv), 0),
        currency,
        overdueCount: open.filter((inv) => isOverdue(inv, today)).length,
      };
    }
    case 'reminder': {
      const overdue = data.invoices
        .filter((inv) => isOverdue(inv, today))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      // The oldest one Dauob may still draft for; when there is none, say why for the oldest.
      const target = overdue.find((inv) => reminderState(inv, data.reach ?? {}) === 'ready') ?? overdue[0];
      return target ? remind(target, data, today, currency) : { kind: 'noOverdue' };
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
