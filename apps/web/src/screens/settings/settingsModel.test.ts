import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ONBOARDING_PROFILE } from '../../hooks/useOnboardingProfile';
import { activeLimitCount, clientFacingName, draftChanges, draftFrom, initialOf } from './settingsModel';

test('initialOf takes the first letter of the name', () => {
  assert.equal(initialOf('عبدالعزيز مشنوي'), 'ع');
  assert.equal(initialOf('  sara ali'), 'S');
  assert.equal(initialOf(''), '');
  assert.equal(initialOf(null), '');
});

test('activeLimitCount matches the rows of the Limits card', () => {
  assert.equal(activeLimitCount(DEFAULT_ONBOARDING_PROFILE), 4);
  assert.equal(activeLimitCount({ rules: { ...DEFAULT_ONBOARDING_PROFILE.rules, remindInvoices: false } }), 3);
});

test('draftChanges tells the cards apart and ignores surrounding spaces', () => {
  const saved = draftFrom('Sara', { businessName: 'Studio', businessType: 'design', teamSize: 'solo' });
  const none = { name: false, message: false, business: false };
  assert.deepEqual(draftChanges({ ...saved, displayName: ' Sara ', introName: '  ' }, saved), none);
  assert.deepEqual(draftChanges({ ...saved, displayName: 'Sara A.' }, saved), { ...none, name: true });
  assert.deepEqual(draftChanges({ ...saved, introName: 'Sara Studio' }, saved), { ...none, message: true });
  assert.deepEqual(draftChanges({ ...saved, teamSize: 'small' }, saved), { ...none, business: true });
});

test('draftChanges never saves an empty account name', () => {
  const saved = draftFrom('Sara', { businessName: '', businessType: null, teamSize: null });
  assert.equal(draftChanges({ ...saved, displayName: '  ' }, saved).name, false);
});

test('clientFacingName falls back from the message name to the business, then the account', () => {
  assert.equal(clientFacingName(' Sara Studio ', 'Studio', 'Sara'), 'Sara Studio');
  assert.equal(clientFacingName('  ', 'Studio', 'Sara'), 'Studio');
  assert.equal(clientFacingName(undefined, '', 'Sara'), 'Sara');
  assert.equal(clientFacingName(undefined, '', null), '');
});
