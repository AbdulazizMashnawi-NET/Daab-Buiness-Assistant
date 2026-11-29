import assert from 'node:assert/strict';
import test from 'node:test';
import { activeSession, groupSessions, openNewSession, readStore, removeSession, updateEntries, type ChatItem } from './chatStore';

const NOW = new Date(2026, 10, 29, 12, 0);
const said = (id: string, text: string): ChatItem => ({ id, role: 'user', text });

test('the first message names the conversation, and an empty one is reused', () => {
  let store = readStore<ChatItem>(null, NOW);
  const first = store.activeId;
  assert.equal(openNewSession(store, NOW).sessions.length, 1);
  store = updateEntries(store, first, () => [said('1', 'مين متأخر علي؟')], NOW);
  assert.equal(activeSession(store).title, 'مين متأخر علي؟');
  store = openNewSession(store, NOW);
  assert.equal(store.sessions.length, 2);
  assert.notEqual(store.activeId, first);
});

test('a late reply lands in its own conversation, and is dropped once that one is deleted', () => {
  let store = updateEntries(readStore<ChatItem>(null, NOW), 'missing', () => [said('x', 'x')], NOW);
  const first = store.activeId;
  store = openNewSession(updateEntries(store, first, () => [said('1', 'أ')], NOW), NOW);
  store = updateEntries(store, first, (e) => [...e, said('2', 'ب')], NOW);
  assert.equal(activeSession(store).entries.length, 0);
  store = removeSession(store, first, NOW);
  assert.equal(updateEntries(store, first, () => [said('3', 'ج')], NOW).sessions.length, 1);
  assert.equal(removeSession(store, store.activeId, NOW).sessions.length, 1);
});

test('conversations are grouped by day, newest first', () => {
  const at = (id: string, date: Date) => ({ id, title: id, updatedAt: date.toISOString(), entries: [] });
  const groups = groupSessions([at('old', new Date(2026, 10, 20)), at('y', new Date(2026, 10, 28, 9)), at('t', NOW)], NOW);
  assert.deepEqual(groups.map(([g, s]) => [g, s.map((x) => x.id)]), [['today', ['t']], ['yesterday', ['y']], ['earlier', ['old']]]);
});
