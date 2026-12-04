import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ONBOARDING_PROFILE } from '../../hooks/useOnboardingProfile';
import { accountNameToSave, activeLimitCount, clientFacingName, initialOf } from './settingsModel';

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

test('clientFacingName falls back from the message name to the business, then the account', () => {
  assert.equal(clientFacingName(' Sara Studio ', 'Studio', 'Sara'), 'Sara Studio');
  assert.equal(clientFacingName('  ', 'Studio', 'Sara'), 'Studio');
  assert.equal(clientFacingName(undefined, '', 'Sara'), 'Sara');
  assert.equal(clientFacingName(undefined, '', null), '');
});

test('accountNameToSave sends a changed name once and never an empty one', () => {
  assert.equal(accountNameToSave(' Sara A. ', 'Sara'), 'Sara A.');
  assert.equal(accountNameToSave('Sara ', 'Sara'), null);
  assert.equal(accountNameToSave('   ', 'Sara'), null);
});
