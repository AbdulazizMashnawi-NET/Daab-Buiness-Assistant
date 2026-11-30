import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identityLine } from '../../services/dauobExternal';
import { createInbound } from './inbound';
import { emptyState, memoryStore } from './store';

const profile = {
  ownerName: 'عبدالعزيز',
  autoReply: true,
  limits: { maxDiscount: 10, maxDeferralDays: 14 },
  contacts: [{ name: 'مؤسسة النخبة', phone: '0551234567', email: 'pay@nokhba.sa' }],
};

function setup(overrides: Partial<typeof profile> = {}) {
  const store = memoryStore({ ...emptyState(), profile: { ...profile, ...overrides } });
  const sent: string[] = [];
  const inbound = createInbound({
    store,
    understand: async () => {
      throw new Error('no model');
    },
    send: async (_channel, _to, text) => void sent.push(text),
  });
  let n = 0;
  const hear = (text: string, channel: 'whatsapp' | 'gmail' = 'whatsapp', from = '966551234567') =>
    inbound.handle({ channel, id: `m${(n += 1)}`, from, text });
  return { store, sent, inbound, hear };
}

test('a client is answered in Dauob’s name and the owner gets the brief', async () => {
  const { sent, hear } = setup();
  const event = await hear('حولنا المبلغ، مرفق الإيصال');
  assert.equal(event?.kind, 'payment_claim');
  assert.equal(event?.contact, 'مؤسسة النخبة');
  assert.ok(sent[0].startsWith(identityLine('عبدالعزيز', 'ar')));
});

test('no offer leaves before approval, and approval sends one within the limit', async () => {
  const { sent, hear, inbound } = setup();
  const asked = (await hear('نبي خصم 8%'))!;
  assert.equal(asked.kind, 'negotiation_request');
  assert.doesNotMatch(sent[0], /\d/);
  const decided = await inbound.decide(asked.id, true);
  assert.equal(decided.event?.negotiation?.offer, 5);
  assert.match(sent[1], /5%/);
  assert.ok(sent[1].startsWith(identityLine('عبدالعزيز', 'ar')));
  assert.equal((await inbound.decide(asked.id, true)).ok, false);
  // Past the limit he stops and goes back to the owner.
  const over = (await hear('لا، نبي 40%'))!;
  assert.equal(over.kind, 'negotiation_over_limit');
  assert.doesNotMatch(sent[2], /%/);
});

test('a dismissed request is never negotiated', async () => {
  const { sent, hear, inbound } = setup();
  const asked = (await hear('ممكن تأجيل 7 أيام'))!;
  assert.ok((await inbound.decide(asked.id, false)).ok);
  assert.equal(sent.length, 1);
});

test('with replies off nothing is sent; strangers’ mail is not kept; replies are capped', async () => {
  const off = setup({ autoReply: false });
  assert.equal((await off.hear('السلام عليكم'))?.reply, null);
  assert.equal(off.sent.length, 0);

  const on = setup();
  assert.equal(await on.hear('newsletter', 'gmail', 'news@shop.com'), null);
  assert.equal(on.store.read().events.length, 0);
  for (let i = 0; i < 8; i += 1) await on.hear('السلام عليكم');
  assert.equal(on.sent.length, 6);
});

test('the same delivery is handled once', async () => {
  const { inbound, sent } = setup();
  const message = { channel: 'whatsapp' as const, id: 'same', from: '966551234567', text: 'مرحبا' };
  await inbound.handle(message);
  assert.equal(await inbound.handle(message), null);
  assert.equal(sent.length, 1);
});

test('with replies off no client message reaches the model', async () => {
  let reads = 0;
  const inbound = createInbound({
    store: memoryStore({ ...emptyState(), profile: { ...profile, autoReply: false } }),
    understand: async () => {
      reads += 1;
      return { intent: 'other' };
    },
    send: async () => {
      throw new Error('nothing may be sent');
    },
  });
  const event = await inbound.handle({ channel: 'whatsapp', id: 'off', from: '966551234567', text: 'حولنا المبلغ' });
  assert.equal(event?.kind, 'payment_claim');
  assert.equal(reads, 0);
});
