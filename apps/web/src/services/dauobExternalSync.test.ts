import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetExternal, resumeExternalSync, shouldSendSettings } from './dauobExternalSync';

const on = { channels: { gmail: true, whatsapp: false }, hasSettings: true };

test('client settings are sent only where a channel is set up for the account', () => {
  assert.equal(shouldSendSettings(null, true), false);
  assert.equal(shouldSendSettings({ channels: { gmail: false, whatsapp: false } }, true), false);
  assert.equal(shouldSendSettings(on, true), true);
  assert.equal(shouldSendSettings(on, false), false);
  assert.equal(shouldSendSettings({ ...on, hasSettings: false }, false), true);
});

test('erasing stops the sending until resumed, and only a kept record counts as failure', async () => {
  const answer = (status: number) => (async () => new Response('{}', { status })) as typeof fetch;
  for (const status of [200, 403, 404, 503]) assert.equal(await forgetExternal(answer(status)), true);
  for (const status of [401, 500]) assert.equal(await forgetExternal(answer(status)), false);
  assert.equal(shouldSendSettings(on, true), false);
  resumeExternalSync();
  assert.equal(shouldSendSettings(on, true), true);
});
