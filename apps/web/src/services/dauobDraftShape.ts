// Turns the model's contract JSON into a safe draft. Pure, so the server and node:test share it.
// Nothing the model says is trusted: enums, dates, numbers and lengths are all checked here, the first
// party always comes from the user's own settings, and the result is always a draft.
import type { Contract, ContractClause, ContractType, DocumentParty } from '../types/business';

export type DauobDraft = Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>;

export const DRAFT_PROMPT_MAX = 2000;
/** Who performs the work: the user (`provider`) or the other party (`buyer`: the user pays). */
export type DraftRole = 'provider' | 'buyer';
export const CONTRACT_TYPES: ContractType[] = ['service', 'consulting', 'supply', 'nda', 'employment', 'partnership', 'other'];
export const CLAUSE_TYPES: NonNullable<ContractClause['clauseType']>[] = ['payment', 'confidentiality', 'termination', 'warranty', 'liability', 'general'];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const date = (v: unknown): string | null => {
  const s = text(v, 10);
  // Round-trip so that impossible days such as 02-30 are rejected, not rolled over.
  return DATE.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s) ? s : null;
};
const list = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, max).map(record) : []);

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function shiftDays(start: string, days: number): string {
  return iso(Date.parse(start) + days * 86_400_000);
}

/** End of a term: «from 1 Jan for 3 months» ends 1 Apr. Month ends are clamped (31 Jan + 1 → 28 Feb). */
export function endOfTerm(start: string, value: number, unit: string): string | null {
  if (!Number.isInteger(value) || value <= 0 || value > 1200) return null;
  if (unit === 'day') return shiftDays(start, value);
  if (unit === 'week') return shiftDays(start, value * 7);
  if (unit !== 'month' && unit !== 'year') return null;
  const [y, m, d] = start.split('-').map(Number);
  const months = m - 1 + value * (unit === 'year' ? 12 : 1);
  const lastDay = new Date(Date.UTC(y, months + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, months, Math.min(d, lastDay)));
}

/** Payments as the contract form reads them: dated «pay_<percent>_» obligations of the second party. */
function paymentRows(v: unknown, start: string, end: string | null, party: string) {
  const rows = list(v, 12).map((p) => {
    const percent = Math.round(Number(p.percent) * 100) / 100;
    const days = Number(p.days);
    const due =
      p.due === 'signing' || p.due === 'start' ? start
      : p.due === 'end' ? end
      : p.due === 'afterDays' && Number.isInteger(days) && days >= 0 && days <= 3650 ? shiftDays(start, days)
      : null;
    return { name: text(p.name, 200), percent, due };
  });
  const total = rows.reduce((sum, r) => sum + r.percent, 0);
  // A partial or undated schedule would look complete in the form: keep only the text then.
  if (!rows.length || Math.abs(total - 100) > 0.01 || rows.some((r) => !r.name || !(r.percent > 0) || !r.due)) return [];
  return rows.map((r, i) => ({ id: `pay_${r.percent}_${i + 1}`, description: r.name, responsibleParty: party, dueDate: r.due as string, completed: false }));
}

export function placeholderParty(lang: 'en' | 'ar', side: 'first' | 'second'): string {
  if (side === 'first') return lang === 'ar' ? 'منشأتك (يرجى المراجعة)' : 'Your business (please review)';
  return lang === 'ar' ? 'العميل (يرجى المراجعة)' : 'Client party (please review)';
}

/** True for the «please review» stand-ins above, in either language. */
export function isPlaceholderParty(name: string): boolean {
  return (['ar', 'en'] as const).some((lang) => name === placeholderParty(lang, 'first') || name === placeholderParty(lang, 'second'));
}

/** The other party is the sender of a mail the owner pointed at: their address and phone, and their name where the request gave none. */
export function withSenderParty(draft: DauobDraft, sender: { name: string; email: string; phone?: string }): DauobDraft {
  const previous = draft.secondParty.name;
  const name = isPlaceholderParty(previous) && sender.name.trim() ? sender.name.trim() : previous;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email) ? sender.email : draft.secondParty.email;
  const { phone } = contactOf({ secondPartyPhone: sender.phone });
  return {
    ...draft,
    secondParty: { ...draft.secondParty, name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) },
    obligations: draft.obligations.map((o) => (o.responsibleParty === previous ? { ...o, responsibleParty: name } : o)),
  };
}

/** What a mail said about a contract, as read by services/mailFacts. */
export interface MailTerms {
  name: string;
  title: string;
  request: string;
  amount?: number;
  duration?: { value: number; unit: string };
}

/**
 * A draft made from a mail holds no figure or end date the mail did not name, whatever the model wrote:
 * the rest is left for the owner. A sample draft (no AI) keeps only the mail's own words.
 */
export function withMailTerms(draft: DauobDraft, mail: MailTerms, sample: boolean): DauobDraft {
  const previous = draft.secondParty.name;
  const name = mail.name || previous;
  const endDate = mail.duration ? endOfTerm(draft.startDate, mail.duration.value, mail.duration.unit) : null;
  const obligations = sample ? [] : draft.obligations.filter((o) => !isPayment(o));
  return {
    ...draft,
    ...(sample ? { title: mail.title, description: mail.request, scopeOfWork: mail.request, clauses: [], contractType: 'service' as const } : {}),
    secondParty: { ...draft.secondParty, name },
    financialTerms: { ...draft.financialTerms, totalValue: mail.amount ?? 0, paymentSchedule: '' },
    endDate,
    obligations: obligations.map(({ dueDate, ...o }) => ({
      ...o,
      ...(dueDate && endDate && dueDate <= endDate ? { dueDate } : {}),
      responsibleParty: o.responsibleParty === previous ? name : o.responsibleParty,
    })),
  };
}

/** The first party is the user: their saved details replace what the draft carries. */
export function withOwnerParty(draft: DauobDraft, owner?: Partial<DocumentParty> | null): DauobDraft {
  const name = owner?.name?.trim();
  if (!name) return draft;
  const previous = draft.firstParty.name;
  return {
    ...draft,
    firstParty: { ...owner, name, role: draft.firstParty.role },
    obligations: draft.obligations.map((o) => (o.responsibleParty === previous ? { ...o, responsibleParty: name } : o)),
  };
}

/** Arabic-Indic digits to Latin, so «٠٥٥…» is stored like any other number. */
export const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** Contact details the request gave for the other side; anything malformed is left for the user to type. */
function contactOf(data: Record<string, unknown>) {
  const phone = latinDigits(text(data.secondPartyPhone, 30)).replace(/[\s()-]/g, '');
  const email = text(data.secondPartyEmail, 200);
  const taxId = latinDigits(text(data.secondPartyTaxId, 30)).replace(/\s/g, '');
  const address = text(data.secondPartyAddress, 300);
  return {
    ...(/^\+?\d{9,15}$/.test(phone) ? { phone } : {}),
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { email } : {}),
    ...(/^3\d{13}3$/.test(taxId) ? { taxId } : {}),
    ...(address ? { address } : {}),
  };
}

export function sanitizeContractDraft(
  raw: unknown,
  options: { lang: 'en' | 'ar'; today: string; businessName: string; role?: DraftRole },
): DauobDraft {
  const data = record(raw);
  const title = text(data.title, 200);
  if (!title) throw new Error('The model returned no contract title.');

  const { lang, today } = options;
  const firstName = options.businessName.trim().slice(0, 200) || placeholderParty(lang, 'first');
  const secondName = text(data.secondPartyName, 200) || placeholderParty(lang, 'second');
  const terms = record(data.financialTerms);
  const value = Number(terms.totalValue);
  const vat = Number(terms.vatRate ?? 15);
  const currency = text(terms.currency, 10).toUpperCase();
  const type = text(data.contractType, 20) as ContractType;

  const startDate = date(data.startDate) ?? today;
  const duration = record(data.duration);
  const stated = date(data.endDate) ?? endOfTerm(startDate, Number(duration.value), String(duration.unit));
  const endDate = stated && stated > startDate ? stated : null;
  const buying = options.role === 'buyer';
  const payments = paymentRows(data.payments, startDate, endDate, buying ? firstName : secondName);

  return {
    title,
    contractType: CONTRACT_TYPES.includes(type) ? type : 'other',
    description: text(data.description, 300),
    scopeOfWork: text(data.scopeOfWork, 4000),
    status: 'draft',
    firstParty: { name: firstName, role: buying ? 'client' : 'vendor' },
    secondParty: { name: secondName, role: buying ? 'vendor' : 'client', ...contactOf(data) },
    financialTerms: {
      totalValue: Number.isFinite(value) && value > 0 ? value : 0,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'SAR',
      vatRate: Number.isFinite(vat) && vat >= 0 && vat <= 100 ? vat : 15,
      paymentSchedule: text(terms.paymentSchedule, 500),
    },
    startDate,
    endDate,
    obligations: [...list(data.obligations, 20)
      .map((o) => ({ description: text(o.description, 500), party: o.party, dueDate: date(o.dueDate) }))
      .filter((o) => o.description)
      .map((o, i) => ({
        id: `dob_${i + 1}`,
        description: o.description,
        responsibleParty: o.party === 'second' ? secondName : firstName,
        ...(o.dueDate ? { dueDate: o.dueDate } : {}),
        completed: false,
      })), ...payments],
    clauses: list(data.clauses, 30)
      .map((c) => ({ title: text(c.title, 200), content: text(c.content, 3000), type: c.clauseType as ContractClause['clauseType'] }))
      .filter((c) => c.title && c.content)
      .map((c, i) => ({
        id: `dcl_${i + 1}`,
        title: c.title,
        content: c.content,
        clauseType: c.type && CLAUSE_TYPES.includes(c.type) ? c.type : 'general',
      })),
    attachments: [],
    relatedInvoiceIds: [],
  };
}

export type DraftChange = 'title' | 'description' | 'scope' | 'parties' | 'value' | 'dates' | 'payments' | 'obligations' | 'clauses';

const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const isPayment = (o: { id: string }) => o.id.startsWith('pay_');

/** Words the owner's request must hold before an edit may rewrite these parts. */
const ASKED: Record<string, RegExp> = {
  title: /عنوان|مسمى العقد|اسم العقد|title/i,
  description: /وصف|موضوع|description|subject/i,
  scopeOfWork: /نطاق|scope/i,
  obligations: /التزام|الالتزام|واجبات|obligation|dut/i,
  payments: /دفع|قسط|أقساط|اقساط|مقدم|عربون|payment|instal|upfront/i,
};

/**
 * The model tends to rewrite parts nobody asked about. Those are dropped, except a description or scope
 * that quotes the old amount and now quotes the new one.
 */
function onlyAsked(draft: DauobDraft, patch: Record<string, unknown>, change: string) {
  const oldValue = draft.financialTerms.totalValue;
  const newValue = Number(patch.totalValue);
  const plain = (s: unknown) => latinDigits(text(s, 4000)).replace(/,/g, '');
  const kept = { ...patch };
  for (const [key, words] of Object.entries(ASKED)) {
    if (words.test(change)) continue;
    const before = key === 'description' ? draft.description : key === 'scopeOfWork' ? draft.scopeOfWork : undefined;
    const followsValue = oldValue > 0 && newValue > 0 && newValue !== oldValue && plain(before).includes(String(oldValue)) && plain(kept[key]).includes(String(newValue));
    if (!followsValue) delete kept[key];
  }
  return kept;
}

/**
 * Applies the model's changes to a draft. Only what the patch names moves; everything else stays exactly
 * as it was, so an edit can never silently rewrite the rest of the contract.
 */
export function applyDraftPatch(draft: DauobDraft, raw: unknown, change: string): { draft: DauobDraft; changed: DraftChange[] } {
  const patch = onlyAsked(draft, record(raw), change);
  const changed = new Set<DraftChange>();
  const next: DauobDraft = structuredClone(draft);
  const set = (key: DraftChange, before: unknown, after: unknown, apply: () => void) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    apply();
    changed.add(key);
  };

  const title = text(patch.title, 200);
  if (title) set('title', next.title, title, () => (next.title = title));
  const description = text(patch.description, 300);
  if (description) set('description', next.description, description, () => (next.description = description));
  const scope = text(patch.scopeOfWork, 4000);
  if (scope) set('scope', next.scopeOfWork, scope, () => (next.scopeOfWork = scope));

  for (const side of ['firstParty', 'secondParty'] as const) {
    const p = record(patch[side]);
    const name = text(p.name, 200);
    const contacts = contactOf({ secondPartyPhone: p.phone, secondPartyEmail: p.email, secondPartyTaxId: p.taxId, secondPartyAddress: p.address });
    const before = next[side];
    const after = { ...before, ...contacts, ...(name ? { name } : {}) };
    set('parties', before, after, () => {
      next[side] = after;
      if (name) next.obligations = next.obligations.map((o) => (o.responsibleParty === before.name ? { ...o, responsibleParty: name } : o));
    });
  }

  const terms = { ...next.financialTerms };
  const value = Number(patch.totalValue);
  if (patch.totalValue !== undefined && Number.isFinite(value) && value >= 0) terms.totalValue = value;
  const vat = Number(patch.vatRate);
  if (patch.vatRate !== undefined && Number.isFinite(vat) && vat >= 0 && vat <= 100) terms.vatRate = vat;
  set('value', next.financialTerms, terms, () => (next.financialTerms = terms));

  const start = date(patch.startDate) ?? draft.startDate;
  const duration = record(patch.duration);
  const shifted = start !== draft.startDate && draft.endDate ? shiftDays(start, daysApart(draft.startDate, draft.endDate)) : (draft.endDate ?? null);
  const asked = date(patch.endDate) ?? endOfTerm(start, Number(duration.value), String(duration.unit)) ?? shifted;
  const end = asked && asked > start ? asked : shifted;
  set('dates', [draft.startDate, draft.endDate ?? null], [start, end], () => {
    next.startDate = start;
    next.endDate = end;
  });

  const payer = draft.obligations.find(isPayment)?.responsibleParty;
  const oldPayer = payer === draft.firstParty.name ? next.firstParty.name : next.secondParty.name;
  const payments = paymentRows(patch.payments, next.startDate, next.endDate ?? null, oldPayer);
  if (payments.length) {
    set('payments', next.obligations.filter(isPayment), payments, () => (next.obligations = [...next.obligations.filter((o) => !isPayment(o)), ...payments]));
  } else if (changed.has('dates')) {
    // The schedule moves with the dates.
    next.obligations = next.obligations.map((o) => {
      if (!isPayment(o) || !o.dueDate) return o;
      const due =
        o.dueDate === draft.endDate && next.endDate ? next.endDate : shiftDays(o.dueDate, daysApart(draft.startDate, next.startDate));
      return { ...o, dueDate: due };
    });
  }

  if (Array.isArray(patch.obligations)) {
    const duties = list(patch.obligations, 20)
      .map((o) => ({ description: text(o.description, 500), party: o.party, dueDate: date(o.dueDate) }))
      .filter((o) => o.description)
      .map((o, i) => ({
        id: `dob_${i + 1}`,
        description: o.description,
        responsibleParty: o.party === 'second' ? next.secondParty.name : next.firstParty.name,
        ...(o.dueDate ? { dueDate: o.dueDate } : {}),
        completed: false,
      }));
    set('obligations', next.obligations.filter((o) => !isPayment(o)), duties, () => (next.obligations = [...duties, ...next.obligations.filter(isPayment)]));
  }

  let added = next.clauses.length;
  for (const op of list(patch.clauses, 30)) {
    const index = next.clauses.findIndex((c) => c.id === op.id);
    const clauseTitle = text(op.title, 200);
    const content = text(op.content, 3000);
    if (op.op === 'remove' && index >= 0) {
      next.clauses.splice(index, 1);
      changed.add('clauses');
    } else if (op.op === 'replace' && index >= 0 && (clauseTitle || content)) {
      const before = next.clauses[index];
      const after = { ...before, title: clauseTitle || before.title, content: content || before.content };
      set('clauses', before, after, () => (next.clauses[index] = after));
    } else if (op.op === 'add' && clauseTitle && content && next.clauses.length < 30) {
      added += 1;
      next.clauses.push({ id: `dcl_new_${added}`, title: clauseTitle, content, clauseType: 'general' });
      changed.add('clauses');
    }
  }

  // The model often changes the figure and leaves the old one written in the text.
  const [was, now] = [draft.financialTerms.totalValue, next.financialTerms.totalValue];
  if (was >= 100 && now !== was) {
    const old = new RegExp(`(?<![\\d.,])(${was}|${was.toLocaleString('en-US')})(?![.,]?\\d)`, 'g');
    const fresh = (s: string) => s.replace(old, now.toLocaleString('en-US'));
    next.description = next.description && fresh(next.description);
    next.scopeOfWork = next.scopeOfWork && fresh(next.scopeOfWork);
    next.clauses = next.clauses.map((c) => {
      const content = fresh(c.content);
      if (content === c.content) return c;
      changed.add('clauses');
      return { ...c, content };
    });
  }

  return { draft: next, changed: [...changed] };
}

/** The draft as sent for editing: names and terms, without anyone's contact details. */
export function draftForEditing(draft: DauobDraft) {
  return {
    title: draft.title,
    description: draft.description,
    scopeOfWork: draft.scopeOfWork,
    firstParty: { name: draft.firstParty.name },
    secondParty: { name: draft.secondParty.name },
    totalValue: draft.financialTerms.totalValue,
    vatRate: draft.financialTerms.vatRate,
    startDate: draft.startDate,
    endDate: draft.endDate,
    payments: draft.obligations.filter(isPayment).map((o) => ({ name: o.description, percent: Number(o.id.split('_')[1]), dueDate: o.dueDate })),
    obligations: draft.obligations
      .filter((o) => !isPayment(o))
      .map((o) => ({ description: o.description, party: o.responsibleParty === draft.secondParty.name ? 'second' : 'first', dueDate: o.dueDate })),
    clauses: draft.clauses.map((c) => ({ id: c.id, title: c.title, content: c.content })),
  };
}

/** A short account of the open draft for the chat model. */
export function draftSummary(draft: DauobDraft): string {
  const t = draft.financialTerms;
  return [
    `title «${draft.title}»`,
    `owner «${draft.firstParty.name}» (${draft.firstParty.role === 'client' ? 'pays' : 'performs the work'})`,
    `other party «${draft.secondParty.name}»`,
    `value ${t.totalValue} ${t.currency}`,
    `from ${draft.startDate} to ${draft.endDate ?? 'open'}`,
    `clauses: ${draft.clauses.map((c) => c.title).join('، ')}`,
  ].join('; ');
}
