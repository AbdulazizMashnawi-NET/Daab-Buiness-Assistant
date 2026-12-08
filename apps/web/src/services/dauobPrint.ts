// Which invoice or contract the owner means when he asks Dauob to print one («اطبع الفاتورة 1042»,
// «اطبع عقد الصيانة»). Read only: the answer is a card he taps to print, nothing changes.
import type { Contract, Invoice } from '../types/business';
import { normalize } from '../screens/dauob/dauobModel';

export type PrintKind = 'invoice' | 'contract';
export type PrintMatch = { kind: PrintKind; id: string; label: string };

/** Words that name the kind of document, not which one. */
const GENERIC = new Set(['عقد', 'فاتوره', 'رقم', 'اطبع', 'طباعه', 'contract', 'invoice', 'the', 'no', 'number', 'print']);

/** «الصيانة» and «صيانة» are the same word here. */
const bare = (word: string) => (word.length > 3 && word.startsWith('ال') ? word.slice(2) : word);
const words = (text: string) => normalize(text).replace(/[#«»"'.,،:()-]/g, ' ').split(/\s+/).filter(Boolean).map(bare);

/** A name sent back to the model: contact details someone typed into a title stay out. */
const shown = (text: string) =>
  text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '…')
    .replace(/\+?[\d٠-٩](?:[ -]?[\d٠-٩]){8,}/g, '…')
    .slice(0, 80);

const MAX_NAMED = 5;

export function findPrintable(
  record: string,
  kind: PrintKind | undefined,
  data: { invoices: Invoice[]; contracts: Contract[] },
): { match: PrintMatch; error?: undefined } | { match?: undefined; error: string } {
  // «١٠٤٢» is 1042.
  record = record.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  // «عقد النخبة» is the contract even when the model did not say so.
  const all = words(record);
  kind ??= all.some((w) => w === 'عقد' || w === 'contract') ? 'contract' : all.some((w) => w === 'فاتوره' || w === 'invoice') ? 'invoice' : undefined;
  const asked = words(record).filter((w) => !GENERIC.has(w) && !GENERIC.has(`ال${w}`));
  const digits = record.replace(/\D/g, '');
  if (!asked.length && !digits) return { error: 'Ask which invoice (its number or client) or which contract (its title or client) he wants printed.' };
  const fits = (...fields: string[]) => {
    const have = words(fields.join(' '));
    return asked.length > 0 && asked.every((w) => have.some((h) => h.includes(w)));
  };

  const invoices = kind === 'contract' ? [] : invoices_(data.invoices, digits, fits);
  const contracts = kind === 'invoice' || (invoices.length && digits) ? [] : data.contracts.filter((c) => fits(c.title, c.secondParty.name));
  const found: PrintMatch[] = [
    ...invoices.map((i) => ({ kind: 'invoice' as const, id: i.id, label: i.invoiceNumber })),
    ...contracts.map((c) => ({ kind: 'contract' as const, id: c.id, label: c.title })),
  ];
  if (found.length === 1) return { match: found[0] };
  if (!found.length) return { error: 'No invoice or contract matches that. List the records and ask which one he means.' };
  const names = [
    ...invoices.slice(0, MAX_NAMED).map((i) => `invoice ${i.invoiceNumber} (${shown(i.client.name)})`),
    ...contracts.slice(0, MAX_NAMED).map((c) => `contract «${shown(c.title)}» (${shown(c.secondParty.name)})`),
  ].slice(0, MAX_NAMED);
  return { error: `Several match: ${names.join('; ')}${found.length > names.length ? '; and more' : ''}. Ask him which one, naming them.` };
}

/** By number when he gave one, otherwise by the client's name. */
function invoices_(invoices: Invoice[], digits: string, fits: (...fields: string[]) => boolean): Invoice[] {
  if (digits) {
    const byNumber = invoices.filter((i) => i.invoiceNumber.replace(/\D/g, '') === digits);
    if (byNumber.length) return byNumber;
  }
  return invoices.filter((i) => fits(i.client.name));
}
