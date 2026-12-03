import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openNewSession, removeSession, updateEntries, type ChatItem, type ChatStore } from './chatStore';
import { CLOUD_ENTRIES_MAX, cloudWrites, mergeCloud, toCloud, type CloudState } from './chatSync';

const at = (minute: number) => new Date(2026, 11, 3, 10, minute);
const blank = (id: string): ChatStore<ChatItem> => ({ activeId: id, sessions: [{ id, title: '', updatedAt: at(0).toISOString(), entries: [] }] });
const said = (store: ChatStore<ChatItem>, text: string, minute: number) =>
  updateEntries(store, store.activeId, (prev) => [...prev, { id: `m${minute}`, role: 'user', text }], at(minute));
const known = (store: ChatStore<ChatItem>): CloudState => new Map(cloudWrites(store, new Map()).map((c) => [c.id, c]));

test('a conversation travels once, and again after an edit in place', () => {
  const phone = said(blank('a'), 'هلا', 1);
  const [sent] = cloudWrites(phone, new Map());
  assert.equal(sent.title, 'هلا');
  const cloud = known(phone);
  assert.deepEqual(cloudWrites(phone, cloud), []);
  const edited = updateEntries(phone, 'a', (prev) => prev.map((e) => ({ ...e, text: 'هلا والله' })), at(2));
  assert.equal(edited.sessions[0].updatedAt, phone.sessions[0].updatedAt);
  assert.equal(cloudWrites(edited, cloud).length, 1);
  assert.equal(updateEntries(phone, 'a', (prev) => prev.map((e) => e), at(3)).sessions[0], phone.sessions[0]);
});

test('a new device opens on the arriving conversation, and the newer copy wins', () => {
  const phone = said(blank('a'), 'هلا', 1);
  const chats = cloudWrites(phone, new Map());
  const laptop = mergeCloud(blank('b'), chats);
  assert.equal(laptop.activeId, 'a');
  assert.equal(laptop.sessions.find((s) => s.id === 'a')?.entries[0].text, 'هلا');
  assert.equal(mergeCloud(laptop, chats), laptop);

  const newer = said(laptop, 'ثانية', 5);
  assert.equal(mergeCloud(newer, chats), newer, 'an older copy changes nothing');
  assert.equal(mergeCloud(phone, cloudWrites(newer, known(phone))).sessions[0].entries.length, 2);

  // A device with its own words stays where it is.
  assert.equal(mergeCloud(said(blank('c'), 'x', 2), chats).activeId, 'c');
});

test('a device on its newest conversation follows a newer one started elsewhere', () => {
  const here = said(blank('a'), 'هلا', 1);
  const elsewhere = cloudWrites(said(blank('b'), 'جديدة', 5), new Map());
  assert.equal(mergeCloud(here, elsewhere).activeId, 'b');

  // Waiting for words in a new conversation, or reading an older one on purpose.
  const fresh = openNewSession(here, at(2));
  assert.equal(mergeCloud(fresh, elsewhere).activeId, fresh.activeId);
  const two = said(openNewSession(here, at(2)), 'ثانية', 3);
  assert.equal(mergeCloud({ ...two, activeId: 'a' }, elsewhere).activeId, 'a');
});

test('running work is not uploaded, and holds back another device’s copy', () => {
  const busy = updateEntries(said(blank('a'), 'هلا', 1), 'a', (prev) => [...prev, { id: 'w', role: 'dauob', event: 'thinking' }], at(2));
  assert.equal(JSON.parse(toCloud(busy.sessions[0])!.entries).length, 1);
  assert.equal(mergeCloud(busy, [{ ...toCloud(said(blank('a'), 'other', 9).sessions[0])! }]), busy);
});

test('a deletion reaches the other device and is not undone by an old copy', () => {
  const both = openNewSession(said(blank('a'), 'هلا', 1), at(2));
  const cloud = known(both);
  const here = removeSession(both, 'a', at(3));
  const [marker] = cloudWrites(here, cloud);
  assert.deepEqual([marker.id, marker.deleted, marker.entries, marker.title], ['a', true, '[]', '']);
  assert.equal(mergeCloud(here, cloudWrites(both, new Map())), here);

  // A new conversation opened before the cloud heard of it keeps the deletion waiting.
  const started = openNewSession(removeSession(said(blank('a'), 'هلا', 1), 'a', at(3)), at(4));
  const next = openNewSession(said(started, 'جديدة', 5), at(6));
  assert.ok(cloudWrites(next, cloud).some((c) => c.id === 'a' && c.deleted));
  assert.ok(!mergeCloud(next, cloudWrites(both, new Map())).sessions.some((s) => s.id === 'a'));

  const there = mergeCloud(both, [marker]);
  assert.ok(!there.sessions.some((s) => s.id === 'a'));
  assert.deepEqual(cloudWrites(there, new Map([['a', marker]])), []);
  assert.equal(mergeCloud(said(blank('a'), 'هلا', 1), [marker]).sessions.length, 1, 'something is always open');
});

test('a long conversation loses its oldest messages, and a broken copy is ignored', () => {
  let store = blank('a');
  for (let i = 1; i <= 30; i += 1) store = said(store, 'ن'.repeat(20_000), i);
  const chat = toCloud(store.sessions[0])!;
  assert.ok(chat.entries.length <= CLOUD_ENTRIES_MAX);
  assert.equal((JSON.parse(chat.entries) as ChatItem[]).at(-1)!.id, 'm30');
  const other = blank('b');
  assert.equal(mergeCloud(other, [{ ...chat, entries: '{' }]), other);
});
