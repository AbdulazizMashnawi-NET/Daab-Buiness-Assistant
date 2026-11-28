import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addMonths,
  contractFromForm,
  contractRef,
  coveredTemplates,
  dauobChecks,
  durationMonths,
  emptyForm,
  followUpTasks,
  formFromContract,
  paymentsPercent,
  scopeClauseId,
  splitOpenTerms,
  renewalForm,
  stepErrors,
  totals,
  type ContractFormState,
} from './contractFormModel';

const OWNER = { name: 'استوديو عبدالعزيز للتصميم', taxId: '310123456700003', email: 'a@daab.sa', phone: '', address: '' };
const TODAY = '2026-06-01';

function filled(): ContractFormState {
  return {
    ...emptyForm(OWNER, TODAY),
    title: 'عقد تصميم هوية بصرية',
    second: { name: 'استوديو مدار', taxId: '300123456789003', email: 'hello@madar.sa', phone: '', address: '' },
    firstObligations: [{ id: 'f1', description: 'تسليم المقترحات الأولى خلال 14 يوم' }],
    secondObligations: [{ id: 's1', description: 'سداد الدفعات في مواعيدها' }],
    value: 18000,
    payments: [
      { id: 'a', name: 'الدفعة الأولى', percent: 50, dueDate: '2026-06-03' },
      { id: 'b', name: 'الدفعة الثانية', percent: 50, dueDate: '2026-09-03' },
    ],
    startDate: '2026-06-03',
    endDate: '2026-12-03',
    clauses: [{ id: 'c1', title: 'السرية', content: 'نص', clauseType: 'confidentiality' }],
  };
}

test('step 1 validation: required names and title, VAT number format, email', () => {
  const f = emptyForm(OWNER, TODAY);
  assert.deepEqual(Object.keys(stepErrors(f, 1)).sort(), ['secondName', 'title']);
  const bad = { ...filled(), second: { ...filled().second, taxId: '30012345678', email: 'nope' } };
  assert.deepEqual(stepErrors(bad, 1), { secondTax: 'taxId', secondEmail: 'email' });
  assert.deepEqual(stepErrors(filled(), 1), {});
});

test('step 2 validation: end must be after start', () => {
  assert.deepEqual(stepErrors({ ...filled(), endDate: '2026-06-01' }, 2), { endDate: 'dates' });
  assert.deepEqual(stepErrors(filled(), 2), {});
});

test('money: VAT, total, payment percent, duration', () => {
  assert.deepEqual(totals(filled()), { value: 18000, tax: 2700, total: 20700 });
  assert.equal(paymentsPercent(filled()), 100);
  assert.equal(durationMonths('2026-06-03', '2026-12-03'), 6);
});

test('Dauob checks flag a missing termination clause and a bad payment total', () => {
  const checks = dauobChecks({ ...filled(), payments: [{ id: 'x', name: 'دفعة', percent: 60, dueDate: '2026-06-03' }] });
  assert.deepEqual(checks, { paymentsOk: false, paymentsPct: 60, datesOk: true, termination: false });
  assert.equal(dauobChecks({ ...filled(), clauses: [{ id: 't', title: 'الإنهاء', content: '...' }] }).termination, true);
});

test('payments round-trip through obligations', () => {
  const saved = contractFromForm(filled(), 'active', (n) => `${n} payments`);
  assert.equal(saved.financialTerms.paymentSchedule, '2 payments');
  assert.equal(saved.obligations.filter((o) => o.id.startsWith('pay_50_')).length, 2);
  const back = formFromContract({ ...saved, id: 'c' });
  assert.deepEqual(back.payments.map((p) => [p.name, p.percent, p.dueDate]), [['الدفعة الأولى', 50, '2026-06-03'], ['الدفعة الثانية', 50, '2026-09-03']]);
  assert.deepEqual(back.firstObligations.map((o) => o.description), ['تسليم المقترحات الأولى خلال 14 يوم']);
  assert.deepEqual(back.secondObligations.map((o) => o.description), ['سداد الدفعات في مواعيدها']);
  // Changing a percent keeps the payment id stable apart from the encoded percent.
  const changed = contractFromForm({ ...back, payments: back.payments.map((p, i) => (i === 0 ? { ...p, percent: 40 } : p)) }, 'active', () => '');
  assert.ok(changed.obligations.some((o) => o.id.startsWith('pay_40_')));
});

test('follow-up tasks: first deliverable, reminders 3 days before future payments, renewal 30 days before end', () => {
  const tasks = followUpTasks(filled(), TODAY, { first: (w) => `مهمة: ${w}`, payment: (p, n) => `${p} ${n}`, renewal: (t) => `تجديد ${t}` });
  assert.deepEqual(tasks.map((t) => [t.title, t.dueDate]), [
    ['مهمة: تسليم المقترحات الأولى خلال 14 يوم', null],
    ['استوديو مدار الدفعة الثانية', '2026-08-31'],
    ['تجديد عقد تصميم هوية بصرية', '2026-11-03'],
  ]);
});

test('renewal: same length in months, starts the day after the old end, payments move with it', () => {
  const r = renewalForm({ ...filled(), id: 'c1', status: 'active', startDate: '2026-11-27', endDate: '2027-05-27', payments: [{ id: 'pay_50_a', name: 'الدفعة الأولى', percent: 50, dueDate: '2026-11-27' }], firstObligations: [{ id: 'f1', description: 'تسليم', completed: true }] }, TODAY, 'x');
  assert.equal(r.id, undefined);
  assert.equal(r.status, undefined);
  assert.equal(r.startDate, '2027-05-28');
  assert.equal(r.endDate, '2027-11-27');
  assert.deepEqual(r.payments.map((p) => [p.id, p.dueDate]), [['pay_50_x0', '2027-05-27']]);
  assert.deepEqual(r.firstObligations, [{ id: 'ob_x_f1', description: 'تسليم' }]);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  // No end date: starts today, open-ended.
  assert.deepEqual([renewalForm({ ...filled(), endDate: '' }, TODAY, 'y').startDate, renewalForm({ ...filled(), endDate: '' }, TODAY, 'y').endDate], [TODAY, '']);
});

test('suggested clauses are hidden when the contract already covers the topic', () => {
  const titles = ['مدة العقد', 'حقوق الملكية الفكرية', 'السرية وعدم الإفصاح', 'إنهاء العقد', 'المسؤولية وحدودها', 'النظام الحاكم وتسوية النزاعات'];
  const covered = coveredTemplates(titles.map((title, i) => ({ id: String(i), title, content: 'x' })));
  assert.deepEqual([...covered].sort(), ['confidentiality', 'disputes', 'ip', 'law', 'termination']);
  assert.equal(coveredTemplates([{ id: 'a', title: 'المسؤولية', content: 'عند إنهاء العقد' }]).size, 0);
});

test('the paper contract: open gaps, the scope clause and the reference', () => {
  assert.deepEqual(splitOpenTerms('خلال [يُحدد] يومًا و[to be set] أيام'), ['خلال ', ' يومًا و', ' أيام']);
  assert.deepEqual(splitOpenTerms('بلا فراغات'), ['بلا فراغات']);
  const clause = (id: string, title: string) => ({ id, title, content: '' });
  assert.equal(scopeClauseId([clause('a', 'السرية'), clause('b', 'نطاق العمل والتسليم')]), 'b');
  assert.equal(scopeClauseId([clause('a', 'Scope of Services')]), 'a');
  assert.equal(scopeClauseId([clause('a', 'إنهاء العقد')]), undefined);
  assert.equal(contractRef({ id: 'con_1764370000abc', createdAt: '2026-11-29T02:00:00.000Z' }), 'CN-2026-00ABC');
});
