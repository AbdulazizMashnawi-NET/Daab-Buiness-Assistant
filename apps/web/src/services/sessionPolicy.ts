// The rules of a signed-in session: it ends after ten minutes without activity, and an account is open
// in two browsers at most (the newest sign-in wins). Pure, so node:test covers it; the Firestore side
// is in sessionRegistry.ts. Enforced by the app in each browser: no server token is revoked.

export const IDLE_LIMIT_MS = 10 * 60_000;
/** The last stretch of that time, when the user is asked whether to stay. */
export const WARN_BEFORE_MS = 2 * 60_000;
export const MAX_SESSIONS = 2;
/** Activity is reported to the account at most this often. */
export const HEARTBEAT_MS = 60_000;

export type SessionEndReason = 'expired' | 'elsewhere';

/** One browser signed in to the account. Times are the database's own clock. */
export interface SessionRecord {
  id: string;
  startedAt: number;
  lastSeen: number;
}

/**
 * Whether this browser has been left alone too long. Nothing recorded yet is not idleness, and a
 * sign-in newer than the last recorded activity counts as activity.
 */
export function isIdle(lastActivity: number | null, signedInAt: number, now: number): boolean {
  if (lastActivity === null) return false;
  return now - Math.max(lastActivity, signedInAt || 0) >= IDLE_LIMIT_MS;
}

/** Milliseconds left once the session is in its last stretch; null before it, after it, or with nothing recorded. */
export function warningLeft(lastActivity: number | null, signedInAt: number, now: number): number | null {
  if (lastActivity === null) return null;
  const left = IDLE_LIMIT_MS - (now - Math.max(lastActivity, signedInAt || 0));
  return left > 0 && left <= WARN_BEFORE_MS ? left : null;
}

/**
 * The sessions to remove once `currentId` is signed in: those that already ran out, and the oldest
 * live ones beyond the limit. `lastSeen` can trail real activity by one heartbeat.
 */
export function sessionsToRevoke(sessions: SessionRecord[], currentId: string, now: number): string[] {
  const others = sessions.filter((s) => s.id !== currentId);
  const live = others.filter((s) => now - s.lastSeen < IDLE_LIMIT_MS + HEARTBEAT_MS).sort((a, b) => b.startedAt - a.startedAt);
  const kept = new Set(live.slice(0, MAX_SESSIONS - 1).map((s) => s.id));
  return others.filter((s) => !kept.has(s.id)).map((s) => s.id);
}
