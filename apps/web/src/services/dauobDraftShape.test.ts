import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeContractDraft, withOwnerParty } from './dauobDraftShape';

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
