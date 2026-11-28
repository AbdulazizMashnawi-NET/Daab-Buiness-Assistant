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
  return DATE.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};
const list = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, max).map(record) : []);

export function placeholderParty(lang: 'en' | 'ar', side: 'first' | 'second'): string {
  if (side === 'first') return lang === 'ar' ? 'منشأتك (يرجى المراجعة)' : 'Your business (please review)';
  return lang === 'ar' ? 'العميل (يرجى المراجعة)' : 'Client party (please review)';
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

  return {
    title,
    contractType: CONTRACT_TYPES.includes(type) ? type : 'other',
    description: text(data.description, 2000),
    scopeOfWork: text(data.scopeOfWork, 4000),
    status: 'draft',
    firstParty: { name: firstName, role: 'vendor' },
    secondParty: { name: secondName, role: 'client' },
    financialTerms: {
      totalValue: Number.isFinite(value) && value > 0 ? value : 0,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'SAR',
      vatRate: Number.isFinite(vat) && vat >= 0 && vat <= 100 ? vat : 15,
      paymentSchedule: text(terms.paymentSchedule, 500),
    },
    startDate: date(data.startDate) ?? today,
    endDate: date(data.endDate),
    obligations: list(data.obligations, 20)
      .map((o) => ({ description: text(o.description, 500), party: o.party, dueDate: date(o.dueDate) }))
      .filter((o) => o.description)
      .map((o, i) => ({
        id: `dob_${i + 1}`,
        description: o.description,
        responsibleParty: o.party === 'second' ? secondName : firstName,
        ...(o.dueDate ? { dueDate: o.dueDate } : {}),
        completed: false,
      })),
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
