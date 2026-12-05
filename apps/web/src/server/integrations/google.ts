// Each account's own Google connections: Gmail and Calendar, each connected on its own. The refresh
// tokens are encrypted and kept at users/{uid}/integrations/{gmail|calendar}, which the browser cannot
// read (firestore.rules deny it): the app only learns whether each is connected and to which address.
// `integrations/google` is the earlier single connection that covered both: still read, and removed
// whole, because Google can only revoke all of it.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { getFirestore } from 'firebase-admin/firestore';
import { adminApp, serviceAccount } from '../firebaseAdmin';
import { GOOGLE_SERVICES, isGoogleService, type GoogleService } from '../../services/googleToolsProtocol';
import type { VerifyToken } from '../webhooks/auth';

const GMAIL = 'https://www.googleapis.com/auth/gmail';
export const SERVICE_SCOPES: Record<GoogleService, string[]> = {
  gmail: [`${GMAIL}.readonly`, `${GMAIL}.send`],
  calendar: ['https://www.googleapis.com/auth/calendar.events'],
};
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const CALLBACK_PATH = '/api/auth/google/callback';
const COOKIE = 'daab_google_oauth';
export const STATE_MS = 10 * 60_000;

export interface GoogleLink {
  connected: true;
  email: string;
  /** Encrypted (seal). */
  refreshToken: string;
  scopes: string[];
  updatedAt: string;
}

/** A service's own connection, or `google`: the earlier one that covers both. */
export type Slot = GoogleService | 'google';
const SLOTS: Slot[] = [...GOOGLE_SERVICES, 'google'];

export interface LinkStore {
  get: (uid: string, slot: Slot) => Promise<GoogleLink | undefined>;
  set: (uid: string, slot: Slot, link: GoogleLink) => Promise<void>;
  remove: (uid: string, slot: Slot) => Promise<void>;
}

export interface GoogleOptions {
  env: Record<string, string | undefined>;
  databaseId: string;
  verify: VerifyToken;
  store?: LinkStore;
  fetchFn?: typeof fetch;
  now?: () => number;
}

/** ENCRYPTION_KEY: 32 random bytes, as base64 or 64 hex characters. */
export function encryptionKey(text: string | undefined): Buffer | undefined {
  const value = text?.trim() ?? '';
  if (/^[0-9a-f]{64}$/i.test(value)) return Buffer.from(value, 'hex');
  return /^[A-Za-z0-9+/_-]{43}=?$/.test(value) ? Buffer.from(value, 'base64') : undefined;
}

/** AES-256-GCM, bound to the account: a token copied under another uid does not open. */
export function seal(plain: string, key: Buffer, uid: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(uid));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function unseal(sealed: string, key: Buffer, uid: string): string {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unknown token format.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(uid)).setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

const sign = (body: string, key: Buffer) => createHmac('sha256', createHmac('sha256', key).update('daab.google.state').digest()).update(body).digest('base64url');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function makeState(uid: string, service: GoogleService, nonce: string, key: Buffer, now: number): string {
  const body = Buffer.from(JSON.stringify({ uid, service, nonce, until: now + STATE_MS })).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/** Who asked and for which service, only when the state is ours, in time, and back in the browser that asked. */
export function readState(state: string, nonce: string, key: Buffer, now: number): { uid: string; service: GoogleService } | null {
  const [body, signature] = state.split('.');
  if (!body || !signature || !nonce || !same(signature, sign(body, key))) return null;
  const read = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { uid: string; service: unknown; nonce: string; until: number };
  return read.until > now && same(read.nonce, nonce) && isGoogleService(read.service) ? { uid: read.uid, service: read.service } : null;
}

/** The address in Google's id token. It came straight from Google over TLS, so it is only decoded. */
function emailOf(idToken: string | undefined): string | undefined {
  try {
    return JSON.parse(Buffer.from(idToken!.split('.')[1], 'base64url').toString('utf8')).email;
  } catch {
    return undefined;
  }
}

const cookieValue = (req: Request, name: string) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1] ?? '';

function firestoreStore(env: GoogleOptions['env'], databaseId: string): LinkStore | undefined {
  const key = serviceAccount(env);
  if (!key) return undefined;
  const db = getFirestore(adminApp(key), databaseId);
  const doc = (uid: string, slot: Slot) => db.doc(`users/${uid}/integrations/${slot}`);
  return {
    get: async (uid, slot) => (await doc(uid, slot).get()).data() as GoogleLink | undefined,
    set: async (uid, slot, link) => void (await doc(uid, slot).set(link)),
    remove: async (uid, slot) => void (await doc(uid, slot).delete()),
  };
}

export function registerGoogle(app: Express, options: GoogleOptions) {
  const { env, verify, fetchFn = fetch, now = Date.now } = options;
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = env.GOOGLE_REDIRECT_URI?.trim();
  const key = encryptionKey(env.ENCRYPTION_KEY);
  if (env.ENCRYPTION_KEY?.trim() && !key) console.warn('Google connection is off: ENCRYPTION_KEY must be 32 bytes (base64 or hex).');
  let store = options.store;
  try {
    store ??= firestoreStore(env, options.databaseId);
  } catch (err) {
    console.warn('Google connection is off:', err instanceof Error ? err.message : err);
  }
  const config = clientId && clientSecret && redirectUri && key && store ? { clientId, clientSecret, redirectUri, key, store } : null;

  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
  const form = (url: string, body: Record<string, string>) =>
    fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(15_000),
    });
  const revoke = (token: string) => form(REVOKE_URL, { token }).catch((err) => console.warn('Google did not take the revocation:', message(err)));

  const cookie = (value: string, maxAge: number) =>
    `${COOKIE}=${value}; Path=${CALLBACK_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${redirectUri?.startsWith('https:') ? '; Secure' : ''}`;

  const stored = async (from: LinkStore, uid: string) =>
    Object.fromEntries(await Promise.all(SLOTS.map(async (slot) => [slot, await from.get(uid, slot)] as const))) as Record<Slot, GoogleLink | undefined>;
  /** The connection a service uses: its own, or the earlier shared one. */
  const slotOf = (links: Record<Slot, GoogleLink | undefined>, service: GoogleService): Slot | null =>
    links[service] ? service : links.google ? 'google' : null;
  /** Revoking one token ends everything this Google account gave Daab, so not while another connection uses it. */
  const revokeUnlessUsed = async (token: string, email: string, others: (GoogleLink | undefined)[]) => {
    if (!others.some((other) => other?.email === email)) await revoke(token);
  };
  const open = (link: GoogleLink, uid: string) => {
    try {
      return key ? unseal(link.refreshToken, key, uid) : null;
    } catch (err) {
      // Sealed with an earlier key: it can only be deleted.
      console.warn('Google token could not be opened:', message(err));
      return null;
    }
  };

  /** The signed-in account's uid; null once a 401 was sent. */
  const account = async (req: Request, res: Response): Promise<string | null> => {
    res.setHeader('Cache-Control', 'no-store');
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const uid = token ? await verify(token).catch(() => null) : null;
    if (!uid) res.status(401).json({ error: 'Not signed in.' });
    return uid;
  };

  app.get('/api/auth/google/url', async (req, res) => {
    const uid = await account(req, res);
    if (!uid) return;
    const { service } = req.query;
    if (!isGoogleService(service)) return void res.status(400).json({ error: 'Unknown service.' });
    if (!config) return void res.status(503).json({ error: 'Google connection is not configured.' });
    // The nonce stays in this browser: a link made for one account cannot connect someone else's mailbox to it.
    const nonce = randomBytes(18).toString('base64url');
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      // Only this service's permissions; never include_granted_scopes, which would widen the token.
      scope: ['openid', 'email', ...SERVICE_SCOPES[service]].join(' '),
      // A refresh token comes back every time, also when the account connected before.
      access_type: 'offline',
      prompt: 'consent',
      state: makeState(uid, service, nonce, config.key, now()),
    }).toString();
    res.setHeader('Set-Cookie', cookie(nonce, STATE_MS / 1000));
    res.json({ url: url.toString() });
  });

  // Google sends the browser here, so there is no ID token and no bot check: the state and the cookie
  // say whose connection this is.
  app.get(CALLBACK_PATH, async (req, res) => {
    // Where the browser goes back to comes from the settings, never from the request.
    let asked: GoogleService | 'google' = 'google';
    const back = (result: 'connected' | 'cancelled' | 'scopes' | 'error') => {
      const url = new URL(env.APP_URL?.trim() || (redirectUri ? new URL(redirectUri).origin : 'http://localhost:3000'));
      url.searchParams.set('integration', `${asked}_${result}`);
      res.redirect(303, url.toString());
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Set-Cookie', cookie('', 0));
    if (!config) return back('error');
    try {
      const { state, code, error } = req.query;
      const read = typeof state === 'string' ? readState(state, cookieValue(req, COOKIE), config.key, now()) : null;
      if (!read) return back('error');
      const { uid, service } = read;
      asked = service;
      if (error === 'access_denied') return back('cancelled');
      if (typeof code !== 'string' || !code) return back('error');
      const answer = await form(TOKEN_URL, {
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: 'authorization_code',
      });
      if (!answer.ok) throw new Error(`Google refused the code (${answer.status}).`);
      const tokens = (await answer.json()) as { refresh_token?: string; id_token?: string; scope?: string };
      const email = emailOf(tokens.id_token);
      if (!tokens.refresh_token || !email) throw new Error('Google sent no refresh token or address.');
      const scopes = (tokens.scope ?? '').split(' ').filter(Boolean);
      // Google lets the person untick permissions; half a connection is not kept.
      if (!SERVICE_SCOPES[service].every((s) => scopes.includes(s))) {
        await revokeUnlessUsed(tokens.refresh_token, email, Object.values(await stored(config.store, uid)));
        return back('scopes');
      }
      await config.store.set(uid, service, { connected: true, email, refreshToken: seal(tokens.refresh_token, config.key, uid), scopes, updatedAt: new Date(now()).toISOString() });
      back('connected');
    } catch (err) {
      console.warn('Google could not be connected:', message(err));
      back('error');
    }
  });

  app.get('/api/integrations/status', async (req, res) => {
    const uid = await account(req, res);
    if (!uid) return;
    try {
      const links = store ? await stored(store, uid) : undefined;
      const of = (service: GoogleService, other: GoogleService) => {
        const slot = links ? slotOf(links, service) : null;
        const link = slot ? links![slot] : undefined;
        // joint: disconnecting this one also ends the other, which has no connection of its own.
        return { connected: link?.connected === true, email: link?.email ?? null, joint: Boolean(links?.google && !links[other]) };
      };
      res.json({ google: { available: Boolean(config), gmail: of('gmail', 'calendar'), calendar: of('calendar', 'gmail') } });
    } catch (err) {
      console.warn('Google connection could not be read:', message(err));
      res.status(502).json({ error: 'The connection could not be read.' });
    }
  });

  // Needs only the database: a connection can be removed even when the Google keys are gone.
  const disconnect = async (req: Request, res: Response, service?: GoogleService) => {
    const uid = await account(req, res);
    if (!uid) return;
    if (!store) return void res.status(503).json({ error: 'Google connection is not configured.' });
    try {
      const links = await stored(store, uid);
      // One service takes the earlier shared connection with it: Google cannot revoke half of it.
      const gone: Slot[] = service ? [service, 'google'] : SLOTS;
      const kept = SLOTS.filter((slot) => !gone.includes(slot)).map((slot) => links[slot]);
      for (const slot of gone) {
        const link = links[slot];
        const token = link && open(link, uid);
        if (token) await revokeUnlessUsed(token, link.email, kept);
        await store.remove(uid, slot);
      }
      res.json({ ok: true });
    } catch (err) {
      console.warn('Google could not be disconnected:', message(err));
      res.status(502).json({ error: 'The connection could not be removed.' });
    }
  };
  // Everything at once: deleting the account.
  app.delete('/api/integrations/google', (req, res) => disconnect(req, res));
  app.delete('/api/integrations/google/:service', (req, res) => {
    const { service } = req.params;
    return isGoogleService(service) ? disconnect(req, res, service) : void res.status(404).json({ error: 'Unknown service.' });
  });

  return {
    /**
     * A short-lived access token for this account's Gmail or Calendar. The uid must come from a
     * verified ID token (res.locals.uid), never from a request body. Null when that service is not
     * connected, or Google no longer accepts the connection.
     */
    async accessToken(uid: string, service: GoogleService): Promise<string | null> {
      if (!config) return null;
      const links = await stored(config.store, uid);
      const slot = slotOf(links, service);
      if (!slot) return null;
      const answer = await form(TOKEN_URL, {
        refresh_token: unseal(links[slot]!.refreshToken, config.key, uid),
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'refresh_token',
      });
      const body = (await answer.json().catch(() => ({}))) as { access_token?: string; error?: string };
      // Withdrawn in the Google account: say so in Settings instead of showing a dead connection.
      if (body.error === 'invalid_grant') {
        await config.store.remove(uid, slot);
        return null;
      }
      if (!answer.ok || !body.access_token) throw new Error(`Google sign-in failed (${answer.status}).`);
      return body.access_token;
    },
  };
}
