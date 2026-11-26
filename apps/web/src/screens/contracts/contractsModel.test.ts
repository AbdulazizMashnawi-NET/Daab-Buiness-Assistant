import assert from 'node:assert/strict';
import test from 'node:test';
import type { Contract } from '../../types/business';
import { buildTimeline, durationMonths, filterCounts, flaggedClauseIds, isEndingSoon, matchesFilter, sortContracts } from './contractsModel';

const TODAY = '2026-11-26';

function contract(id: string, status: Contract['status'], endDate: string | null, extra: Partial<Contract> = {}): Contract {
  return {
    id, ownerId: 'guest', title: id, status, firstParty: { name: 'Me', role: 'vendor' }, secondParty: { name: `P ${id}`, role: 'client' },
    financialTerms: { totalValue: 1000, currency: 'SAR' }, startDate: '2026-06-03', endDate,
    obligations: [], clauses: [], attachments: [], relatedInvoiceIds: [], createdAt: '2026-06-01', updatedAt: '2026-06-01', ...extra,
  };
}

const LIST = [
  contract('madar', 'active', '2026-12-03'),
  contract('rowad', 'active', '2027-06-30'),
  contract('draft', 'draft', null),
  contract('ward', 'active', '2026-12-20'),
  contract('old', 'completed', '2026-01-01'),
];

test('ending soon means active and within 30 days', () => {
  assert.equal(isEndingSoon(LIST[0], TODAY), true);
  assert.equal(isEndingSoon(LIST[1], TODAY), false);
  assert.equal(isEndingSoon(LIST[4], TODAY), false);
});

test('filter counts follow the design (active excludes ending soon)', () => {
  const counts = filterCounts(LIST, TODAY);
  assert.deepEqual([counts.all, counts.active, counts.expiring, counts.draft, counts.completed], [5, 1, 2, 1, 1]);
  assert.equal(matchesFilter(LIST[3], 'expiring', TODAY), true);
});

test('sort: ending soon first, nearest end first', () => {
  assert.deepEqual(sortContracts(LIST, TODAY).map((c) => c.id), ['madar', 'ward', 'rowad', 'draft', 'old']);
});

test('duration in months', () => {
  assert.equal(durationMonths(LIST[0]), 6);
  assert.equal(durationMonths(LIST[2]), null);
});

test('auto-renewal clauses are flagged', () => {
  const ids = flaggedClauseIds([
    { id: 'a', title: 'البند السابع: المدة والتجديد', content: 'مدة هذا العقد ستة أشهر، ويتجدد تلقائيًا ما لم يُخطر أحد الطرفين' },
    { id: 'b', title: 'Payment', content: 'Paid in two instalments.' },
    { id: 'c', title: 'Term', content: 'This agreement renews automatically each year.' },
  ]);
  assert.deepEqual([...ids], ['a', 'c']);
});

test('timeline: past done, first upcoming is next, end last', () => {
  const c = contract('t', 'active', '2026-12-03', {
    obligations: [
      { id: 'o1', description: 'الدفعة الثانية', responsibleParty: 'x', dueDate: '2026-09-03', completed: true },
      { id: 'o2', description: 'آخر موعد للإشعار', responsibleParty: 'x', dueDate: '2026-11-29' },
      { id: 'o3', description: 'بدون تاريخ', responsibleParty: 'x' },
    ],
  });
  const tl = buildTimeline(c, TODAY, { start: 'start', end: 'end' });
  assert.deepEqual(tl.map((i) => [i.id, i.state]), [['start', 'done'], ['o1', 'done'], ['o2', 'next'], ['end', 'end']]);
});
