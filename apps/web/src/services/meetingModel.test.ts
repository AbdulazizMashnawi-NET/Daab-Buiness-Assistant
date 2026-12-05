import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeSlots, instant, isTentative, meetingDraft, meetingFacts, meetingReply, overlapping, ownerTimes, replyKind, replyText, rfc3339, riyadhSlot, withTime } from './meetingModel';

// Sunday 6 December 2026, 10:00 in Riyadh.
const now = new Date('2026-12-06T07:00:00Z');
const facts = (text: string, date = '2026-12-06T07:00:00Z') => meetingFacts({ text, date }, now);

test('a mail asking to meet gives its day and hour', () => {
  assert.deepEqual(facts('ممكن نحدد موعد يوم الخميس الساعة ٤ العصر؟'), { asks: true, date: '2026-12-10', time: '16:00', dates: ['2026-12-10'], times: ['16:00'] });
  assert.deepEqual(facts('Can we meet on December 14 at 11:30 am?').time, '11:30');
  assert.equal(facts('نجتمع بكرة الساعة 14:00').date, '2026-12-07');
  assert.equal(facts('اجتماع 15/12/2026 الساعة عشر ونص صباحا').time, '10:30');
  assert.equal(facts('اجتماع بعد بكرة الساعة 1 الظهر').time, '13:00');
});

test('an hour that can be read two ways is left to the owner', () => {
  const f = facts('ابغى موعد الاثنين الساعة 5');
  assert.equal(f.time, undefined);
  assert.deepEqual(f.times, ['05:00', '17:00']);
  assert.equal(f.date, '2026-12-07');
});

test('several days or hours are choices, not a guess', () => {
  const f = facts('موعدنا الاثنين أو الثلاثاء الساعة 3 العصر أو الساعة 8 مساء');
  assert.equal(f.date, undefined);
  assert.deepEqual(f.dates, ['2026-12-07', '2026-12-08']);
  assert.equal(f.time, undefined);
  assert.deepEqual(f.times, ['15:00', '20:00']);
});

test('days count from when the mail was sent, and passed ones are not offered', () => {
  assert.equal(facts('نلتقي بكرة', '2026-12-07T21:30:00Z').date, '2026-12-09');
  const old = facts('نلتقي بكرة', '2026-12-01T07:00:00Z');
  assert.equal(old.date, undefined);
  assert.deepEqual(old.dates, []);
  // Written on a Sunday, «الأحد» may be that day or a week later.
  assert.deepEqual(facts('نلتقي الأحد').dates, ['2026-12-06', '2026-12-13']);
});

test('deadlines, prices and quoted history are not appointments', () => {
  assert.equal(facts('موعد التسليم 20 ديسمبر').asks, false);
  assert.equal(facts('المبلغ 4500 ريال لمدة 3 أشهر').asks, false);
  assert.deepEqual(facts('شكرا\n> نجتمع الاثنين الساعة 3 م').times, []);
});

test('times are Riyadh’s', () => {
  const at = instant({ date: '2026-12-10', time: '00:30' });
  assert.equal(new Date(at).toISOString(), '2026-12-09T21:30:00.000Z');
  assert.equal(rfc3339(at), '2026-12-10T00:30:00+03:00');
  assert.deepEqual(riyadhSlot(at), { date: '2026-12-10', time: '00:30' });
});

test('free times skip what is taken and the weekend', () => {
  const taken = [{ title: 'x', start: instant({ date: '2026-12-10', time: '09:00' }), end: instant({ date: '2026-12-10', time: '17:00' }) }];
  const free = freeSlots(taken, { date: '2026-12-10', time: '16:00' }, 60, now.getTime());
  assert.equal(free.length, 3);
  for (const s of free) {
    assert.ok(s.date >= '2026-12-13', s.date);
    assert.equal(overlapping(taken, instant(s), instant(s) + 3_600_000).length, 0);
  }
  // Touching is not clashing.
  assert.equal(overlapping(taken, instant({ date: '2026-12-10', time: '17:00' }), instant({ date: '2026-12-10', time: '18:00' })).length, 0);
});

test('the reply asks whether the time suits', () => {
  const text = meetingReply('asked', { date: '2026-12-10', time: '16:00' }, 'ar');
  assert.match(text, /الخميس/);
  assert.match(text, /4:00 م بتوقيت الرياض/);
  assert.match(text, /كذا مناسب لكم؟/);
});

test('a card takes the mail’s time, and the reply follows what he then picks', () => {
  const d = meetingDraft({ title: 'موعد', mailId: 'm1', mail: { text: 'نجتمع الخميس الساعة 4 العصر', date: '2026-12-06T07:00:00Z' }, now });
  assert.deepEqual([d.date, d.time, d.lang, d.sendReply, replyKind(d), isTentative(d)], ['2026-12-10', '16:00', 'ar', true, 'asked', true]);
  const other = { ...d, reply: 'كلامي', ...withTime({ ...d, reply: 'كلامي' }, { time: '10:00' }) };
  assert.equal(replyKind(other), 'other');
  assert.match(replyText(other), /الوقت المطلوب ما يناسبنا[\s\S]*10:00 ص/);
});

test('an answer that names no new time confirms the set one', () => {
  const previous = { date: '2026-12-10', time: '16:00', minutes: 30, eventId: 'e' };
  const d = meetingDraft({ title: 'موعد', mailId: 'm2', mail: { text: 'تمام مناسب', date: '2026-12-06T07:00:00Z' }, previous, now });
  assert.deepEqual([d.date, d.time, d.minutes, replyKind(d), isTentative(d)], ['2026-12-10', '16:00', 30, 'confirmed', false]);
  // Another hour that is not clear is asked, not carried over.
  const unsure = meetingDraft({ title: 'موعد', mailId: 'm3', mail: { text: 'خلها الساعة 5', date: '2026-12-06T07:00:00Z' }, previous, now });
  assert.deepEqual([unsure.date, unsure.time, unsure.times], ['2026-12-10', '', ['05:00', '17:00']]);
});

test('an hour the model filled in is dropped unless his words say it', () => {
  assert.deepEqual(ownerTimes({ date: '2026-12-10', time: '17:00' }, 'ضيف موعد الخميس الساعة 5', ['ضيف موعد الخميس الساعة 5'], true, now), { date: '2026-12-10' });
  assert.deepEqual(ownerTimes({}, 'ضيف موعد بكرة الساعة 5 العصر', [], true, now), { date: '2026-12-07', time: '17:00' });
  assert.deepEqual(ownerTimes({ date: '2026-12-09', time: '09:00' }, 'ضيف موعد', ['ضيف موعد'], false, now), {});
});
