import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ONBOARDING_PROFILE } from '../../hooks/useOnboardingProfile';
import { activeLimitCount, draftChanges, draftFrom, initialOf, isDraftDirty } from './settingsModel';

test('initialOf takes the first letter of the name', () => {
  assert.equal(initialOf('عبدالعزيز مشنوي'), 'ع');
  assert.equal(initialOf('  sara ali'), 'S');
  assert.equal(initialOf(''), '');
  assert.equal(initialOf(null), '');
});

test('activeLimitCount matches the rows of the Limits card', () => {
  assert.equal(activeLimitCount(DEFAULT_ONBOARDING_PROFILE), 4);
  assert.equal(activeLimitCount({ ...DEFAULT_ONBOARDING_PROFILE, maxDiscount: 0 }), 3);
  assert.equal(
    activeLimitCount({ maxDiscount: 0, rules: { ...DEFAULT_ONBOARDING_PROFILE.rules, remindInvoices: false } }),
    2,
  );
});

test('isDraftDirty ignores surrounding spaces', () => {
  const saved = draftFrom('Sara', { businessName: 'Studio', businessType: 'design', teamSize: 'solo' });
  assert.equal(isDraftDirty({ ...saved, displayName: ' Sara ' }, saved), false);
  assert.equal(isDraftDirty({ ...saved, businessName: 'Studio 2' }, saved), true);
  assert.equal(isDraftDirty({ ...saved, teamSize: 'small' }, saved), true);
});

test('draftChanges never saves an empty name', () => {
  const saved = draftFrom('Sara', { businessName: '', businessType: null, teamSize: null });
  assert.deepEqual(draftChanges({ ...saved, displayName: '  ' }, saved), { name: false, business: false });
  assert.deepEqual(draftChanges({ ...saved, displayName: 'Sara A.' }, saved), { name: true, business: false });
  assert.deepEqual(draftChanges({ ...saved, businessType: 'tech' }, saved), { name: false, business: true });
});
