// State and rules for the new / edit contract flow (Figma «11a–11c — عقد جديد»). Pure and tested.
// Payments are stored as dated obligations of the second party (id prefix «pay_<percent>_»), so the
// schedule shows up in the contract's timeline without a new database field.
import type { Contract, ContractClause, ContractObligation, ContractStatus, ContractType, DocumentParty } from '../../types/business';
import type { TaskInput } from '../../types/task';
import { isPlaceholderParty } from '../../services/dauobDraftShape';
import { normalize } from '../dauob/dauobModel';

export interface PartyForm {
  name: string;
  taxId: string;
  email: string;
  phone: string;
  address: string;
}

export interface PaymentRow {
  id: string;
  name: string;
  percent: number;
  dueDate: string;
}

export interface ObligationRow {
  id: string;
  description: string;
  dueDate?: string;
  completed?: boolean;
}

export interface ContractFormState {
  id?: string;
  status?: ContractStatus;
  contractType: ContractType;
  title: string;
  description: string;
  first: PartyForm;
  second: PartyForm;
  scope: string;
  firstObligations: ObligationRow[];
  secondObligations: ObligationRow[];
  value: number;
  currency: string;
  vatRate: number;
  payments: PaymentRow[];
  startDate: string;
  endDate: string;
  /** 0 when the contract names no notice period. */
  noticeDays: number;
  clauses: ContractClause[];
}

export const TITLE_MAX = 300;
export const DESCRIPTION_MAX = 300;
export const VAT_ID = /^3\d{13}3$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emptyParty = (): PartyForm => ({ name: '', taxId: '', email: '', phone: '', address: '' });
const partyForm = (p: DocumentParty): PartyForm => ({ name: p.name ?? '', taxId: p.taxId ?? '', email: p.email ?? '', phone: p.phone ?? '', address: p.address ?? '' });

export function emptyForm(owner: PartyForm, todayIso: string): ContractFormState {
  return {
    contractType: 'service',
    title: '',
    description: '',
    first: { ...owner },
    second: emptyParty(),
    scope: '',
    firstObligations: [],
    secondObligations: [],
    value: 0,
    currency: 'SAR',
    vatRate: 15,
    payments: [],
    startDate: todayIso,
    endDate: '',
    noticeDays: 0,
    clauses: [],
  };
}

const PAY_ID = /^pay_(\d{1,3}(?:\.\d+)?)_/;

export function formFromContract(c: Partial<Contract> & Pick<Contract, 'title' | 'firstParty' | 'secondParty' | 'financialTerms' | 'startDate' | 'obligations' | 'clauses'>): ContractFormState {
  const payments: PaymentRow[] = [];
  const firstObligations: ObligationRow[] = [];
  const secondObligations: ObligationRow[] = [];
  for (const ob of c.obligations) {
    const m = ob.id.match(PAY_ID);
    if (m && ob.dueDate) payments.push({ id: ob.id, name: ob.description, percent: Number(m[1]), dueDate: ob.dueDate });
    else if (ob.responsibleParty === c.firstParty.name) firstObligations.push({ id: ob.id, description: ob.description, dueDate: ob.dueDate, completed: ob.completed });
    else secondObligations.push({ id: ob.id, description: ob.description, dueDate: ob.dueDate, completed: ob.completed });
  }
  return {
    id: c.id,
    status: c.status,
    contractType: c.contractType ?? 'service',
    title: c.title,
    description: c.description ?? '',
    // A «please review» placeholder is not a name: leave the field empty so it has to be filled.
    first: partyForm({ ...c.firstParty, name: isPlaceholderParty(c.firstParty.name) ? '' : c.firstParty.name }),
    second: partyForm({ ...c.secondParty, name: isPlaceholderParty(c.secondParty.name) ? '' : c.secondParty.name }),
    scope: c.scopeOfWork ?? '',
    firstObligations,
    secondObligations,
    value: c.financialTerms.totalValue,
    currency: c.financialTerms.currency || 'SAR',
    vatRate: c.financialTerms.vatRate ?? 15,
    payments: payments.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    startDate: c.startDate,
    endDate: c.endDate ?? '',
    noticeDays: c.nonRenewalNoticeDays ?? 0,
    clauses: c.clauses,
  };
}

const trimParty = (p: PartyForm, role: DocumentParty['role']): DocumentParty => ({
  name: p.name.trim(),
  role,
  ...(p.taxId.trim() ? { taxId: p.taxId.trim() } : {}),
  ...(p.email.trim() ? { email: p.email.trim() } : {}),
  ...(p.phone.trim() ? { phone: p.phone.trim() } : {}),
  ...(p.address.trim() ? { address: p.address.trim() } : {}),
});

/** Fields for onSaveContract (attachments and related invoices are carried over by the caller). */
export function contractFromForm(f: ContractFormState, status: ContractStatus, scheduleSummary: (n: number) => string) {
  const firstName = f.first.name.trim();
  const secondName = f.second.name.trim();
  const obligations: ContractObligation[] = [
    ...f.firstObligations.map((o) => ({ id: o.id, description: o.description.trim(), responsibleParty: firstName, ...(o.dueDate ? { dueDate: o.dueDate } : {}), completed: Boolean(o.completed) })),
    ...f.secondObligations.map((o) => ({ id: o.id, description: o.description.trim(), responsibleParty: secondName, ...(o.dueDate ? { dueDate: o.dueDate } : {}), completed: Boolean(o.completed) })),
    ...f.payments.map((p) => ({
      // Keep the percent in the id so editing restores the schedule.
      id: p.id.match(PAY_ID) ? p.id.replace(PAY_ID, `pay_${p.percent}_`) : `pay_${p.percent}_${p.id}`,
      description: p.name.trim(),
      responsibleParty: secondName,
      dueDate: p.dueDate,
      completed: false,
    })),
  ].filter((o) => o.description);
  return {
    ...(f.id ? { id: f.id } : {}),
    title: f.title.trim(),
    contractType: f.contractType,
    ...(f.description.trim() ? { description: f.description.trim() } : {}),
    ...(f.scope.trim() ? { scopeOfWork: f.scope.trim() } : {}),
    status,
    firstParty: trimParty(f.first, 'vendor'),
    secondParty: trimParty(f.second, 'client'),
    financialTerms: {
      totalValue: Number(f.value) || 0,
      currency: f.currency || 'SAR',
      vatRate: Number(f.vatRate) || 0,
      ...(f.payments.length ? { paymentSchedule: scheduleSummary(f.payments.length) } : {}),
    },
    startDate: f.startDate,
    endDate: f.endDate || null,
    ...(f.noticeDays > 0 ? { nonRenewalNoticeDays: f.noticeDays } : {}),
    obligations,
    clauses: f.clauses.filter((c) => c.title.trim() || c.content.trim()),
  };
}

export type FieldError = 'required' | 'taxId' | 'email' | 'dates';
export type FieldKey = 'title' | 'firstName' | 'secondName' | 'firstTax' | 'secondTax' | 'firstEmail' | 'secondEmail' | 'startDate' | 'endDate';

export function stepErrors(f: ContractFormState, step: 1 | 2): Partial<Record<FieldKey, FieldError>> {
  const e: Partial<Record<FieldKey, FieldError>> = {};
  if (step === 1) {
    if (!f.title.trim()) e.title = 'required';
    if (!f.first.name.trim()) e.firstName = 'required';
    if (!f.second.name.trim()) e.secondName = 'required';
    if (f.first.taxId.trim() && !VAT_ID.test(f.first.taxId.trim())) e.firstTax = 'taxId';
    if (f.second.taxId.trim() && !VAT_ID.test(f.second.taxId.trim())) e.secondTax = 'taxId';
    if (f.first.email.trim() && !EMAIL.test(f.first.email.trim())) e.firstEmail = 'email';
    if (f.second.email.trim() && !EMAIL.test(f.second.email.trim())) e.secondEmail = 'email';
  } else {
    if (!f.startDate) e.startDate = 'required';
    if (f.endDate && f.startDate && f.endDate <= f.startDate) e.endDate = 'dates';
  }
  return e;
}

export const totals = (f: ContractFormState) => {
  const value = Number(f.value) || 0;
  const tax = Math.round(value * (Number(f.vatRate) || 0)) / 100;
  return { value, tax, total: value + tax };
};

export const paymentsPercent = (f: ContractFormState) => Math.round(f.payments.reduce((s, p) => s + (Number(p.percent) || 0), 0) * 100) / 100;

export function durationMonths(start: string, end: string): number | null {
  if (!start || !end || end <= start) return null;
  const [y1, m1, d1] = start.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  return Math.max(1, Math.round((y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30));
}

const TERMINATION = /(إنهاء|الإنهاء|فسخ|terminat)/i;
export const hasTermination = (f: ContractFormState) => f.clauses.some((c) => c.clauseType === 'termination' || TERMINATION.test(`${c.title} ${c.content}`));

export interface DauobChecks {
  paymentsOk: boolean;
  paymentsPct: number;
  datesOk: boolean;
  termination: boolean;
}

export function dauobChecks(f: ContractFormState): DauobChecks {
  const pct = paymentsPercent(f);
  return { paymentsOk: f.payments.length === 0 || pct === 100, paymentsPct: pct, datesOk: !stepErrors(f, 2).endDate && Boolean(f.startDate), termination: hasTermination(f) };
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Follow-up tasks offered on the review step (created only when the contract is activated). */
export function followUpTasks(
  f: ContractFormState,
  todayIso: string,
  copy: { first: (what: string) => string; payment: (party: string, name: string) => string; renewal: (title: string) => string },
): TaskInput[] {
  const tasks: TaskInput[] = [];
  const firstOpen = f.firstObligations.find((o) => !o.completed && o.description.trim());
  if (firstOpen) tasks.push({ title: copy.first(firstOpen.description.trim()), priority: 'high', category: 'work', dueDate: firstOpen.dueDate ?? null, dueTime: null });
  for (const p of f.payments) {
    const remind = shiftIso(p.dueDate, -3);
    if (remind >= todayIso) tasks.push({ title: copy.payment(f.second.name.trim(), p.name.trim()), priority: 'medium', category: 'finance', dueDate: remind, dueTime: null });
  }
  if (f.endDate) {
    const decide = shiftIso(f.endDate, -30);
    tasks.push({ title: copy.renewal(f.title.trim()), priority: 'medium', category: 'work', dueDate: decide >= todayIso ? decide : todayIso, dueTime: null });
  }
  return tasks.map((t) => ({ ...t, title: t.title.slice(0, 200) }));
}

/** «2026-01-31» + 1 month → «2026-02-28» (the day is clamped to the month's length). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const day = Math.min(d, last);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The form for renewing a contract: same parties, terms and clauses; a new period of the same length in
 * months starting the day after the old end; payments moved by the same number of months; obligations reopened.
 */
export function renewalForm(f: ContractFormState, todayIso: string, stamp: string): ContractFormState {
  const months = durationMonths(f.startDate, f.endDate);
  const startDate = months ? shiftIso(f.endDate, 1) : todayIso;
  const endDate = months ? addMonths(f.endDate, months) : '';
  const reopen = (o: ObligationRow): ObligationRow => ({ id: `ob_${stamp}_${o.id}`, description: o.description });
  return {
    ...f,
    id: undefined,
    status: undefined,
    startDate,
    endDate,
    firstObligations: f.firstObligations.map(reopen),
    secondObligations: f.secondObligations.map(reopen),
    payments: f.payments.map((p, i) => ({ ...p, id: `pay_${p.percent}_${stamp}${i}`, dueDate: months ? addMonths(p.dueDate, months) : p.dueDate })),
  };
}

/** Splits stored obligations into the payment schedule and the real duties (for the printed contract). */
export function paymentRowsOf(c: Pick<Contract, 'obligations'>) {
  const payments: PaymentRow[] = [];
  const others: ContractObligation[] = [];
  for (const ob of c.obligations) {
    const m = ob.id.match(PAY_ID);
    if (m && ob.dueDate) payments.push({ id: ob.id, name: ob.description, percent: Number(m[1]), dueDate: ob.dueDate });
    else others.push(ob);
  }
  return { payments: payments.sort((a, b) => a.dueDate.localeCompare(b.dueDate)), others };
}

export const CLAUSE_TEMPLATE_KEYS = ['confidentiality', 'ip', 'termination', 'disputes', 'law'] as const;
export type ClauseTemplateKey = (typeof CLAUSE_TEMPLATE_KEYS)[number];

// Matched against titles only: a liability clause may well mention termination in its text.
const TOPICS: Record<ClauseTemplateKey, RegExp> = {
  confidentiality: /سريه|confidential/,
  ip: /الملكيه الفكريه|intellectual property/,
  termination: /انهاء|فسخ|terminat/,
  disputes: /نزاع|منازع|dispute/,
  law: /النظام|القانون|governing|\blaw\b/,
};

/** Suggested clause topics the contract already has, however its clauses are worded. */
export function coveredTemplates(clauses: ContractClause[]): Set<ClauseTemplateKey> {
  const covered = new Set<ClauseTemplateKey>();
  for (const clause of clauses) {
    if (clause.clauseType === 'confidentiality' || clause.clauseType === 'termination') covered.add(clause.clauseType);
    const title = normalize(clause.title);
    for (const key of CLAUSE_TEMPLATE_KEYS) if (TOPICS[key].test(title)) covered.add(key);
  }
  return covered;
}

/** «[يُحدد]» gaps Dauob left for the user: they would otherwise be printed as they are. */
export function openTerms(f: ContractFormState): number {
  const all = [f.scope, ...f.clauses.map((c) => c.content), ...f.firstObligations.map((o) => o.description), ...f.secondObligations.map((o) => o.description)];
  return all.join('\n').match(OPEN_TERM)?.length ?? 0;
}

const OPEN_TERM = /\[(?:يُحدد|يحدد|to be set)\]/gi;

/** Text around the open «[يُحدد]» gaps: the paper contract draws a blank line between the parts. */
export function splitOpenTerms(text: string): string[] {
  return text.split(OPEN_TERM);
}

/** The clause that restates the scope of work, so the paper prints one scope heading, not two. */
export function scopeClauseId(clauses: ContractClause[]): string | undefined {
  return clauses.find((c) => /نطاق (العمل|الخدم|الاعمال)|scope of (work|services)/.test(normalize(c.title)))?.id;
}

/** A stable reference for the paper contract, taken from what is already stored. */
export function contractRef(c: Pick<Contract, 'id' | 'createdAt'>): string {
  return `CN-${c.createdAt.slice(0, 4)}-${c.id.replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase()}`;
}
