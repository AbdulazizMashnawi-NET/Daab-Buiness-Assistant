import assert from 'node:assert/strict';
import test from 'node:test';
import { HEARTBEAT_MS, IDLE_LIMIT_MS, WARN_BEFORE_MS, isIdle, sessionsToRevoke, warningLeft } from './sessionPolicy';

const NOW = 10_000_000;

test('a session runs out after ten minutes without activity', () => {
  assert.equal(isIdle(NOW - IDLE_LIMIT_MS + 1, 0, NOW), false);
  assert.equal(isIdle(NOW - IDLE_LIMIT_MS, 0, NOW), true);
});

test('no recorded activity, or a newer sign-in, is not idleness', () => {
  assert.equal(isIdle(null, 0, NOW), false);
  assert.equal(isIdle(NOW - IDLE_LIMIT_MS * 5, NOW - 1000, NOW), false);
});

test('the last two minutes ask before the session ends', () => {
  const left = (idle: number) => warningLeft(NOW - idle, 0, NOW);
  assert.equal(left(IDLE_LIMIT_MS - WARN_BEFORE_MS - 1), null);
  assert.equal(left(IDLE_LIMIT_MS - WARN_BEFORE_MS), WARN_BEFORE_MS);
  assert.equal(left(IDLE_LIMIT_MS - 1), 1);
  assert.equal(left(IDLE_LIMIT_MS), null);
  assert.equal(left(0), null);
  assert.equal(warningLeft(null, 0, NOW), null);
});

const session = (id: string, startedAt: number, seenAgo = 0) => ({ id, startedAt, lastSeen: NOW - seenAgo });

test('two browsers stay signed in', () => {
  assert.deepEqual(sessionsToRevoke([session('a', 1), session('b', 2)], 'b', NOW), []);
});

test('a third browser removes the oldest one', () => {
  assert.deepEqual(sessionsToRevoke([session('a', 1), session('b', 2), session('c', 3)], 'c', NOW), ['a']);
});

test('the browser signing in is never removed, whatever its age', () => {
  assert.deepEqual(sessionsToRevoke([session('a', 1), session('b', 2), session('c', 3)], 'a', NOW), ['b']);
});

test('a session that ran out frees its place', () => {
  const sessions = [session('a', 1), session('b', 2, IDLE_LIMIT_MS + HEARTBEAT_MS), session('c', 3)];
  assert.deepEqual(sessionsToRevoke(sessions, 'c', NOW), ['b']);
});
