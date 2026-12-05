import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disconnectGoogle, googleConnectUrl, googleStatus, readGoogleReturn, withoutGoogleReturn } from './googleLink';

test('only Google’s own answers are read, and the address drops them', () => {
  assert.deepEqual(readGoogleReturn('?integration=gmail_connected'), { service: 'gmail', result: 'connected' });
  assert.deepEqual(readGoogleReturn('?integration=calendar_scopes'), { service: 'calendar', result: 'scopes' });
  assert.deepEqual(readGoogleReturn('?integration=google_error'), { service: null, result: 'error' });
  assert.equal(readGoogleReturn('?integration=drive_connected'), null);
  assert.equal(readGoogleReturn('?integration=gmail_other'), null);
  assert.equal(readGoogleReturn(''), null);
  assert.equal(withoutGoogleReturn({ pathname: '/', search: '?integration=gmail_connected&lang=en', hash: '' }), '/?lang=en');
  assert.equal(withoutGoogleReturn({ pathname: '/', search: '?integration=google_error', hash: '' }), '/');
});

test('a failed status is unknown, a failed removal is reported, and each call names its service', async () => {
  const asked: string[] = [];
  const answer = (status: number, body: unknown = {}) => async (url: unknown) => (asked.push(String(url)), Response.json(body, { status }));
  const link = { connected: true, email: 'me@gmail.com', joint: false };
  const google = { available: true, gmail: link, calendar: { connected: false, email: null, joint: false } };
  assert.deepEqual(await googleStatus(answer(200, { google })), google);
  assert.equal(await googleStatus(answer(502)), null);
  assert.equal(await disconnectGoogle('calendar', answer(200)), true);
  assert.equal(await disconnectGoogle(undefined, answer(503)), true);
  assert.equal(await disconnectGoogle(undefined, answer(502)), false);
  await googleConnectUrl('gmail', answer(200));
  assert.deepEqual(asked.slice(2), ['/api/integrations/google/calendar', '/api/integrations/google', '/api/integrations/google', '/api/auth/google/url?service=gmail']);
});
