import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyForm } from '../screens/contracts/contractFormModel';
import { applyTemplate, EMPTY_LIBRARY, hasTemplateContent, LIBRARY_LIMITS, parseLibrary, saveClause, saveTemplate } from './contractLibrary';

const owner = { name: 'دأب', taxId: '', email: '', phone: '', address: '' };
const filled = () => ({
  ...emptyForm(owner, '2026-12-04'),
  title: 'عقد شركة النخبة',
  scope: 'تصميم',
  second: { name: 'شركة النخبة', taxId: '', email: 'a@b.co', phone: '', address: '' },
  value: 5000,
  endDate: '2027-01-04',
  secondObligations: [{ id: 'o1', description: 'تسليم المحتوى', dueDate: '2026-12-10', completed: true }],
  payments: [
    { id: 'p1', name: 'مقدم', percent: 50, dueDate: '2026-12-05' },
    { id: 'p2', name: 'ختام', percent: 50, dueDate: '2027-01-01' },
  ],
  clauses: [{ id: 'c1', title: 'السرية', content: 'نص', clauseType: 'confidentiality' as const }],
});

test('a template keeps the wording and drops the client, the value and the dates', () => {
  const template = saveTemplate(EMPTY_LIBRARY, 'خدمات', filled(), 't1')!.templates[0];
  const stored = JSON.stringify(template);
  for (const private_ of ['النخبة', 'a@b.co', '5000', '2026-12-05', '2026-12-10', 'completed', 'c1']) assert.ok(!stored.includes(private_), private_);
  let n = 0;
  const patch = applyTemplate({ ...emptyForm(owner, '2027-03-01'), endDate: '2027-04-01' }, template, (p) => `${p}_${(n += 1)}`);
  assert.deepEqual(patch.payments!.map((p) => p.dueDate), ['2027-03-01', '2027-04-01']);
  assert.equal(new Set([...patch.clauses!, ...patch.payments!, ...patch.secondObligations!].map((r) => r.id)).size, 4);
  assert.ok(!('second' in patch) && !('value' in patch) && !('title' in patch));
});

test('saving under the same name replaces, and a full library refuses a new one', () => {
  let library = saveClause(EMPTY_LIBRARY, { title: 'السرية', content: 'أ', clauseType: 'general' }, 'a')!;
  library = saveClause(library, { title: ' السريه ', content: 'ب', clauseType: 'general' }, 'b')!;
  assert.deepEqual(library.clauses.map((c) => [c.id, c.content]), [['a', 'ب']]);
  assert.equal(saveClause(library, { title: 'فارغ', content: '  ', clauseType: 'general' }, 'x'), null);
  for (let i = 1; i < LIBRARY_LIMITS.clauses; i += 1) library = saveClause(library, { title: `بند ${i}`, content: 'نص', clauseType: 'general' }, `c${i}`)!;
  assert.equal(saveClause(library, { title: 'زائد', content: 'نص', clauseType: 'general' }, 'z'), null);
});

test('broken storage reads as an empty library, and an empty form has nothing to overwrite', () => {
  assert.deepEqual(parseLibrary('{oops'), EMPTY_LIBRARY);
  assert.deepEqual(parseLibrary(JSON.stringify({ clauses: [{ id: 1 }], templates: [{ id: 't', name: 'x' }] })), EMPTY_LIBRARY);
  assert.equal(hasTemplateContent(emptyForm(owner, '2026-12-04')), false);
  assert.equal(hasTemplateContent(filled()), true);
});
