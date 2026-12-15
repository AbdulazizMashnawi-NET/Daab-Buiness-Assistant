// «Dauob answers client mail by itself» on the server. Each account that switched it on is checked
// every few seconds through Gmail's history (one cheap call that returns only what changed since the
// last check), so a client's mail is answered within seconds. Gmail push (Pub/Sub) would need a
// Google Cloud topic, its permissions and a watch renewed every week for each account; `check(uid)`
// is what a push would call, so it can be added later without changing anything below.
//
// A send is claimed in the store before it leaves and confirmed after: one claimed and never
// confirmed is not tried again. Nothing here logs or keeps a client's words.
import type { Express, Request, Response } from 'express';
import type { ComposeInput, ThreadMessage } from '../../services/followUpModel';
import { isSafeAutoText } from '../../services/followUpModel';
import {
  MAIL_AUTO_LIMIT, MAIL_CLAIM_MS, MAIL_VIEW_DAYS, afterOwnerAnswer, countReply, decide, maySend, newThread, ownerTextOk, replyBody, roomToday, viewOf,
  type MailAccount, type MailDecision, type MailThread,
} from '../../services/mailAutoReplyModel';
import { MAIL_AUTO_PATH, type MailAutoRefusal, type MailThreadSummary } from '../../services/mailAutoReplyProtocol';
import { languageOf, withIdentity } from '../../services/dauobExternal';
import { outsideText } from '../../services/outsideText';
import { GmailRefused, gmailThreads, isFinal } from '../followups/gmailThread';
import type { VerifyToken } from '../webhooks/auth';
import type { MailAutoStore } from './store';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
/** How often each switched-on account is checked. */
export const MAIL_POLL_MS = 10_000;

/** A shared or system inbox (sales@, info@, alerts@…): not a person to hold a conversation with. */
export const isRoleAddress = (email: string) =>
  /^(info|sales|support|help|admin|contact|hello|team|billing|accounts?|marketing|news(letter)?|notifications?|alerts?|updates?|offers?|promo(tions)?|mail|office|service|security|orders?|jobs|careers|hr)([._+-][^@]*)?@/i.test(email);
/** Google's access tokens last an hour; one is reused for less than that. */
const TOKEN_MS = 45 * 60_000;
/** Summaries per account and day: each is a model call over the conversation. */
export const SUMMARIES_PER_DAY = 40;
const ADDRESS = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
const THREAD_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface MailAutoOptions {
  store: MailAutoStore;
  verify: VerifyToken;
  /** registerGoogle's: null when the account's Gmail is not connected. */
  accessToken: (uid: string, service: 'gmail') => Promise<string | null>;
  /** The model writing one reply; absent without a Gemini key, when the feature is unavailable. */
  compose?: (input: ComposeInput) => Promise<{ reply: string; handBack?: boolean } | null>;
  /** The owner's summary of a conversation, built when he asks and never kept. */
  summarize?: (input: { lang: 'ar' | 'en'; ownerName: string; thread: ComposeInput['thread'] }) => Promise<MailThreadSummary | null>;
  /** Conversations «Reply and follow up» looks after: they are left to it. */
  followed?: (threadId: string) => Promise<boolean>;
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Zero in tests, which check by hand. */
  pollMs?: number;
}

/** What the model may see of one message: no identity line, no links, addresses or long numbers. */
const forModel = (text: string) => outsideText(text.split(/\r?\n/).filter((l) => !/دؤوب|Dauob/i.test(l)).join('\n'), 800);
const threadFor = (messages: ThreadMessage[]) =>
  messages
    .filter((m) => !m.automated)
    .map((m) => ({ side: m.fromOwner ? ('owner' as const) : ('client' as const), text: forModel(m.text) }))
    .filter((m) => m.text)
    .slice(-8);

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Only known settings, within sane bounds; null when nothing valid was sent. */
export function parseSettings(raw: unknown): Partial<Pick<MailAccount, 'on' | 'ownerName' | 'contacts' | 'business'>> | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<Pick<MailAccount, 'on' | 'ownerName' | 'contacts' | 'business'>> = {};
  if (b.business !== undefined) {
    const raw = (b.business ?? {}) as Record<string, unknown>;
    const name = line(raw.name, 80);
    const type = line(raw.type, 40);
    out.business = { ...(name ? { name } : {}), ...(type ? { type } : {}) };
  }
  if (typeof b.on === 'boolean') out.on = b.on;
  if (b.ownerName !== undefined) {
    const name = line(b.ownerName, 80);
    if (!name) return null;
    out.ownerName = name;
  }
  if (b.contacts !== undefined) {
    if (!Array.isArray(b.contacts)) return null;
    const seen = new Set<string>();
    out.contacts = b.contacts.slice(0, 500).flatMap((c: any) => {
      const email = line(c?.email, 200).toLowerCase();
      if (!ADDRESS.test(email) || seen.has(email)) return [];
      seen.add(email);
      return [{ email, name: line(c?.name, 120) || email }];
    });
  }
  return Object.keys(out).length ? out : null;
}

export function mailAutoRunner(options: Omit<MailAutoOptions, 'verify' | 'pollMs'>) {
  const { store, now = Date.now, fetchFn = fetch } = options;
  const gmail = gmailThreads(fetchFn);
  const date = () => new Date(now());
  const tokens = new Map<string, { value: string; until: number }>();

  /** One token exchange per account and ~hour, not one per check. */
  async function tokenFor(uid: string): Promise<string | null> {
    const kept = tokens.get(uid);
    if (kept && kept.until > now()) return kept.value;
    const value = await options.accessToken(uid, 'gmail');
    if (value) tokens.set(uid, { value, until: now() + TOKEN_MS });
    else tokens.delete(uid);
    return value;
  }

  async function call<T>(token: string, path: string): Promise<T> {
    const res = await fetchFn(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new GmailRefused(res.status);
    return (await res.json()) as T;
  }

  /** Writes `change` over whatever is there now. */
  async function update(uid: string, threadId: string, change: (t: MailThread) => MailThread): Promise<MailThread | undefined> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const found = await store.thread(uid, threadId);
      if (!found) return undefined;
      const next = change(found.value);
      if (await store.replaceThread(uid, next, found.version)) return next;
    }
    throw new Error('A conversation kept changing and could not be saved.');
  }

  /** The model's reply, or null when it declined, failed or wrote what may not leave. */
  async function written(account: MailAccount, messages: ThreadMessage[], lang: 'ar' | 'en'): Promise<string | null> {
    if (!options.compose) return null;
    try {
      const out = await options.compose({ kind: 'converse', lang, ownerName: account.ownerName, business: account.business, thread: threadFor(messages) });
      const text = out?.reply?.trim() ?? '';
      return out && !out.handBack && isSafeAutoText(text, lang) ? text : null;
    } catch (err) {
      console.warn('Dauob could not write a mail reply:', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /** Claims, sends and confirms one reply. Nothing leaves unless the guard passes on what is stored now. */
  async function deliver(uid: string, token: string, threadId: string, decision: MailDecision & { send: string }, subject: string): Promise<boolean> {
    const account = await store.account(uid);
    const found = await store.thread(uid, threadId);
    if (!maySend(account, found?.value, date())) return false;
    const claimed: MailThread = { ...decision.next, pending: { at: date().toISOString() } };
    if (!(await store.replaceThread(uid, claimed, found!.version))) return false;
    let sent: { id: string };
    try {
      sent = await gmail.send(token, { to: claimed.client, subject, body: decision.send, threadId, automatic: true });
    } catch (err) {
      // A refusal sent nothing: the owner takes it. Any other failure leaves the claim: whether Google took the mail is unknown.
      if (isFinal(err)) await update(uid, threadId, (t) => ({ ...t, pending: undefined, status: 'handedBack', reason: 'refused', replies: Math.max(0, t.replies - 1) }));
      throw err;
    }
    await update(uid, threadId, (t) => ({ ...t, pending: undefined, handled: [...t.handled, sent.id].slice(-400) }));
    const latest = await store.account(uid);
    if (latest) await store.patchAccount(uid, { day: countReply(latest, date()).day, today: countReply(latest, date()).today });
    return true;
  }

  /** One conversation that changed. `fresh`: the ids Gmail just reported in it. */
  async function handleThread(account: MailAccount, token: string, threadId: string, fresh: Set<string>): Promise<void> {
    let found = await store.thread(account.uid, threadId);
    if (found && found.value.status !== 'active') return;
    if (found?.value.pending) {
      if (now() - Date.parse(found.value.pending.at) > MAIL_CLAIM_MS) await update(account.uid, threadId, (t) => ({ ...t, pending: undefined, status: 'handedBack', reason: 'unknownSend' }));
      return;
    }
    if (await options.followed?.(threadId)) return;
    const messages = await gmail.read(token, threadId);
    if (!found) {
      // Any person who writes is answered; automated, bulk and list mail is left alone, not even stored.
      // A known client keeps the name from the owner's records.
      const first = messages.find((m) => fresh.has(m.id) && !m.fromOwner && !m.automated);
      if (!first?.from) return;
      const known = account.contacts.find((c) => c.email === first.from);
      // Someone not in the owner's records must look like a person: shared inboxes (sales@, info@, alerts@) are left to the owner.
      if (!known && isRoleAddress(first.from)) return;
      const client = known ?? { email: first.from, name: first.from };
      // Someone answering the owner's own mail (a quote, an invoice) is answered too: what they wrote before is old
      // news, and only the owner's writing here after Dauob started takes the conversation back.
      if (!(await store.addThread(account.uid, newThread(threadId, client, messages, fresh, date())))) return;
      found = await store.thread(account.uid, threadId);
      if (!found) return;
    }
    let decision = decide(found.value, messages, account.ownerName, date(), roomToday(account, date()));
    if (decision.compose) {
      const { lang, last, refused } = decision.compose;
      const text = await written(account, messages, lang);
      decision = text ? { next: decision.next, send: replyBody(text, account.ownerName, lang, last) } : refused;
    }
    const subject = messages.find((m) => m.subject)?.subject ?? '';
    if (decision.send) await deliver(account.uid, token, threadId, { next: decision.next, send: decision.send }, subject);
    else if (decision.next !== found.value) await store.replaceThread(account.uid, decision.next, found.version);
  }

  /** One account: what reached its mailbox since the last check. What a Gmail push would call. */
  async function check(uid: string): Promise<void> {
    const account = await store.account(uid);
    if (!account?.on || !account.ownerName) return;
    const token = await tokenFor(uid);
    if (!token) return;
    try {
      // The first check after switching on only marks where the mailbox is: earlier mail is not answered.
      if (!account.historyId) {
        const { historyId } = await call<{ historyId: string }>(token, 'profile');
        await store.patchAccount(uid, { historyId });
        return;
      }
      type Added = { message: { id: string; threadId: string; labelIds?: string[] } };
      const changed = new Map<string, Set<string>>();
      let page: string | undefined;
      let latest = account.historyId;
      do {
        const q = new URLSearchParams({ startHistoryId: account.historyId, historyTypes: 'messageAdded', maxResults: '100', ...(page ? { pageToken: page } : {}) });
        const body = await call<{ history?: { messagesAdded?: Added[] }[]; historyId?: string; nextPageToken?: string }>(token, `history?${q}`);
        for (const { message } of (body.history ?? []).flatMap((h) => h.messagesAdded ?? [])) {
          // Gmail's promotions, social, updates and forums tabs hold no one to answer.
          if (message.labelIds?.some((l) => l === 'DRAFT' || l === 'SPAM' || l === 'TRASH' || /^CATEGORY_(PROMOTIONS|SOCIAL|UPDATES|FORUMS)$/.test(l))) continue;
          (changed.get(message.threadId) ?? changed.set(message.threadId, new Set()).get(message.threadId)!).add(message.id);
        }
        latest = body.historyId ?? latest;
        page = body.nextPageToken;
      } while (page);
      let retry = false;
      for (const [threadId, ids] of changed) {
        await handleThread(account, token, threadId, ids).catch((err) => {
          // A refusal would come again; anything else is tried again at the next check.
          if (!isFinal(err)) retry = true;
          console.warn('A mail conversation could not be handled:', err instanceof Error ? err.message : String(err));
        });
      }
      if (!retry && latest !== account.historyId) await store.patchAccount(uid, { historyId: latest });
    } catch (err) {
      if (err instanceof GmailRefused && err.status === 401) tokens.delete(uid);
      // Too old for Gmail to say what changed: start again from now rather than answer old mail.
      if (err instanceof GmailRefused && err.status === 404) await store.patchAccount(uid, { historyId: '' });
      else throw err;
    }
  }

  let busy = false;
  return {
    check,
    /** Whether Dauob answers this conversation, so the older single-owner poller leaves it. */
    async owns(uid: string, threadId: string) {
      return (await store.thread(uid, threadId))?.value.status === 'active';
    },
    /** Whether the switch is on for this account. */
    isOn: async (uid: string) => (await store.account(uid))?.on === true,
    async sweep() {
      if (busy) return;
      busy = true;
      try {
        for (const uid of await store.enabled()) {
          // One account's trouble does not hold up the others.
          await check(uid).catch((err) => console.warn('A mailbox could not be checked:', err instanceof Error ? err.message : String(err)));
        }
      } finally {
        busy = false;
      }
    },
    async settings(uid: string, patch: NonNullable<ReturnType<typeof parseSettings>>): Promise<MailAccount | 'notConnected' | 'unavailable' | 'invalid'> {
      const before = await store.account(uid);
      if (patch.on) {
        if (!options.compose) return 'unavailable';
        if (!(patch.ownerName ?? before?.ownerName)) return 'invalid';
        if (!(await tokenFor(uid))) return 'notConnected';
      }
      // Switched on: the mailbox position is taken afresh, so nothing that came while it was off is answered.
      const restart = patch.on === true && !before?.on ? { historyId: '' } : {};
      await store.patchAccount(uid, { ...patch, ...restart, updatedAt: date().toISOString() });
      return (await store.account(uid))!;
    },
    async threads(uid: string) {
      const since = now() - MAIL_VIEW_DAYS * 86_400_000;
      const all = await store.threads(uid);
      // A send that never reported back is told to him, not left as «answering».
      for (const s of all) {
        if (s.value.pending && now() - Date.parse(s.value.pending.at) > MAIL_CLAIM_MS) {
          s.value = (await update(uid, s.value.threadId, (t) => ({ ...t, pending: undefined, status: 'handedBack', reason: 'unknownSend' }))) ?? s.value;
        }
      }
      return all.map((s) => s.value).filter((t) => t.status !== 'closed' && Date.parse(t.lastAt) >= since).sort((a, b) => b.lastAt.localeCompare(a.lastAt)).map(viewOf);
    },
    /** He read it: the card goes. Dauob does not take the conversation up again. */
    close: (uid: string, threadId: string) => update(uid, threadId, (t) => ({ ...t, status: 'closed', pending: undefined })),
    async summary(uid: string, threadId: string, lang: 'ar' | 'en'): Promise<MailThreadSummary | 'missing' | 'notConnected' | 'unavailable'> {
      const found = await store.thread(uid, threadId);
      const account = await store.account(uid);
      if (!found || !account) return 'missing';
      if (!options.summarize) return 'unavailable';
      const token = await tokenFor(uid);
      if (!token) return 'notConnected';
      let messages: ThreadMessage[];
      try {
        messages = await gmail.read(token, threadId);
      } catch (err) {
        if (isFinal(err)) return 'missing';
        throw err;
      }
      const out = await options.summarize({ lang, ownerName: account.ownerName, thread: threadFor(messages).slice(-MAIL_AUTO_LIMIT * 2) }).catch(() => null);
      return out ?? 'unavailable';
    },
    /** Dauob words what he means to tell the client. Nothing is sent: he reads it and sends it himself. */
    async draft(uid: string, threadId: string, intent: string): Promise<string | 'missing' | 'notConnected' | 'unavailable' | 'refused'> {
      const found = await store.thread(uid, threadId);
      const account = await store.account(uid);
      if (!found || !account?.ownerName || found.value.status === 'closed') return 'missing';
      if (!options.compose) return 'unavailable';
      const token = await tokenFor(uid);
      if (!token) return 'notConnected';
      let messages: ThreadMessage[];
      try {
        messages = await gmail.read(token, threadId);
      } catch (err) {
        if (isFinal(err)) return 'missing';
        throw err;
      }
      const last = messages.filter((m) => !m.fromOwner && !m.automated).at(-1);
      const lang = last ? languageOf(last.text) : languageOf(intent);
      const out = await options.compose({ kind: 'owner', lang, ownerName: account.ownerName, business: account.business, thread: threadFor(messages), details: intent }).catch(() => null);
      const text = out?.reply?.trim() ?? '';
      return ownerTextOk(text, lang) ? text : 'refused';
    },
    /** He approved the worded answer: it leaves from his Gmail, in the conversation, and Dauob carries on. */
    async answer(uid: string, threadId: string, body: string): Promise<MailThread | 'missing' | 'notConnected' | 'busy' | 'refused'> {
      const found = await store.thread(uid, threadId);
      const account = await store.account(uid);
      if (!found || !account?.ownerName || found.value.status === 'closed' || found.value.status === 'stopped') return 'missing';
      if (found.value.pending) return 'busy';
      const token = await tokenFor(uid);
      if (!token) return 'notConnected';
      const lang = languageOf(body);
      const claimed: MailThread = { ...found.value, pending: { at: date().toISOString() } };
      if (!(await store.replaceThread(uid, claimed, found.version))) return 'busy';
      let sent: { id: string };
      try {
        const subject = (await gmail.read(token, threadId)).find((m) => m.subject)?.subject ?? '';
        sent = await gmail.send(token, { to: claimed.client, subject, body: withIdentity(body, account.ownerName, lang), threadId });
      } catch (err) {
        // A refusal sent nothing; anything else leaves the claim, which the screen reports later.
        if (isFinal(err)) {
          await update(uid, threadId, (t) => ({ ...t, pending: undefined }));
          return 'refused';
        }
        throw err;
      }
      return (await update(uid, threadId, (t) => afterOwnerAnswer(t, sent.id, date()))) ?? 'missing';
    },
    forget: (uid: string) => {
      tokens.delete(uid);
      return store.removeAccount(uid);
    },
  };
}

export function registerMailAuto(app: Express, options: MailAutoOptions) {
  const runner = mailAutoRunner(options);
  const { verify, pollMs = MAIL_POLL_MS, now = Date.now } = options;
  const summaries = new Map<string, { day: string; count: number }>();

  /** The account of the verified ID token; nothing in the body says whose it is. */
  const handle = (run: (uid: string, req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      const uid = token ? await verify(token) : null;
      if (!uid) return void res.status(401).json({ error: 'Not signed in.' });
      await run(uid, req, res);
    } catch (err) {
      console.warn('A mail reply request failed:', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'It could not be done.' });
    }
  };
  const refuse = (res: Response, why: MailAutoRefusal) =>
    res.status({ notConnected: 409, unavailable: 503, missing: 404, limit: 429, invalid: 400, refused: 409, busy: 409 }[why]).json({ error: why });
  /** One more model call for this account today, or false when the day's allowance is spent. */
  const spend = (uid: string) => {
    const day = new Date(now()).toISOString().slice(0, 10);
    const used = summaries.get(uid);
    const count = used?.day === day ? used.count : 0;
    if (count >= SUMMARIES_PER_DAY) return false;
    summaries.set(uid, { day, count: count + 1 });
    return true;
  };
  const threadId = (req: Request) => (THREAD_ID.test(req.params.id) ? req.params.id : null);

  app.get(MAIL_AUTO_PATH, handle(async (uid, _req, res) => {
    const account = await options.store.account(uid);
    res.json({ available: Boolean(options.compose), on: account?.on === true, threads: await runner.threads(uid) });
  }));
  app.put(MAIL_AUTO_PATH, handle(async (uid, req, res) => {
    const patch = parseSettings(req.body);
    if (!patch) return refuse(res, 'invalid');
    const made = await runner.settings(uid, patch);
    return typeof made === 'string' ? refuse(res, made) : res.json({ on: made.on });
  }));
  app.post(`${MAIL_AUTO_PATH}/threads/:id/summary`, handle(async (uid, req, res) => {
    const id = threadId(req);
    if (!id) return refuse(res, 'invalid');
    if (!spend(uid)) return refuse(res, 'limit');
    const made = await runner.summary(uid, id, req.body?.lang === 'en' ? 'en' : 'ar');
    return typeof made === 'string' ? refuse(res, made) : res.json({ summary: made });
  }));
  // His intent, worded by Dauob; shares the day's allowance with the summaries.
  app.post(`${MAIL_AUTO_PATH}/threads/:id/draft`, handle(async (uid, req, res) => {
    const id = threadId(req);
    const intent = typeof req.body?.intent === 'string' ? req.body.intent.trim().slice(0, 1000) : '';
    if (!id || !intent) return refuse(res, 'invalid');
    if (!spend(uid)) return refuse(res, 'limit');
    const made = await runner.draft(uid, id, intent);
    return made === 'missing' || made === 'notConnected' || made === 'unavailable' || made === 'refused' ? refuse(res, made) : res.json({ draft: made });
  }));
  app.post(`${MAIL_AUTO_PATH}/threads/:id/answer`, handle(async (uid, req, res) => {
    const id = threadId(req);
    const body = typeof req.body?.body === 'string' ? req.body.body.replace(/\r\n?/g, '\n').trim() : '';
    if (!id || !body || body.length > 2000) return refuse(res, 'invalid');
    const made = await runner.answer(uid, id, body);
    return typeof made === 'string' ? refuse(res, made) : res.json({ thread: viewOf(made) });
  }));
  app.post(`${MAIL_AUTO_PATH}/threads/:id/close`, handle(async (uid, req, res) => {
    const id = threadId(req);
    if (!id) return refuse(res, 'invalid');
    return (await runner.close(uid, id)) ? res.json({ ok: true }) : refuse(res, 'missing');
  }));
  // Deleting the account.
  app.delete(MAIL_AUTO_PATH, handle(async (uid, _req, res) => {
    await runner.forget(uid);
    res.json({ ok: true });
  }));

  if (pollMs > 0) setInterval(() => void runner.sweep(), pollMs).unref();
  return runner;
}
