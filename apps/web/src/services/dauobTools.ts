// Dauob's tools, run in the browser over the records the client already holds (guest mode included).
// Only the fields picked here ever leave the device: numbers, client names, titles, amounts, dates and
// statuses. Never email, phone, tax number, address, notes or attachments.
import type { Contract, Invoice } from '../types/business';
import { planDay } from '../screens/home/dayPlan';
import { DEFAULT_THRESHOLDS } from '../screens/home/suggestionsModel';
import { buildHomeModel, daysBetween, invoiceRemaining, isOpenInvoice, isoDay, primaryCurrency } from '../screens/home/homeModel';
import { reminderState } from '../screens/dauob/clientReach';
import { normalize, reminderFor, type DauobData, type ReminderDraft } from '../screens/dauob/dauobModel';
import { netTotal } from '../utils/invoiceAdjustments';
import { isActionTool, planAction, type DauobAction, type DauobDisplay } from './dauobActions';
import type { DraftRole } from './dauobDraftShape';
import { DAUOB_CHAT_LIMITS, isDauobTool } from './dauobPolicy';
import { isDate, isTime } from './meetingModel';

const REMINDER_HELD = {
  call: 'The owner reaches clients by calls only. Offer to add a task to call.',
  capped: 'This client was reminded twice already: no third reminder is drafted. Offer to add a task to follow up himself.',
  stopped: 'This client asked not to be messaged: never draft or suggest a message to them.',
};

/** What an appointment card starts from: the owner's words, and the shown mail when he means it. */
export interface MeetingAsk {
  fromMail?: boolean;
  title?: string;
  date?: string;
  time?: string;
  minutes?: number;
}

export interface DauobToolResult {
  response: Record<string, unknown>;
  /** A reminder the app should show as a card waiting for approval. */
  reminder?: ReminderDraft;
  /** A contract request the app should draft; the draft waits for the owner's review. */
  draftRequest?: string;
  draftRole?: DraftRole;
  /** The other party of that draft is the sender of the mail shown in the chat. */
  draftFromMail?: boolean;
  /** A change the app should make to the open draft. */
  draftEdit?: string;
  /** A change waiting for the owner's approval. */
  action?: DauobAction;
  /** An appointment card to show. */
  meeting?: MeetingAsk;
}

/** Free text may hold contact details someone typed into a title: strip them. */
export function safeText(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '…')
    .replace(/\+?[\d٠-٩](?:[ -]?[\d٠-٩]){8,}/g, '…')
    .slice(0, 120);
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isOverdue = (inv: Invoice, today: string) => isOpenInvoice(inv) && (inv.status === 'overdue' || (daysBetween(today, inv.dueDate) ?? 0) < 0);
const named = (name: string, query: string) => !query || normalize(name).includes(normalize(query));

function invoiceRow(inv: Invoice, today: string) {
  return {
    number: inv.invoiceNumber,
    client: safeText(inv.client.name),
    status: isOverdue(inv, today) ? 'overdue' : inv.status,
    daysOverdue: isOverdue(inv, today) ? Math.max(1, -(daysBetween(today, inv.dueDate) ?? 0)) : 0,
    total: netTotal(inv),
    remaining: invoiceRemaining(inv),
    currency: inv.currency,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
  };
}

function contractRow(c: Contract, today: string) {
  return {
    title: safeText(c.title),
    client: safeText(c.secondParty.name),
    status: c.status,
    value: c.financialTerms.totalValue,
    currency: c.financialTerms.currency,
    createdDate: (c.createdAt ?? '').slice(0, 10),
    startDate: c.startDate,
    endDate: c.endDate ?? null,
    daysToEnd: daysBetween(today, c.endDate ?? null),
  };
}

const sumByCurrency = <T,>(rows: T[], currency: (r: T) => string, amount: (r: T) => number) => {
  const sums: Record<string, number> = {};
  for (const r of rows) sums[currency(r)] = Math.round(((sums[currency(r)] ?? 0) + amount(r)) * 100) / 100;
  return sums;
};

function list<T>(rows: T[]) {
  return { count: rows.length, rows: rows.slice(0, DAUOB_CHAT_LIMITS.rows) };
}

function findInvoice(invoices: Invoice[], number: string): Invoice | undefined {
  const digits = number.replace(/\D/g, '');
  return invoices.find((inv) => inv.invoiceNumber === number) ?? (digits ? invoices.find((inv) => inv.invoiceNumber.replace(/\D/g, '') === digits) : undefined);
}

/** Names what changed and what was already so: told only «applied», the model claimed both changed. */
function appliedNote(action: Extract<DauobAction, { type: 'appearance' }>, args: Record<string, unknown>): string {
  const parts = (['theme', 'language'] as const).flatMap((key) =>
    action[key] ? [`The ${key} changed to ${action[key]}.`] : args[key] ? [`The ${key} was already so and did not change: say it already was.`] : [],
  );
  return parts.join(' ');
}

export function runDauobTool(name: string, args: Record<string, unknown>, data: DauobData, now: Date, display?: DauobDisplay): DauobToolResult {
  if (!isDauobTool(name)) return { response: { error: 'Unknown tool.' } };
  if (isActionTool(name)) {
    const planned = planAction(name, args, data, now, display);
    if (!planned.action) return { response: { shown: false, reason: planned.error } };
    const note =
      planned.action.type === 'appearance'
        ? appliedNote(planned.action, args)
        : planned.action.type === 'print'
          ? `A card for ${planned.action.kind} ${safeText(planned.action.label)} is on screen; he taps it to print. Say it is there, not that it printed.`
          : 'A card is on screen and waits for the owner. Nothing has changed yet.';
    return { response: { shown: true, note }, action: planned.action };
  }
  const today = isoDay(now);
  const { invoices, contracts, tasks } = data;

  switch (name) {
    case 'get_overview': {
      const open = invoices.filter(isOpenInvoice);
      const overdue = open.filter((inv) => isOverdue(inv, today));
      return {
        response: {
          openInvoices: open.length,
          outstanding: sumByCurrency(open, (i) => i.currency, invoiceRemaining),
          overdueInvoices: overdue.length,
          overdueAmount: sumByCurrency(overdue, (i) => i.currency, invoiceRemaining),
          activeContracts: contracts.filter((c) => c.status === 'active').length,
          draftContracts: contracts.filter((c) => c.status === 'draft').length,
          openTasks: tasks.filter((t) => !t.completed).length,
          overdueTasks: tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate < today).length,
        },
      };
    }
    case 'list_invoices': {
      const status = str(args.status) || 'all';
      const within = typeof args.dueWithinDays === 'number' ? args.dueWithinDays : null;
      const found = invoices
        .filter((inv) => named(inv.client.name, str(args.client)))
        .filter((inv) =>
          // «Due within» already means open and upcoming: the model often adds status «overdue», which matches nothing.
          within !== null || status === 'all' ? true : status === 'open' ? isOpenInvoice(inv) : status === 'overdue' ? isOverdue(inv, today) : inv.status === status,
        )
        .filter((inv) => {
          if (within === null) return true;
          const days = daysBetween(today, inv.dueDate);
          return isOpenInvoice(inv) && days !== null && days >= 0 && days <= within;
        })
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const rows = list(found.map((inv) => invoiceRow(inv, today)));
      return {
        response: {
          ...rows,
          total: sumByCurrency(found, (i) => i.currency, netTotal),
          remaining: sumByCurrency(found.filter(isOpenInvoice), (i) => i.currency, invoiceRemaining),
        },
      };
    }
    case 'get_invoice': {
      const inv = findInvoice(invoices, str(args.number));
      if (!inv) return { response: { error: 'No invoice with that number.' } };
      return {
        response: {
          ...invoiceRow(inv, today),
          paid: inv.amountPaid ?? 0,
          payments: inv.paymentHistory.slice(0, DAUOB_CHAT_LIMITS.rows).map((p) => ({ amount: p.amount, date: p.date })),
        },
      };
    }
    case 'list_contracts': {
      const status = str(args.status) || 'all';
      const within = typeof args.endingWithinDays === 'number' ? args.endingWithinDays : null;
      const found = contracts
        .filter((c) => named(c.secondParty.name, str(args.client)))
        .filter((c) => status === 'all' || c.status === status)
        .filter((c) => {
          if (within === null) return true;
          const days = daysBetween(today, c.endDate ?? null);
          return days !== null && days >= 0 && days <= within;
        })
        .sort((a, b) => (a.endDate ?? '9999').localeCompare(b.endDate ?? '9999'));
      return {
        response: {
          ...list(found.map((c) => contractRow(c, today))),
          value: sumByCurrency(found, (c) => c.financialTerms.currency, (c) => c.financialTerms.totalValue || 0),
        },
      };
    }
    case 'list_saved_library': {
      // Names only: the saved wording stays on the device.
      return {
        response: {
          clauses: list((data.library?.clauses ?? []).map((c) => safeText(c.title))),
          templates: list((data.library?.templates ?? []).map((t) => ({ name: safeText(t.name), clauses: t.clauses.length }))),
        },
      };
    }
    case 'plan_day': {
      const steps = planDay(data, now, data.endingDays ?? DEFAULT_THRESHOLDS.endingDays).map((s) => {
        if (s.kind === 'task') return { task: safeText(s.title), daysLate: s.daysLate, priority: s.priority, time: s.dueTime };
        if (s.kind === 'invoice') return { invoice: s.invoiceNumber, client: safeText(s.client), daysLate: s.daysLate, remaining: s.amount, currency: s.currency };
        return { contract: safeText(s.title), client: safeText(s.party), daysToEnd: s.days };
      });
      return { response: { inOrder: steps } };
    }
    case 'list_tasks': {
      const filter = str(args.filter) || 'open';
      const found = tasks
        .filter((t) =>
          filter === 'completed'
            ? t.completed
            : !t.completed && (filter === 'today' ? t.dueDate === today : filter === 'overdue' ? t.dueDate !== null && t.dueDate < today : true),
        )
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
      return { response: list(found.map((t) => ({ title: safeText(t.title), dueDate: t.dueDate, priority: t.priority, completed: t.completed }))) };
    }
    case 'get_related': {
      const wanted = str(args.record);
      const q = normalize(wanted);
      const inv = findInvoice(invoices, wanted);
      const byName = q ? contracts.filter((c) => normalize(c.title).includes(q) || normalize(c.secondParty.name).includes(q)) : [];
      const contract = inv
        ? contracts.find((c) => c.id === inv.relatedContractId || c.relatedInvoiceIds.includes(inv.id))
        : byName.length === 1 ? byName[0] : undefined;
      if (!inv && !contract) return { response: { error: 'No single invoice or contract matches that.' } };
      const linked = inv ? [inv] : invoices.filter((i) => i.relatedContractId === contract!.id || contract!.relatedInvoiceIds.includes(i.id));
      const ids = new Set([...linked.map((i) => i.id), ...(contract ? [contract.id] : [])]);
      return {
        response: {
          contract: contract ? contractRow(contract, today) : null,
          invoices: linked.slice(0, DAUOB_CHAT_LIMITS.rows).map((i) => invoiceRow(i, today)),
          tasks: list(tasks.filter((t) => t.link && ids.has(t.link.id)).map((t) => ({ title: safeText(t.title), dueDate: t.dueDate, completed: t.completed }))),
        },
      };
    }
    case 'list_activity':
      return { response: list((data.activity ?? []).map((a) => ({ date: a.at.slice(0, 10), kind: a.kind, subject: safeText(a.subject ?? '') }))) };
    case 'list_client_messages':
      // The clients' own words stay out: they are untrusted text.
      return { response: list((data.clientMessages ?? []).map((m) => ({ date: m.at.slice(0, 10), channel: m.channel, client: safeText(m.contact), what: m.kind }))) };
    case 'month_report': {
      const current = today.slice(0, 7);
      const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(str(args.month)) ? str(args.month) : current;
      const [y, m] = month.split('-').map(Number);
      // A past month is reported as it stood on its last day.
      const model = buildHomeModel(tasks, contracts, invoices, month === current ? now : new Date(y, m, 0, 12));
      return {
        response: {
          month,
          currency: model.currency || primaryCurrency(invoices),
          // Named in full: the model once reported money received as the value of the invoices issued.
          moneyReceivedInMonth: model.monthIncome,
          moneyReceivedChangeFromPreviousMonthPct: model.incomeChangePct,
          invoicesIssuedThisMonth: model.monthInvoices.total,
          ofThoseIssuedNowPaid: model.monthInvoices.paid,
          stillOpen: model.monthInvoices.remainingCount,
          stillOpenAmount: model.monthInvoices.remainingAmount,
        },
      };
    }
    case 'draft_contract': {
      const request = str(args.request);
      if (!request) return { response: { started: false, reason: 'The request is empty.' } };
      const role = str(args.ourRole);
      if (role !== 'provider' && role !== 'buyer') {
        return { response: { started: false, reason: 'Ask the owner who performs the work and gets paid: him or the other party.' } };
      }
      return { response: { started: true, note: 'The app is preparing the draft as a card in this chat for the owner to review. Nothing is saved.' }, draftRequest: request, draftRole: role, ...(args.fromMail === true ? { draftFromMail: true } : {}) };
    }
    case 'edit_draft': {
      const change = str(args.change);
      if (!change) return { response: { started: false, reason: 'The change is empty.' } };
      return { response: { started: true, note: 'The app is changing the draft card in this chat. Nothing is saved.' }, draftEdit: change };
    }
    // Asked of the server, not of the records here (services/dauobGoogleTools).
    case 'search_mail':
    case 'read_mail':
    case 'list_events':
      return { response: { error: 'Not available here.' } };
    case 'schedule_meeting': {
      const meeting: MeetingAsk = {
        ...(args.fromMail === true ? { fromMail: true } : {}),
        ...(str(args.title) ? { title: safeText(str(args.title)) } : {}),
        ...(isDate(args.date) ? { date: args.date } : {}),
        ...(isTime(args.time) ? { time: args.time } : {}),
        ...(typeof args.minutes === 'number' ? { minutes: args.minutes } : {}),
      };
      return { response: { shown: true, note: 'An appointment card is on screen. It checks his calendar and waits for his approval. Nothing is booked or sent.' }, meeting };
    }
    case 'show_reminder': {
      const inv = findInvoice(invoices, str(args.number));
      if (!inv) return { response: { shown: false, reason: 'No invoice with that number.' } };
      if (!isOverdue(inv, today)) return { response: { shown: false, reason: 'The invoice is not overdue.', invoice: invoiceRow(inv, today) } };
      const state = reminderState(inv, data.reach ?? {});
      if (state !== 'ready') return { response: { shown: false, reason: REMINDER_HELD[state] } };
      return {
        response: { shown: true, note: 'The draft is on screen and waits for the owner’s approval. Nothing was sent.' },
        reminder: reminderFor(inv, today, primaryCurrency(invoices)),
      };
    }
  }
}
