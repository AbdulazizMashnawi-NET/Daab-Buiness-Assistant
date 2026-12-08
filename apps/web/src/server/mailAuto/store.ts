// The accounts that switched the automatic mail replies on, and the conversations Dauob answered, in
// a collection the browser cannot read (firestore.rules deny what they do not name). Kept: the
// switch, the owner's name, client addresses, Gmail ids, counts and status. None of a client's words.
import { getFirestore } from 'firebase-admin/firestore';
import type { App } from 'firebase-admin/app';
import type { MailAccount, MailThread } from '../../services/mailAutoReplyModel';

export interface StoredThread {
  value: MailThread;
  /** Rises with every write: a change based on an older one is refused. */
  version: number;
}

export interface MailAutoStore {
  account(uid: string): Promise<MailAccount | undefined>;
  /** Merged into what is there, so a switch flipped meanwhile is not written over. */
  patchAccount(uid: string, patch: Partial<MailAccount>): Promise<void>;
  /** Accounts with the switch on. */
  enabled(): Promise<string[]>;
  thread(uid: string, threadId: string): Promise<StoredThread | undefined>;
  threads(uid: string): Promise<StoredThread[]>;
  /** False when the conversation is already there. */
  addThread(uid: string, value: MailThread): Promise<boolean>;
  /** False when someone else wrote since `version`: the caller must read again. */
  replaceThread(uid: string, value: MailThread, version: number): Promise<boolean>;
  removeAccount(uid: string): Promise<void>;
}

export function memoryMailAuto(): MailAutoStore {
  const accounts = new Map<string, MailAccount>();
  const threads = new Map<string, Map<string, StoredThread>>();
  const of = (uid: string) => threads.get(uid) ?? threads.set(uid, new Map()).get(uid)!;
  const copy = <T>(v: T): T => structuredClone(v);
  return {
    account: async (uid) => (accounts.has(uid) ? copy(accounts.get(uid)!) : undefined),
    async patchAccount(uid, patch) {
      const base: MailAccount = accounts.get(uid) ?? { uid, on: false, ownerName: '', contacts: [], updatedAt: '' };
      accounts.set(uid, copy({ ...base, ...patch, uid }));
    },
    enabled: async () => [...accounts.values()].filter((a) => a.on).map((a) => a.uid),
    thread: async (uid, id) => (of(uid).has(id) ? copy(of(uid).get(id)!) : undefined),
    threads: async (uid) => [...of(uid).values()].map(copy),
    async addThread(uid, value) {
      if (of(uid).has(value.threadId)) return false;
      of(uid).set(value.threadId, { value: copy(value), version: 1 });
      return true;
    },
    async replaceThread(uid, value, version) {
      if (of(uid).get(value.threadId)?.version !== version) return false;
      of(uid).set(value.threadId, { value: copy(value), version: version + 1 });
      return true;
    },
    async removeAccount(uid) {
      accounts.delete(uid);
      threads.delete(uid);
    },
  };
}

export function firestoreMailAuto(app: App, databaseId: string): MailAutoStore {
  const db = getFirestore(app, databaseId);
  const accounts = db.collection('mailAutoReply');
  const threadsOf = (uid: string) => accounts.doc(uid).collection('threads');
  // Firestore refuses undefined.
  const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const stored = (data: FirebaseFirestore.DocumentData): StoredThread => {
    const { version, ...value } = data;
    return { value: value as MailThread, version: version as number };
  };
  return {
    async account(uid) {
      const found = await accounts.doc(uid).get();
      return found.exists ? (found.data() as MailAccount) : undefined;
    },
    patchAccount: async (uid, patch) => void (await accounts.doc(uid).set(plain({ ...patch, uid }), { merge: true })),
    enabled: async () => (await accounts.where('on', '==', true).get()).docs.map((d) => d.id),
    async thread(uid, id) {
      const found = await threadsOf(uid).doc(id).get();
      return found.exists ? stored(found.data()!) : undefined;
    },
    threads: async (uid) => (await threadsOf(uid).orderBy('lastAt', 'desc').limit(100).get()).docs.map((d) => stored(d.data())),
    async addThread(uid, value) {
      try {
        await threadsOf(uid).doc(value.threadId).create(plain({ ...value, version: 1 }));
        return true;
      } catch (err) {
        // 6: ALREADY_EXISTS.
        if ((err as { code?: number }).code === 6) return false;
        throw err;
      }
    },
    replaceThread: (uid, value, version) =>
      db.runTransaction(async (tx) => {
        const ref = threadsOf(uid).doc(value.threadId);
        if ((await tx.get(ref)).data()?.version !== version) return false;
        tx.set(ref, plain({ ...value, version: version + 1 }));
        return true;
      }),
    async removeAccount(uid) {
      await db.recursiveDelete(accounts.doc(uid));
    },
  };
}
