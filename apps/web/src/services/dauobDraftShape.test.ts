import assert from 'node:assert/strict';
import test from 'node:test';
import { durationMonths } from '../screens/contracts/contractFormModel';
import { endOfTerm, sanitizeContractDraft, withOwnerParty } from './dauobDraftShape';

const options = { lang: 'ar' as const, today: '2026-11-28', businessName: 'استوديو نور' };

test('model output cannot set status, first party, ids or attachments', () => {
  const draft = sanitizeContractDraft(
    {
      title: 'عقد تصميم',
      status: 'active',
      firstParty: { name: 'Someone else' },
      attachments: [{ id: 'x' }],
      relatedInvoiceIds: ['inv'],
      obligations: [{ id: 'mine', description: 'تسليم', party: 'first' }],
    },
    options,
  );
  assert.equal(draft.status, 'draft');
  assert.equal(draft.firstParty.name, 'استوديو نور');
  assert.deepEqual(draft.attachments, []);
  assert.deepEqual(draft.relatedInvoiceIds, []);
  assert.equal(draft.obligations[0].id, 'dob_1');
  assert.equal(draft.obligations[0].responsibleParty, 'استوديو نور');
});

test('bad enums, numbers and dates fall back to safe values', () => {
  const draft = sanitizeContractDraft(
    {
      title: 'x',
      contractType: 'hack',
      financialTerms: { totalValue: -5, currency: 'riyal', vatRate: 500 },
      startDate: 'soon',
      endDate: '2026-99-99',
      clauses: [{ title: 'a', content: 'b', clauseType: 'nope' }, { title: '', content: 'dropped' }],
    },
    { ...options, businessName: '' },
  );
  assert.equal(draft.contractType, 'other');
  assert.deepEqual([draft.financialTerms.totalValue, draft.financialTerms.currency, draft.financialTerms.vatRate], [0, 'SAR', 15]);
  assert.equal(draft.startDate, '2026-11-28');
  assert.equal(draft.endDate, null);
  assert.equal(draft.clauses.length, 1);
  assert.equal(draft.clauses[0].clauseType, 'general');
  assert.equal(draft.firstParty.name, 'منشأتك (يرجى المراجعة)');
});

test('a reply without a title is rejected', () => {
  assert.throws(() => sanitizeContractDraft({}, options));
  assert.throws(() => sanitizeContractDraft(null, options));
});

test('the saved owner details replace the first party and its obligations', () => {
  const draft = sanitizeContractDraft({ title: 'x', obligations: [{ description: 'a', party: 'first' }, { description: 'b', party: 'second' }] }, { ...options, businessName: '' });
  const owned = withOwnerParty(draft, { name: 'استوديو نور', taxId: '300' });
  assert.equal(owned.firstParty.taxId, '300');
  assert.equal(owned.obligations[0].responsibleParty, 'استوديو نور');
  assert.equal(owned.obligations[1].responsibleParty, draft.secondParty.name);
  assert.equal(withOwnerParty(draft, { name: '' }), draft);
});

test('the end date is computed from the stated duration', () => {
  assert.equal(endOfTerm('2026-11-29', 2, 'month'), '2027-01-29');
  assert.equal(endOfTerm('2027-01-31', 1, 'month'), '2027-02-28');
  assert.equal(endOfTerm('2027-01-01', 2, 'year'), '2029-01-01');
  assert.equal(endOfTerm('2027-01-01', 10, 'day'), '2027-01-11');
  assert.equal(endOfTerm('2027-01-01', 0, 'month'), null);
  const draft = sanitizeContractDraft({ title: 'x', duration: { value: 3, unit: 'month' } }, options);
  assert.equal(durationMonths(draft.startDate, draft.endDate!), 3);
});

test('a stated end date wins; impossible or backward dates are dropped', () => {
  const stated = sanitizeContractDraft({ title: 'x', startDate: '2027-01-01', endDate: '2027-03-31', duration: { value: 1, unit: 'year' } }, options);
  assert.equal(stated.endDate, '2027-03-31');
  assert.equal(sanitizeContractDraft({ title: 'x', startDate: '2027-02-30' }, options).startDate, options.today);
  assert.equal(sanitizeContractDraft({ title: 'x', startDate: '2027-05-01', endDate: '2027-01-01' }, options).endDate, null);
});

test('a complete payment split becomes the form schedule', () => {
  const raw = { title: 'x', duration: { value: 3, unit: 'month' }, payments: [{ name: 'مقدم', percent: 50, due: 'signing' }, { name: 'عند التسليم', percent: 50, due: 'end' }] };
  const draft = sanitizeContractDraft(raw, options);
  assert.deepEqual(draft.obligations.map((o) => [o.id, o.dueDate]), [['pay_50_1', '2026-11-28'], ['pay_50_2', '2027-02-28']]);
  // Without an end date the second payment cannot be dated, so no half schedule is kept.
  assert.equal(sanitizeContractDraft({ ...raw, duration: undefined }, options).obligations.length, 0);
  assert.equal(sanitizeContractDraft({ ...raw, payments: [raw.payments[0]] }, options).obligations.length, 0);
});

test('the other side contact details are kept only when well formed', () => {
  const draft = sanitizeContractDraft({ title: 'x', secondPartyName: 'جبران', secondPartyPhone: '٠٥٥ ١٢٣ ٤٥٦٧', secondPartyEmail: 'nope', secondPartyTaxId: '123' }, options);
  assert.deepEqual(draft.secondParty, { name: 'جبران', role: 'client', phone: '0551234567' });
});
