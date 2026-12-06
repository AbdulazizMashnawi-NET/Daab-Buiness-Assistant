// «Send and follow up» on the server. A send is claimed in the store before it leaves and confirmed
// after: one that was claimed and never confirmed is not tried again, because a client who gets the
// same mail twice is worse off than one who missed a follow-up. When Dauob writes a message itself,
// the model is asked first and its text checked here; only then is the send claimed.
import { randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { afterOwnerReply, AUTO_PER_ACCOUNT_DAY, DAY, handBackToDauob, isActive, isSafeAutoText, takeOver, logSent, onMessages, onSilence, textLang, type ComposeInput, type Decision, type FollowUp, type SendKind, type ThreadMessage } from '../../services/followUpModel';
import { FOLLOW_UP_LIMITS, FOLLOW_UP_PATH, type FollowUpRefusal, type FollowUpView, type NewFollowUp } from '../../services/followUpProtocol';
import { languageOf, withIdentity } from '../../services/dauobExternal';
import { outsideText } from '../../services/outsideText';
import type { VerifyToken } from '../webhooks/auth';
import { gmailThreads, GmailRefused, isFinal } from './gmailThread';
import type { FollowUpStore, Stored } from './store';

/** How often followed conversations are read: a client's reply is answered within about this long. */
export const SWEEP_MS = 60_000;
/** A claim older than this belongs to a send that never reported back. */
export const CLAIM_MS = 10 * 60_000;
const MESSAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ADDRESS = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

export interface FollowUpOptions {
  store: FollowUpStore;
  verify: VerifyToken;
  /** registerGoogle's: null when the account's Gmail is not connected. */
  accessToken: (uid: string, service: 'gmail') => Promise<string | null>;
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Zero in tests, which sweep by hand. */
  sweepMs?: number;
  /** How long a day of silence lasts: shorter only to try the follow-ups out on a development server. */
  dayMs?: number;
  /** The model writing one message; absent without a Gemini key, when the approved and fixed texts are used. */
  compose?: (input: ComposeInput) => Promise<{ reply: string; handBack?: boolean } | null>;
}

const threadFor = (messages: ThreadMessage[]) =>
  messages
    .filter((m) => !m.automated)
    .map((m) => ({ side: m.fromOwner ? ('owner' as const) : ('client' as const), text: forModel(m.text) }))
    .filter((m) => m.text)
    .slice(-8);

/** Drafts Dauob writes from the owner's details, per account and day: each one is a model call. */
export const DRAFTS_PER_DAY = 30;

/** What the model may see of one message: no identity line, no links, addresses or long numbers. */
const forModel = (text: string) => outsideText(text.split(/\r?\n/).filter((l) => !/دؤوب|Dauob/i.test(l)).join('\n'), 800);

const view = ({ uid: _uid, handled: _handled, threadId: _thread, ...rest }: FollowUp): FollowUpView => rest;
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const words = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
const bodyOk = (v: string) => v.length > 0 && v.length <= FOLLOW_UP_LIMITS.body;

/** The three approved follow-ups, or null. */
const chasesOf = (v: unknown): string[] | null => {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const all = v.map(words);
  return all.every(bodyOk) ? all : null;
};

export function parseNew(raw: unknown): NewFollowUp | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const to = line(b.to, 200);
  const ownerName = line(b.ownerName, FOLLOW_UP_LIMITS.name);
  const subject = line(b.subject, FOLLOW_UP_LIMITS.subject);
  const body = words(b.body);
  const chases = chasesOf(b.chases);
  const replyTo = b.replyTo === undefined ? undefined : typeof b.replyTo === 'string' && MESSAGE_ID.test(b.replyTo) ? b.replyTo : null;
  if (!ADDRESS.test(to) || !ownerName || !subject || !bodyOk(body) || !chases || replyTo === null) return null;
  return { to, ownerName, clientName: line(b.clientName, FOLLOW_UP_LIMITS.name) || to, subject, body, chases, auto: b.auto === true, ...(replyTo ? { replyTo } : {}) };
}

export function followUpRunner(options: Omit<FollowUpOptions, 'verify' | 'sweepMs'>) {
  const { store, accessToken, now = Date.now, dayMs = DAY } = options;
  const gmail = gmailThreads(options.fetchFn);
  const date = () => new Date(now());

  /** Writes `change` over whatever is there now; a stop written meanwhile is read again, not lost. */
  async function update(id: string, change: (f: FollowUp) => FollowUp): Promise<FollowUp | undefined> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const found = await store.get(id);
      if (!found) return undefined;
      const next = change(found.value);
      if (await store.replace(next, found.version)) return next;
    }
    throw new Error('A follow-up kept changing and could not be saved.');
  }

  const fail = (id: string, reason: 'refused' | 'gone') => update(id, (f) => ({ ...f, pending: undefined, status: 'failed', reason }));

  /** Claims, sends and confirms one message. False when another writer got there first. */
  async function deliver(found: Stored, decision: Decision & { send: { kind: SendKind; body: string } }, token: string, automatic: boolean): Promise<boolean> {
    const claimed: FollowUp = { ...decision.next, pending: { kind: decision.send.kind, at: date().toISOString() } };
    if (!(await store.replace(claimed, found.version))) return false;
    let sent: { id: string; threadId: string };
    try {
      sent = await gmail.send(token, { to: claimed.to, subject: claimed.subject, body: decision.send.body, threadId: claimed.threadId || undefined, automatic });
    } catch (err) {
      // A refusal sent nothing. Any other failure leaves the claim: whether Google took the mail is unknown.
      if (isFinal(err)) await fail(claimed.id, 'refused');
      throw err;
    }
    await update(claimed.id, (f) => ({ ...logSent(f, decision.send.kind, decision.send.body, date()), pending: undefined, threadId: sent.threadId, handled: [...f.handled, sent.id], lastSentAt: date().toISOString() }));
    return true;
  }

  /** The model's message, or null when it declined, failed or wrote what may not leave. */
  async function written(f: FollowUp, messages: ThreadMessage[], kind: 'answer' | 'chase', lang: 'ar' | 'en'): Promise<string | null> {
    if (!options.compose) return null;
    try {
      const out = await options.compose({ kind, lang, ownerName: f.ownerName, thread: threadFor(messages) });
      const text = out?.reply?.trim() ?? '';
      return out && !out.handBack && isSafeAutoText(text, lang) ? text : null;
    } catch (err) {
      console.warn('Dauob could not write a follow-up message:', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /** What Dauob may still answer by itself today across this account. */
  async function roomToday(uid: string): Promise<number> {
    const day = date().toISOString().slice(0, 10);
    const used = (await store.ofAccount(uid)).reduce((n, s) => n + (s.value.autoDay === day ? (s.value.autoToday ?? 0) : 0), 0);
    return AUTO_PER_ACCOUNT_DAY - used;
  }

  /** One conversation: what is new in it, else what silence calls for. */
  async function step(id: string): Promise<void> {
    const found = await store.get(id);
    if (!found || !isActive(found.value)) return;
    const f = found.value;
    if (f.pending) {
      if (now() - Date.parse(f.pending.at) > CLAIM_MS) await store.replace({ ...f, pending: undefined, status: 'failed', reason: 'unknownSend' }, found.version);
      return;
    }
    const token = await accessToken(f.uid, 'gmail');
    if (!token) return void (await store.replace({ ...f, status: 'failed', reason: 'disconnected' }, found.version));
    const messages = await gmail.read(token, f.threadId).catch(async (err) => {
      // He deleted the conversation, or the connection may not read it: it would fail every sweep.
      if (!isFinal(err)) throw err;
      await fail(id, err.status === 404 ? 'gone' : 'refused');
      return null;
    });
    if (!messages) return;
    const heard = onMessages(f, messages, date(), f.auto ? await roomToday(f.uid) : 0);
    let decision = heard.next === f ? onSilence(f, date(), dayMs) : heard;
    if (decision.compose) {
      const { kind, refused } = decision.compose;
      const last = messages.filter((m) => !m.fromOwner && !m.automated).at(-1);
      const lang = kind === 'answer' && last ? languageOf(last.text) : f.lang;
      const text = await written(f, messages, kind, lang);
      decision = text ? { next: decision.next, send: { kind, body: withIdentity(text, f.ownerName, lang) } } : refused;
    }
    if (decision.send) await deliver(found, { next: decision.next, send: decision.send }, token, true);
    else if (decision.next !== f) await store.replace(decision.next, found.version);
  }

  let sweeping = false;
  const drafts = new Map<string, { day: string; count: number }>();
  return {
    step,
    followed: (threadId: string) => store.followed(threadId),
    async sweep() {
      if (sweeping) return;
      sweeping = true;
      try {
        for (const { value } of await store.active()) {
          // One account's trouble does not hold up the others.
          await step(value.id).catch((err) => console.warn('A follow-up could not be handled:', err instanceof Error ? err.message : String(err)));
        }
      } finally {
        sweeping = false;
      }
    },
    /** The owner approved: the first mail leaves now. */
    async start(uid: string, input: NewFollowUp): Promise<FollowUp | 'notConnected' | 'limit' | 'refused' | 'missing' | 'already'> {
      const mine = (await store.ofAccount(uid)).map((s) => s.value);
      if (mine.filter(isActive).length >= FOLLOW_UP_LIMITS.active || mine.filter((f) => now() - Date.parse(f.createdAt) < DAY).length >= FOLLOW_UP_LIMITS.perDay) return 'limit';
      const token = await accessToken(uid, 'gmail');
      if (!token) return 'notConnected';
      // An answer to a mail: what is already in its conversation is old news, not the client's reply.
      let earlier: { threadId: string; subject: string; ids: string[] } | undefined;
      if (input.replyTo) {
        try {
          earlier = await gmail.locate(token, input.replyTo);
        } catch (err) {
          if (!isFinal(err)) throw err;
          return err.status === 404 ? 'missing' : 'refused';
        }
        if (mine.some((f) => isActive(f) && f.threadId === earlier!.threadId)) return 'already';
      }
      const at = date().toISOString();
      const f: FollowUp = {
        id: randomUUID(), uid, to: input.to, clientName: input.clientName, ownerName: input.ownerName, subject: earlier?.subject || input.subject,
        lang: textLang(input.body), chases: input.chases, auto: input.auto === true, threadId: earlier?.threadId ?? '', handled: earlier?.ids ?? [], status: 'waiting',
        since: at, lastSentAt: at, chased: 0, clientReplies: 0, acked: false, createdAt: at,
      };
      await store.add(f);
      // The first mail is the owner's own words, signed by the identity line like every other.
      try {
        await deliver((await store.get(f.id))!, { next: f, send: { kind: 'first', body: withIdentity(input.body, f.ownerName, f.lang) } }, token, false);
      } catch (err) {
        if (isFinal(err)) return 'refused';
        throw err;
      }
      return (await store.get(f.id))!.value;
    },
    /** The owner's answer to the client, sent in the same conversation, which is followed again. */
    async reply(uid: string, id: string, body: string, chases?: string[]): Promise<FollowUp | 'missing' | 'notConnected' | 'busy' | 'refused'> {
      const found = await store.get(id);
      if (!found || found.value.uid !== uid || !isActive(found.value)) return 'missing';
      // One answer for each time the client writes: nothing here sends mail on demand.
      if (found.value.pending || found.value.status !== 'yourTurn') return 'busy';
      const token = await accessToken(uid, 'gmail');
      if (!token) return 'notConnected';
      const next = afterOwnerReply(found.value, date(), chases);
      try {
        const sent = await deliver(found, { next, send: { kind: 'reply', body: withIdentity(body, next.ownerName, next.lang) } }, token, false);
        return sent ? (await store.get(id))!.value : 'busy';
      } catch (err) {
        if (isFinal(err)) return 'refused';
        throw err;
      }
    },
    /** The owner's switch: Dauob answers by itself, or only follows up with his texts. */
    /** `owner`: he answers himself and Dauob sends nothing here; `dauob`: he hands it back. */
    async setMode(uid: string, id: string, mode: 'owner' | 'dauob'): Promise<FollowUp | 'missing' | 'busy'> {
      const found = await store.get(id);
      if (!found || found.value.uid !== uid || !isActive(found.value)) return 'missing';
      if (mode === 'dauob' && found.value.status !== 'yourTurn') return 'busy';
      return (await update(id, (f) => (!isActive(f) ? f : mode === 'owner' ? takeOver(f) : f.status === 'yourTurn' ? handBackToDauob(f, date()) : f))) ?? 'missing';
    },

    /** Dauob writes the answer from his details. Nothing is sent: he reads it and sends it himself. */
    async draft(uid: string, id: string, details: string): Promise<string | 'missing' | 'notConnected' | 'limit' | 'refused'> {
      const found = await store.get(id);
      if (!found || found.value.uid !== uid || !isActive(found.value) || !found.value.threadId) return 'missing';
      const day = date().toISOString().slice(0, 10);
      const used = drafts.get(uid);
      const count = used?.day === day ? used.count : 0;
      if (count >= DRAFTS_PER_DAY) return 'limit';
      if (!options.compose) return 'refused';
      const token = await accessToken(uid, 'gmail');
      if (!token) return 'notConnected';
      let messages: ThreadMessage[];
      try {
        messages = await gmail.read(token, found.value.threadId);
      } catch (err) {
        if (isFinal(err)) return 'missing';
        throw err;
      }
      drafts.set(uid, { day, count: count + 1 });
      const last = messages.filter((m) => !m.fromOwner && !m.automated).at(-1);
      const lang = last ? languageOf(last.text) : found.value.lang;
      const out = await options.compose({ kind: 'owner', lang, ownerName: found.value.ownerName, thread: threadFor(messages), details }).catch(() => null);
      const text = out?.reply?.trim() ?? '';
      // He reads it before it leaves; it must still be in the client's language and carry no link.
      return text && text.length <= FOLLOW_UP_LIMITS.body && languageOf(text) === lang && !/https?:|www\./i.test(text) ? text : 'refused';
    },

    setAuto: async (uid: string, id: string, auto: boolean) => {
      const found = await store.get(id);
      if (!found || found.value.uid !== uid) return undefined;
      return update(id, (f) => ({ ...f, auto }));
    },
    stop: async (uid: string, id: string) => {
      const found = await store.get(id);
      if (!found || found.value.uid !== uid) return undefined;
      return update(id, (f) => (isActive(f) ? { ...f, status: 'stopped', reason: 'owner' } : f));
    },
  };
}

export function registerFollowUps(app: Express, options: FollowUpOptions) {
  const runner = followUpRunner(options);
  const { store, verify, sweepMs = SWEEP_MS } = options;

  /** The account of the verified ID token; nothing in the body says whose it is. */
  const handle = (run: (uid: string, req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      const uid = token ? await verify(token) : null;
      if (!uid) return void res.status(401).json({ error: 'Not signed in.' });
      await run(uid, req, res);
    } catch (err) {
      console.warn('A follow-up request failed:', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'It could not be done.' });
    }
  };
  const refuse = (res: Response, why: Exclude<FollowUpRefusal, 'unavailable' | 'invalid'>) =>
    res.status({ notConnected: 409, limit: 429, missing: 404, busy: 409, refused: 409, already: 409 }[why]).json({ error: why });

  app.get(FOLLOW_UP_PATH, handle(async (uid, _req, res) => {
    const mine = (await store.ofAccount(uid)).map((s) => view(s.value)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ followUps: mine });
  }));
  app.post(FOLLOW_UP_PATH, handle(async (uid, req, res) => {
    const input = parseNew(req.body);
    if (!input) return res.status(400).json({ error: 'invalid' });
    const made = await runner.start(uid, input);
    return typeof made === 'string' ? refuse(res, made) : res.json({ followUp: view(made) });
  }));
  app.post(`${FOLLOW_UP_PATH}/:id/reply`, handle(async (uid, req, res) => {
    const body = words(req.body?.body);
    const chases = req.body?.chases === undefined ? undefined : chasesOf(req.body.chases);
    if (!bodyOk(body) || chases === null) return res.status(400).json({ error: 'invalid' });
    const made = await runner.reply(uid, req.params.id, body, chases);
    return typeof made === 'string' ? refuse(res, made) : res.json({ followUp: view(made) });
  }));
  app.post(`${FOLLOW_UP_PATH}/:id/mode`, handle(async (uid, req, res) => {
    const mode = req.body?.mode;
    if (mode !== 'owner' && mode !== 'dauob') return res.status(400).json({ error: 'invalid' });
    const made = await runner.setMode(uid, req.params.id, mode);
    return typeof made === 'string' ? refuse(res, made) : res.json({ followUp: view(made) });
  }));
  app.post(`${FOLLOW_UP_PATH}/:id/draft`, handle(async (uid, req, res) => {
    const details = words(req.body?.details).slice(0, 1000);
    if (!details) return res.status(400).json({ error: 'invalid' });
    const made = await runner.draft(uid, req.params.id, details);
    return made === 'missing' || made === 'notConnected' || made === 'limit' || made === 'refused' ? refuse(res, made) : res.json({ draft: made });
  }));
  app.post(`${FOLLOW_UP_PATH}/:id/auto`, handle(async (uid, req, res) => {
    if (typeof req.body?.auto !== 'boolean') return res.status(400).json({ error: 'invalid' });
    const made = await runner.setAuto(uid, req.params.id, req.body.auto);
    return made ? res.json({ followUp: view(made) }) : refuse(res, 'missing');
  }));
  app.post(`${FOLLOW_UP_PATH}/:id/stop`, handle(async (uid, req, res) => {
    const made = await runner.stop(uid, req.params.id);
    return made ? res.json({ followUp: view(made) }) : refuse(res, 'missing');
  }));
  // Deleting the account.
  app.delete(FOLLOW_UP_PATH, handle(async (uid, _req, res) => {
    await store.removeAccount(uid);
    res.json({ ok: true });
  }));

  if (sweepMs > 0) setInterval(() => void runner.sweep().catch((err) => console.warn('Follow-ups could not be read:', err instanceof Error ? err.message : String(err))), sweepMs).unref();
  return runner;
}
