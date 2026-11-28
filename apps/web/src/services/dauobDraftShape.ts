// Turns the model's contract JSON into a safe draft. Pure, so the server and node:test share it.
// Nothing the model says is trusted: enums, dates, numbers and lengths are all checked here, the first
// party always comes from the user's own settings, and the result is always a draft.
import type { Contract, ContractClause, ContractType, DocumentParty } from '../types/business';

export type DauobDraft = Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>;

export const DRAFT_PROMPT_MAX = 2000;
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
const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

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
  options: { lang: 'en' | 'ar'; today: string; businessName: string },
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
  const payments = paymentRows(data.payments, startDate, endDate, secondName);

  return {
    title,
    contractType: CONTRACT_TYPES.includes(type) ? type : 'other',
    description: text(data.description, 300),
    scopeOfWork: text(data.scopeOfWork, 4000),
    status: 'draft',
    firstParty: { name: firstName, role: 'vendor' },
    secondParty: { name: secondName, role: 'client', ...contactOf(data) },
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
