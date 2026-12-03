// Clauses and contract templates the owner saved to reuse. A template keeps the wording and the money
// rules only: no client, no value, no dates. Pure, and tested in contractLibrary.test.ts.
import type { ContractFormState } from '../screens/contracts/contractFormModel';
import { normalize } from '../screens/dauob/dauobModel';
import type { ContractClause, ContractType } from '../types/business';

export type ClauseBody = Omit<ContractClause, 'id'>;

export interface SavedClause extends ClauseBody {
  id: string;
}

export interface TemplateBody {
  contractType: ContractType;
  description: string;
  scope: string;
  currency: string;
  vatRate: number;
  noticeDays: number;
  firstObligations: string[];
  secondObligations: string[];
  payments: { name: string; percent: number }[];
  clauses: ClauseBody[];
}

export interface SavedTemplate extends TemplateBody {
  id: string;
  name: string;
}

export interface ContractLibrary {
  clauses: SavedClause[];
  templates: SavedTemplate[];
}

export const LIBRARY_LIMITS = { clauses: 50, templates: 20, name: 80 } as const;
export const EMPTY_LIBRARY: ContractLibrary = { clauses: [], templates: [] };
export const libraryStorageKey = (ownerId: string) => `daab-contract-library:${ownerId}`;

const isText = (v: unknown): v is string => typeof v === 'string';

/** What was stored, dropping anything that is not a whole record. */
export function parseLibrary(raw: string | null): ContractLibrary {
  if (!raw) return EMPTY_LIBRARY;
  try {
    const stored = JSON.parse(raw) as Partial<ContractLibrary>;
    return {
      clauses: (Array.isArray(stored.clauses) ? stored.clauses : []).filter((c) => c && isText(c.id) && isText(c.title) && isText(c.content)),
      templates: (Array.isArray(stored.templates) ? stored.templates : []).filter(
        (t) => t && isText(t.id) && isText(t.name) && Array.isArray(t.clauses) && Array.isArray(t.payments) && Array.isArray(t.firstObligations) && Array.isArray(t.secondObligations),
      ),
    };
  } catch {
    return EMPTY_LIBRARY;
  }
}

const same = (a: string, b: string) => normalize(a.trim()) === normalize(b.trim());

/** Saving a clause under a title already saved replaces it. Null when nothing to save or no room. */
export function saveClause(library: ContractLibrary, clause: ClauseBody, id: string): ContractLibrary | null {
  const title = clause.title.trim();
  const content = clause.content.trim();
  if (!title || !content) return null;
  const existing = library.clauses.find((c) => same(c.title, title));
  if (!existing && library.clauses.length >= LIBRARY_LIMITS.clauses) return null;
  const saved: SavedClause = { id: existing?.id ?? id, title, content, clauseType: clause.clauseType };
  return { ...library, clauses: existing ? library.clauses.map((c) => (c === existing ? saved : c)) : [...library.clauses, saved] };
}

export const isClauseSaved = (library: ContractLibrary, clause: ClauseBody) =>
  library.clauses.some((c) => same(c.title, clause.title) && c.content === clause.content.trim());

export function templateBody(form: ContractFormState): TemplateBody {
  const duties = (rows: ContractFormState['firstObligations']) => rows.map((o) => o.description.trim()).filter(Boolean);
  return {
    contractType: form.contractType,
    description: form.description.trim(),
    scope: form.scope.trim(),
    currency: form.currency,
    vatRate: form.vatRate,
    noticeDays: form.noticeDays,
    firstObligations: duties(form.firstObligations),
    secondObligations: duties(form.secondObligations),
    payments: form.payments.map((p) => ({ name: p.name.trim(), percent: p.percent })),
    clauses: form.clauses.filter((c) => c.title.trim() || c.content.trim()).map(({ title, content, clauseType }) => ({ title, content, clauseType })),
  };
}

/** Saving under a name already saved replaces that template. Null when unnamed or no room. */
export function saveTemplate(library: ContractLibrary, name: string, form: ContractFormState, id: string): ContractLibrary | null {
  const title = name.trim().slice(0, LIBRARY_LIMITS.name);
  if (!title) return null;
  const existing = library.templates.find((t) => same(t.name, title));
  if (!existing && library.templates.length >= LIBRARY_LIMITS.templates) return null;
  const saved: SavedTemplate = { ...templateBody(form), id: existing?.id ?? id, name: title };
  return { ...library, templates: existing ? library.templates.map((t) => (t === existing ? saved : t)) : [...library.templates, saved] };
}

export const removeClause = (library: ContractLibrary, id: string): ContractLibrary => ({ ...library, clauses: library.clauses.filter((c) => c.id !== id) });
export const removeTemplate = (library: ContractLibrary, id: string): ContractLibrary => ({ ...library, templates: library.templates.filter((t) => t.id !== id) });

/** Whether applying a template would write over something the user already typed. */
export const hasTemplateContent = (form: ContractFormState) => {
  const body = templateBody(form);
  return Boolean(body.description || body.scope || body.clauses.length || body.payments.length || body.firstObligations.length || body.secondObligations.length);
};

/** The form changes a template makes. The parties, title, value and dates stay as they are. */
export function applyTemplate(form: ContractFormState, template: TemplateBody, newId: (prefix: string) => string): Partial<ContractFormState> {
  return {
    contractType: template.contractType,
    description: template.description,
    scope: template.scope,
    currency: template.currency,
    vatRate: template.vatRate,
    noticeDays: template.noticeDays,
    firstObligations: template.firstObligations.map((description) => ({ id: newId('ob'), description })),
    secondObligations: template.secondObligations.map((description) => ({ id: newId('ob'), description })),
    // The first payment falls due at the start and the others at the end, until the user moves them.
    payments: template.payments.map((p, i) => ({ id: newId('p'), name: p.name, percent: p.percent, dueDate: i === 0 ? form.startDate : form.endDate || form.startDate })),
    clauses: template.clauses.map((c) => ({ ...c, id: newId('cl') })),
  };
}
