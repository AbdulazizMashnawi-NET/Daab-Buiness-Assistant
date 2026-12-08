import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailProblem, nameProblem, passwordProblem } from './accountFields';

test('account fields say what is missing, and only a new password must meet the policy', () => {
  assert.equal(nameProblem('  '), 'name');
  assert.equal(emailProblem(''), 'email');
  assert.equal(emailProblem('name@company'), 'emailInvalid');
  assert.equal(emailProblem(' name@company.com '), undefined);
  assert.equal(passwordProblem('', false), 'password');
  assert.equal(passwordProblem('123', false), undefined);
  assert.equal(passwordProblem('123', true), 'passwordRules');
  assert.equal(passwordProblem('Daab2026!', true), undefined);
});
