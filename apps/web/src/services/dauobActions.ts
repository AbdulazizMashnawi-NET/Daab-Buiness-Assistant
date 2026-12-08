// What Dauob can do in the app. The model only proposes: each proposal is checked here against the
// records on the device, shown as a card, and carried out only when the owner approves it. There is no
// action that deletes, signs or pays. A client saying he paid is only ever a `verifyPayment` card.
import type { Contract, DocumentParty, Invoice } from '../types/business';
import type { Task, TaskInput, TaskPriority } from '../types/task';
import { invoiceRemaining, isOpenInvoice, isoDay } from '../screens/home/homeModel';
import { normalize, type DauobData } from '../screens/dauob/dauobModel';
import { addDays, emptyInvoiceForm, invoiceFromForm, nextInvoiceNumber } from '../screens/invoices/invoiceFormModel';
import { balanceOf } from '../utils/invoiceAdjustments';
import { clientFacingName } from '../screens/settings/settingsModel';
import { findPrintable, type PrintKind } from './dauobPrint';

export type DauobScreenName = 'home' | 'tasks' | 'contracts' | 'invoices' | 'settings';

/** What the app shows now, so a change to the same thing is refused. */
export interface DauobDisplay {
  /** The saved preference; `system` follows the device. */
  theme: 'light' | 'dark' | 'system';
  /** What is on screen. */
  resolvedTheme: 'light' | 'dark';
  language: 'ar' | 'en';
}

export interface ActionItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export type DauobAction =
  | { type: 'createTask'; input: TaskInput }
  | { type: 'updateTask'; taskId: string; title: string; newTitle?: string; completed?: boolean; dueDate?: string; priority?: TaskPriority }
  /** A client says he paid: the invoice changes only when the owner confirms the money reached the bank. */
  | { type: 'verifyPayment'; invoiceId: string; number: string; client: string; amount: number; remaining: number; currency: string; claimedDate?: string; reference?: string }
  | { type: 'setInvoiceStatus'; invoiceId: string; number: string; client: string; status: 'pending' | 'cancelled' }
  | { type: 'renewContract'; contractId: string; title: string; party: string; startDate: string; endDate: string }
  /** An in-app notification Dauob leaves for the owner. */
  | { type: 'notify'; message: string }
  | { type: 'createInvoice'; client: string; items: ActionItem[]; vat: boolean; dueDate: string; total: number; currency: string }
  | { type: 'recordPayment'; invoiceId: string; number: string; client: string; amount: number; currency: string; remainingAfter: number }
  | { type: 'setInvoiceDue'; invoiceId: string; number: string; client: string; dueDate: string }
  | { type: 'saveDraft' }
  /** The owner's names: `account` is what Daab and Dauob call him, `client` the name clients see. */
  | { type: 'setNames'; account?: string; client?: string; previousAccount: string; clientSeen: string }
  /** Display preferences: applied at once, since asking again undoes them. */
  | { type: 'appearance'; theme?: 'light' | 'dark' | 'system'; language?: 'ar' | 'en' }
  | { type: 'open'; screen: DauobScreenName; id?: string; label?: string }
  /** A card he taps to print an invoice or contract (screens/dauob/PrintCard). Read only: nothing to approve. */
  | { type: 'print'; kind: PrintKind; id: string; label: string };

export const ACTION_TOOLS = ['create_task', 'update_task', 'create_invoice', 'record_payment', 'set_invoice_due', 'verify_payment', 'set_invoice_status', 'renew_contract', 'notify_owner', 'save_draft_contract', 'open_screen', 'print_document', 'set_appearance', 'set_names'] as const;
export type ActionTool = (typeof ACTION_TOOLS)[number];
export const isActionTool = (name: string): name is ActionTool => (ACTION_TOOLS as readonly string[]).includes(name);

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const round2 = (n: number) => Math.round(n * 100) / 100;
const amountOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100_000_000 ? round2(v) : null);

const isoDate = (v: unknown): string | null => {
  const s = str(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s) ? s : null;
};

const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];
const priorityOf = (v: unknown) => PRIORITIES.find((p) => p === v);

function findInvoice(invoices: Invoice[], number: string) {
  const digits = number.replace(/\D/g, '');
  return invoices.find((i) => i.invoiceNumber === number) ?? (digits ? invoices.find((i) => i.invoiceNumber.replace(/\D/g, '') === digits) : undefined);
}

/** The one task whose title matches; several matches are the owner's call, not a guess. */
function findTask(tasks: Task[], title: string): Task | Task[] {
  const q = normalize(title);
  if (!q) return [];
  const exact = tasks.filter((t) => normalize(t.title) === q);
  if (exact.length === 1) return exact[0];
  const partial = tasks.filter((t) => !t.completed && normalize(t.title).includes(q));
  return partial.length === 1 ? partial[0] : partial;
}

export type Planned = { action: DauobAction; error?: undefined } | { action?: undefined; error: string };

/** The one contract or invoice the words point to, as a task link; null when none or several do. */
function linkTo(wanted: string, data: DauobData): TaskInput['link'] {
  const inv = findInvoice(data.invoices, wanted);
  if (inv) return { type: 'invoice', id: inv.id, label: (inv.client.name || inv.invoiceNumber).slice(0, 120) };
  const q = normalize(wanted);
  const matches = data.contracts.filter((c) => normalize(c.title).includes(q) || normalize(c.secondParty.name).includes(q));
  return matches.length === 1 ? { type: 'contract', id: matches[0].id, label: matches[0].title.slice(0, 120) } : null;
}

/** Checks a proposed action. An error goes back to the model so it asks the owner. */
export function planAction(name: ActionTool, args: Record<string, unknown>, data: DauobData, now: Date, display?: DauobDisplay): Planned {
  const today = isoDay(now);
  switch (name) {
    case 'create_task': {
      const title = str(args.title);
      const dueDate = isoDate(args.dueDate);
      if (!title) return { error: 'Ask what exactly the task is, offering likely choices.' };
      if (!dueDate && args.noDueDate !== true) return { error: 'Ask when it is due, or whether it has no date.' };
      const wanted = str(args.record);
      const link = wanted ? linkTo(wanted, data) : null;
      if (wanted && !link) return { error: 'No single contract or invoice matches that. Name the candidates and ask which one.' };
      const dueTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(args.dueTime)) ? str(args.dueTime) : null;
      if (dueTime && !dueDate) return { error: 'Ask which day.' };
      return {
        action: { type: 'createTask', input: { title, priority: priorityOf(args.priority) ?? 'medium', dueDate, dueTime, category: 'work', link } },
      };
    }
    case 'update_task': {
      const found = findTask(data.tasks, str(args.title));
      if (Array.isArray(found)) {
        return { error: found.length ? `Several tasks match: ${found.slice(0, 5).map((t) => t.title).join(' | ')}. Ask which one.` : 'No open task with that title. List the tasks.' };
      }
      const completed = typeof args.completed === 'boolean' && args.completed !== found.completed ? args.completed : undefined;
      const dueDate = isoDate(args.dueDate) ?? undefined;
      const priority = priorityOf(args.priority);
      const renamed = str(args.newTitle);
      const newTitle = renamed && renamed !== found.title ? renamed : undefined;
      if (completed === undefined && !dueDate && !priority && !newTitle) return { error: 'Ask what to change in the task.' };
      return { action: { type: 'updateTask', taskId: found.id, title: found.title, newTitle, completed, dueDate, priority } };
    }
    case 'create_invoice': {
      const client = str(args.client);
      const items = (Array.isArray(args.items) ? args.items.slice(0, 20) : []).map((raw) => {
        const item = (raw ?? {}) as Record<string, unknown>;
        return { description: str(item.description), quantity: amountOf(item.quantity) ?? 1, unitPrice: amountOf(item.unitPrice) ?? 0 };
      });
      if (!client) return { error: 'Ask who the invoice is for.' };
      if (!items.length || items.some((i) => !i.description || !i.unitPrice)) return { error: 'Ask for what is being invoiced and its price.' };
      const asked = isoDate(args.dueDate);
      if (!asked || asked < today) return { error: 'Ask when the invoice is due.' };
      if (typeof args.vat !== 'boolean') return { error: 'Ask whether 15% VAT is added.' };
      const vat = args.vat;
      const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      return {
        action: { type: 'createInvoice', client, items, vat, dueDate: asked, total: round2(subtotal * (vat ? 1.15 : 1)), currency: 'SAR' },
      };
    }
    case 'record_payment': {
      const inv = findInvoice(data.invoices, str(args.number));
      if (!inv) return { error: 'No invoice with that number. Ask which invoice.' };
      if (!isOpenInvoice(inv)) return { error: 'That invoice takes no payment: it is paid, a draft or cancelled.' };
      const remaining = invoiceRemaining(inv);
      if (args.amount === undefined && args.full !== true) return { error: `Ask whether the whole ${remaining} was received, or how much.` };
      const amount = args.amount === undefined ? remaining : amountOf(args.amount);
      if (!amount || amount > remaining) return { error: `The amount must be between 1 and ${remaining}.` };
      return {
        action: { type: 'recordPayment', invoiceId: inv.id, number: inv.invoiceNumber, client: inv.client.name, amount, currency: inv.currency, remainingAfter: round2(remaining - amount) },
      };
    }
    case 'set_invoice_due': {
      const inv = findInvoice(data.invoices, str(args.number));
      const dueDate = isoDate(args.dueDate);
      if (!inv) return { error: 'No invoice with that number. Ask which invoice.' };
      if (inv.status !== 'draft') return { error: 'An approved invoice is locked. Say that it is corrected with a credit or debit note on its page.' };
      if (!dueDate || dueDate < inv.issueDate) return { error: 'Ask for a due date on or after the issue date.' };
      return { action: { type: 'setInvoiceDue', invoiceId: inv.id, number: inv.invoiceNumber, client: inv.client.name, dueDate } };
    }
    case 'verify_payment': {
      const inv = findInvoice(data.invoices, str(args.number));
      if (!inv) return { error: 'No invoice with that number. Ask which invoice.' };
      if (!isOpenInvoice(inv)) return { error: 'That invoice takes no payment: it is paid, a draft or cancelled.' };
      return { action: verifyPaymentAction(inv, { amount: amountOf(args.amount) ?? undefined, date: isoDate(args.date) ?? undefined, reference: str(args.reference, 40) }) };
    }
    case 'set_invoice_status': {
      const inv = findInvoice(data.invoices, str(args.number));
      const status = (['pending', 'cancelled'] as const).find((s) => s === args.status);
      if (!inv) return { error: 'No invoice with that number. Ask which invoice.' };
      if (!status) return { error: 'Only issuing a draft or cancelling is possible here; payments go through record_payment or verify_payment.' };
      if (status === 'pending' && inv.status !== 'draft') return { error: 'Only a draft invoice can be issued.' };
      if (status === 'cancelled' && inv.status !== 'draft') {
        return { error: 'Only a draft can be cancelled. An approved invoice is corrected with a credit note on its page.' };
      }
      return { action: { type: 'setInvoiceStatus', invoiceId: inv.id, number: inv.invoiceNumber, client: inv.client.name, status } };
    }
    case 'renew_contract': {
      const q = normalize(str(args.record));
      const matches = q ? data.contracts.filter((c) => normalize(c.title).includes(q) || normalize(c.secondParty.name).includes(q)) : [];
      if (matches.length !== 1) return { error: 'No single contract matches that. Name the candidates and ask which one.' };
      const contract = matches[0];
      const dates = renewalDates(contract, isoDate(args.endDate), today);
      if (!dates) return { error: 'Ask until when the renewed contract runs.' };
      return { action: { type: 'renewContract', contractId: contract.id, title: contract.title, party: contract.secondParty.name, ...dates } };
    }
    case 'notify_owner': {
      const message = str(args.message);
      return message ? { action: { type: 'notify', message } } : { error: 'The notification is empty.' };
    }
    case 'set_appearance': {
      const theme = (['light', 'dark', 'system'] as const).find((v) => v === args.theme);
      const language = (['ar', 'en'] as const).find((v) => v === args.language);
      if (!theme && !language) return { error: 'Ask which theme or language he wants.' };
      // Only what would change is applied: light or dark already on screen counts as no change, even when it
      // comes from the device setting.
      const newTheme = theme && display && theme === (theme === 'system' ? display.theme : display.resolvedTheme) ? undefined : theme;
      const newLanguage = language === display?.language ? undefined : language;
      if (!newTheme && !newLanguage) {
        return { error: 'The app is already like that; nothing changed. Tell him in one short sentence that it already is, and do not call set_appearance again.' };
      }
      return { action: { type: 'appearance', theme: newTheme, language: newLanguage } };
    }
    case 'set_names': {
      const names = data.names;
      if (!names) return { error: 'Names cannot be changed here. Send him to Settings.' };
      const clean = (v: unknown, max: number) => str(v, 200).replace(/\s+/g, ' ').slice(0, max).trim();
      const account = clean(args.accountName, 80);
      const client = clean(args.clientName, 60);
      if (!account && !client) return { error: 'Ask what the new name is, and whether it is his own name or the one clients see.' };
      if (account && names.guest) return { error: 'He is a guest, so there is no account name to change; only the name clients see can be set.' };
      const newAccount = account && account !== names.account ? account : undefined;
      const seen = clientFacingName(names.intro, names.business, newAccount ?? names.account);
      const newClient = client && client !== seen ? client : undefined;
      if (!newAccount && !newClient) return { error: 'The name is already that; nothing changed. Tell him so in one short sentence.' };
      return { action: { type: 'setNames', account: newAccount, client: newClient, previousAccount: names.account, clientSeen: newClient ?? seen } };
    }
    case 'save_draft_contract':
      return { action: { type: 'saveDraft' } };
    case 'open_screen': {
      const screen = (['home', 'tasks', 'contracts', 'invoices', 'settings'] as const).find((s) => s === args.screen);
      if (!screen) return { error: 'Unknown screen.' };
      const wanted = str(args.record);
      if (!wanted) return { action: { type: 'open', screen } };
      const inv = screen === 'invoices' ? findInvoice(data.invoices, wanted) : undefined;
      const q = normalize(wanted);
      const contract =
        screen === 'contracts' ? data.contracts.find((c) => normalize(c.title).includes(q) || normalize(c.secondParty.name).includes(q)) : undefined;
      if (!inv && !contract) return { error: 'No such record. List the records first.' };
      return { action: { type: 'open', screen, id: inv?.id ?? contract!.id, label: inv?.invoiceNumber ?? contract!.title } };
    }
    case 'print_document': {
      const kind = (['invoice', 'contract'] as const).find((k) => k === args.kind);
      const found = findPrintable(str(args.record), kind, data);
      return found.match ? { action: { type: 'print', ...found.match } } : { error: found.error };
    }
  }
}

export function verifyPaymentAction(
  inv: Invoice,
  claim: { amount?: number; date?: string; reference?: string },
): Extract<DauobAction, { type: 'verifyPayment' }> {
  const remaining = invoiceRemaining(inv);
  return {
    type: 'verifyPayment',
    invoiceId: inv.id,
    number: inv.invoiceNumber,
    client: inv.client.name,
    // What the receipt says is shown beside what is owed; no figure means the whole remainder is claimed.
    amount: claim.amount ?? remaining,
    remaining,
    currency: inv.currency,
    claimedDate: claim.date,
    reference: claim.reference || undefined,
  };
}

/** The renewed term starts the day after the old one ends and runs as long, unless an end is given. */
export function renewalDates(contract: Contract, wantedEnd: string | null, today: string): { startDate: string; endDate: string } | null {
  const oldEnd = contract.endDate ?? null;
  const startDate = oldEnd && oldEnd >= today ? addDays(oldEnd, 1) : today;
  const length = oldEnd && contract.startDate ? Math.round((Date.parse(oldEnd) - Date.parse(contract.startDate)) / 86_400_000) : 0;
  const endDate = wantedEnd ?? (length > 0 ? addDays(startDate, length) : null);
  return endDate && endDate > startDate ? { startDate, endDate } : null;
}

/** The draft a renewal creates: same parties and terms, new dates, nothing carried over as done. */
export function renewedContract(contract: Contract, dates: { startDate: string; endDate: string }): Omit<Contract, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> {
  const { id: _id, ownerId: _owner, createdAt: _created, updatedAt: _updated, activityHistory: _history, ...rest } = contract;
  return {
    ...rest,
    ...dates,
    status: 'draft',
    obligations: contract.obligations.map(({ dueDate: _due, ...o }) => ({ ...o, completed: false })),
    attachments: [],
    relatedInvoiceIds: [],
    sourceDocumentIds: [],
    isImported: false,
  };
}

/** The client's saved details, from earlier records with the same name; they never go to the model. */
function clientDetails(name: string, invoices: Invoice[], contracts: Contract[]): DocumentParty {
  const q = normalize(name);
  return (
    invoices.find((i) => normalize(i.client.name) === q)?.client ??
    contracts.find((c) => normalize(c.secondParty.name) === q)?.secondParty ?? { name, role: 'client' }
  );
}

/** The invoice an approved proposal creates, built the way the invoice form builds one. */
export function invoiceFromAction(
  action: Extract<DauobAction, { type: 'createInvoice' }>,
  data: Pick<DauobData, 'invoices' | 'contracts'>,
  owner: Partial<DocumentParty> | undefined,
  today: string,
) {
  const client = clientDetails(action.client, data.invoices, data.contracts);
  const vendor: DocumentParty = owner?.name ? { ...owner, name: owner.name, role: 'vendor' } : (data.invoices[0]?.vendor ?? { name: '', role: 'vendor' });
  return invoiceFromForm(
    {
      ...emptyInvoiceForm(today, vendor, nextInvoiceNumber(data.invoices)),
      client: { name: client.name, taxId: client.taxId ?? '', email: client.email ?? '', address: client.address ?? '' },
      dueDate: action.dueDate,
      vat: action.vat,
      items: action.items.map((item, i) => ({ id: `item_dauob_${i + 1}`, ...item })),
    },
    'pending',
  );
}

export function invoiceWithPayment(inv: Invoice, amount: number, date: string, reference?: string): Invoice {
  const paid = round2((inv.amountPaid ?? 0) + amount);
  const remaining = balanceOf(inv, paid);
  return {
    ...inv,
    status: remaining === 0 ? 'paid' : 'partially_paid',
    amountPaid: paid,
    remainingBalance: remaining,
    paymentHistory: [...inv.paymentHistory, { id: `pay_${Date.now()}`, amount, date, method: 'bank_transfer', ...(reference ? { reference } : {}) }],
  };
}
