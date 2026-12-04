import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasOptedOut, isAddress, reachFor } from './clientReach';

const whatsapp = { channel: 'whatsapp' as const, thread: 'whatsapp:966551234567' };

test('only the owner’s channel is offered', () => {
  assert.deepEqual(reachFor(whatsapp, undefined, 'calls', false), { call: 'tel:+966551234567' });
  assert.deepEqual(reachFor(whatsapp, undefined, 'messages', false), { message: 'https://wa.me/966551234567' });
  assert.deepEqual(Object.keys(reachFor(whatsapp, undefined, 'both', false)), ['call', 'message']);
});

test('a client who asked to be left alone is never offered a message', () => {
  assert.deepEqual(reachFor(whatsapp, undefined, 'messages', true), {});
  assert.equal(hasOptedOut(['whatsapp:966551234567'], { phone: '055 123 4567' }), true);
  assert.equal(hasOptedOut(['gmail:pay@nokhba.sa'], { email: 'Pay@Nokhba.sa' }), true);
  assert.equal(hasOptedOut(['gmail:pay@nokhba.sa'], { phone: '0551234567' }), false);
});

test('an excluded entry must look like an address', () => {
  assert.ok(isAddress('a@b.sa') && isAddress('+966 55 123 4567'));
  assert.ok(!isAddress('محمد') && !isAddress('12'));
});
