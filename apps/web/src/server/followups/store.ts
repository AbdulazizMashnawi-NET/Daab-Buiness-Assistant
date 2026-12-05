// The followed conversations, in a collection the browser cannot read (firestore.rules deny what they
// do not name). Kept: the client's address and name, the approved texts and Gmail's ids. None of a
// client's words.
import { getFirestore } from 'firebase-admin/firestore';
import type { App } from 'firebase-admin/app';
import { isActive, type FollowUp } from '../../services/followUpModel';

export interface Stored {
  value: FollowUp;
  /** Rises with every write: a change based on an older one is refused. */
  version: number;
}

export interface FollowUpStore {
  get(id: string): Promise<Stored | undefined>;
  ofAccount(uid: string): Promise<Stored[]>;
  /** Whether this Gmail conversation is being followed for some account. */
  followed(threadId: string): Promise<boolean>;
  active(): Promise<Stored[]>;
  add(value: FollowUp): Promise<void>;
  /** False when someone else wrote since `version`: the caller must read again. */
  replace(value: FollowUp, version: number): Promise<boolean>;
  removeAccount(uid: string): Promise<void>;
}

export function memoryFollowUps(): FollowUpStore {
  const all = new Map<string, Stored>();
  const copy = (s: Stored) => structuredClone(s);
  return {
    get: async (id) => (all.has(id) ? copy(all.get(id)!) : undefined),
    ofAccount: async (uid) => [...all.values()].filter((s) => s.value.uid === uid).map(copy),
    active: async () => [...all.values()].filter((s) => isActive(s.value)).map(copy),
    followed: async (threadId) => [...all.values()].some((s) => isActive(s.value) && s.value.threadId === threadId),
    add: async (value) => void all.set(value.id, { value: structuredClone(value), version: 1 }),
    async replace(value, version) {
      if (all.get(value.id)?.version !== version) return false;
      all.set(value.id, { value: structuredClone(value), version: version + 1 });
      return true;
    },
    async removeAccount(uid) {
      for (const [id, s] of all) if (s.value.uid === uid) all.delete(id);
    },
  };
}

export function firestoreFollowUps(app: App, databaseId: string): FollowUpStore {
  const db = getFirestore(app, databaseId);
  const all = db.collection('followUps');
  // Firestore refuses undefined; `active` is what the sweep asks for.
  const doc = (value: FollowUp, version: number) => ({ ...(JSON.parse(JSON.stringify(value)) as FollowUp), active: isActive(value), version });
  const stored = (data: FirebaseFirestore.DocumentData): Stored => {
    const { active: _active, version, ...value } = data;
    return { value: value as FollowUp, version: version as number };
  };
  return {
    async get(id) {
      const found = await all.doc(id).get();
      return found.exists ? stored(found.data()!) : undefined;
    },
    ofAccount: async (uid) => (await all.where('uid', '==', uid).get()).docs.map((d) => stored(d.data())),
    active: async () => (await all.where('active', '==', true).get()).docs.map((d) => stored(d.data())),
    followed: async (threadId) => (await all.where('threadId', '==', threadId).get()).docs.some((d) => d.data().active === true),
    add: async (value) => void (await all.doc(value.id).create(doc(value, 1))),
    replace: (value, version) =>
      db.runTransaction(async (tx) => {
        const ref = all.doc(value.id);
        if ((await tx.get(ref)).data()?.version !== version) return false;
        tx.set(ref, doc(value, version + 1));
        return true;
      }),
    async removeAccount(uid) {
      const mine = await all.where('uid', '==', uid).get();
      await Promise.all(mine.docs.map((d) => d.ref.delete()));
    },
  };
}
