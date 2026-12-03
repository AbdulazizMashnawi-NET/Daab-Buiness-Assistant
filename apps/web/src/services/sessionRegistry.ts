// What this browser remembers about its signed-in session, and the account's list of signed-in
// browsers (Firestore `sessions/{uid}_{browser}`). If the list cannot be read or written (offline, or
// its rules are not deployed yet) nobody is signed out because of it.
import { collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { sessionsToRevoke, type SessionEndReason } from './sessionPolicy';

const BROWSER_KEY = 'daab-browser-id';
const ENDED_KEY = 'daab-session-ended';
const activityKey = (uid: string) => `daab-last-activity:${uid}`;
const registeredKey = (uid: string) => `daab-session:${uid}`;

/** Used when storage is blocked: the tab still keeps its own clock. */
const memory = new Map<string, string>();
function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}
function write(key: string, value: string | null) {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Kept in memory above.
  }
}

export const lastActivity = (uid: string): number | null => Number(read(activityKey(uid))) || null;
export const recordActivity = (uid: string, at: number) => write(activityKey(uid), String(at));

/** Why the last session ended, shown as its own page until the user moves on. Shared by all tabs. */
export const endedReason = (): SessionEndReason | null => {
  const value = read(ENDED_KEY);
  return value === 'expired' || value === 'elsewhere' ? value : null;
};
export const setEndedReason = (reason: SessionEndReason | null) => write(ENDED_KEY, reason);

function browserId(): string {
  let id = read(BROWSER_KEY);
  if (!id) {
    // randomUUID exists only over HTTPS or on localhost.
    id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    write(BROWSER_KEY, id);
  }
  return id;
}
const sessionId = (uid: string) => `${uid}_${browserId()}`;
const ref = (uid: string) => doc(db, 'sessions', sessionId(uid));
const millis = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : 0);

/** Takes this browser off the account's list. Call before signing out: afterwards the write is refused. */
export async function releaseSession(uid: string): Promise<void> {
  // Forgotten first, so no tab of this browser reads its own removal as a sign-in elsewhere.
  write(registeredKey(uid), null);
  write(activityKey(uid), null);
  const removal = deleteDoc(ref(uid)).catch(() => undefined);
  // Offline, the write never settles: signing out does not wait for it.
  await Promise.race([removal, new Promise((resolve) => window.setTimeout(resolve, 2000))]);
}

/**
 * Lists this browser on the account, removing the oldest one beyond the limit. `signIn` marks which
 * sign-in was listed, so a later one is listed afresh and not taken for a removed one.
 */
async function register(uid: string, signIn: string): Promise<void> {
  const mine = sessionId(uid);
  await setDoc(ref(uid), { ownerId: uid, startedAt: serverTimestamp(), lastSeen: serverTimestamp() });
  const snapshot = await getDocsFromServer(query(collection(db, 'sessions'), where('ownerId', '==', uid)));
  const sessions = snapshot.docs.map((d) => ({ id: d.id, startedAt: millis(d.data().startedAt), lastSeen: millis(d.data().lastSeen) }));
  const now = sessions.find((s) => s.id === mine)?.lastSeen ?? Date.now();
  await Promise.all(sessionsToRevoke(sessions, mine, now).map((id) => deleteDoc(doc(db, 'sessions', id))));
  write(registeredKey(uid), signIn);
}

/** Keeps this browser on the list and calls `onRevoked` when another sign-in removes it. */
export function watchSession(uid: string, signedInAt: number, onRevoked: () => void): () => void {
  const signIn = String(signedInAt);
  const listed = () => read(registeredKey(uid)) === signIn;
  let stopped = false;
  let unsubscribe = () => {};
  const revoked = () => {
    if (!stopped && listed()) onRevoked();
  };
  const start = async () => {
    if (!listed()) await register(uid, signIn);
    else if (!(await getDocFromServer(ref(uid))).exists()) return revoked();
    if (stopped) return;
    unsubscribe = onSnapshot(
      ref(uid),
      (snapshot) => {
        if (!snapshot.exists() && !snapshot.metadata.fromCache) revoked();
      },
      () => undefined,
    );
  };
  void start().catch(() => undefined);
  return () => {
    stopped = true;
    unsubscribe();
  };
}

/** Tells the account this browser is still in use. An update only: a removed session stays removed. */
export function heartbeat(uid: string) {
  if (read(registeredKey(uid))) void updateDoc(ref(uid), { lastSeen: serverTimestamp() }).catch(() => undefined);
}
