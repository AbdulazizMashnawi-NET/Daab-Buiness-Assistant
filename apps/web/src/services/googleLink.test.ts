import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disconnectGoogle, googleStatus, readGoogleReturn, withoutGoogleReturn } from './googleLink';

test('only Google’s own answers are read, and the address drops them', () => {
  assert.equal(readGoogleReturn('?integration=google_connected'), 'connected');
  assert.equal(readGoogleReturn('?integration=google_scopes'), 'scopes');
  assert.equal(readGoogleReturn('?integration=other'), null);
  assert.equal(readGoogleReturn(''), null);
  assert.equal(withoutGoogleReturn({ pathname: '/', search: '?integration=google_connected&lang=en', hash: '' }), '/?lang=en');
  assert.equal(withoutGoogleReturn({ pathname: '/', search: '?integration=google_error', hash: '' }), '/');
});

test('a failed status is unknown, and a failed removal is reported', async () => {
  const answer = (status: number, body: unknown = {}) => async () => Response.json(body, { status });
  const google = { available: true, connected: true, email: 'me@gmail.com' };
  assert.deepEqual(await googleStatus(answer(200, { google })), google);
  assert.equal(await googleStatus(answer(502)), null);
  assert.equal(await disconnectGoogle(answer(200)), true);
  assert.equal(await disconnectGoogle(answer(503)), true);
  assert.equal(await disconnectGoogle(answer(502)), false);
});
