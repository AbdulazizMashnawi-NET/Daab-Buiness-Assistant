// Each account's own Google connection (Gmail and Calendar). The refresh token is encrypted and kept
// at users/{uid}/integrations/google, which the browser cannot read (firestore.rules deny it): the
// app only learns whether it is connected and to which address.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { getFirestore } from 'firebase-admin/firestore';
import { adminApp, serviceAccount } from '../firebaseAdmin';
import type { VerifyToken } from '../webhooks/auth';

const GMAIL = 'https://www.googleapis.com/auth/gmail';
export const REQUIRED_SCOPES = [`${GMAIL}.readonly`, `${GMAIL}.send`, 'https://www.googleapis.com/auth/calendar.events'];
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

export interface LinkStore {
  get: (uid: string) => Promise<GoogleLink | undefined>;
  set: (uid: string, link: GoogleLink) => Promise<void>;
  remove: (uid: string) => Promise<void>;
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

export function makeState(uid: string, nonce: string, key: Buffer, now: number): string {
  const body = Buffer.from(JSON.stringify({ uid, nonce, until: now + STATE_MS })).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/** The account that asked, only when the state is ours, in time, and back in the browser that asked. */
export function readState(state: string, nonce: string, key: Buffer, now: number): string | null {
  const [body, signature] = state.split('.');
  if (!body || !signature || !nonce || !same(signature, sign(body, key))) return null;
  const read = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { uid: string; nonce: string; until: number };
  return read.until > now && same(read.nonce, nonce) ? read.uid : null;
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
  const doc = (uid: string) => db.doc(`users/${uid}/integrations/google`);
  return {
    get: async (uid) => (await doc(uid).get()).data() as GoogleLink | undefined,
    set: async (uid, link) => void (await doc(uid).set(link)),
    remove: async (uid) => void (await doc(uid).delete()),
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
    if (!config) return void res.status(503).json({ error: 'Google connection is not configured.' });
    // The nonce stays in this browser: a link made for one account cannot connect someone else's mailbox to it.
    const nonce = randomBytes(18).toString('base64url');
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: ['openid', 'email', ...REQUIRED_SCOPES].join(' '),
      // A refresh token comes back every time, also when the account connected before.
      access_type: 'offline',
      prompt: 'consent',
      state: makeState(uid, nonce, config.key, now()),
    }).toString();
    res.setHeader('Set-Cookie', cookie(nonce, STATE_MS / 1000));
    res.json({ url: url.toString() });
  });

  // Google sends the browser here, so there is no ID token and no bot check: the state and the cookie
  // say whose connection this is.
  app.get(CALLBACK_PATH, async (req, res) => {
    // Where the browser goes back to comes from the settings, never from the request.
    const back = (result: 'connected' | 'cancelled' | 'scopes' | 'error') => {
      const url = new URL(env.APP_URL?.trim() || (redirectUri ? new URL(redirectUri).origin : 'http://localhost:3000'));
      url.searchParams.set('integration', `google_${result}`);
      res.redirect(303, url.toString());
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Set-Cookie', cookie('', 0));
    if (!config) return back('error');
    try {
      const { state, code, error } = req.query;
      const uid = typeof state === 'string' ? readState(state, cookieValue(req, COOKIE), config.key, now()) : null;
      if (!uid) return back('error');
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
      if (!REQUIRED_SCOPES.every((s) => scopes.includes(s))) {
        await revoke(tokens.refresh_token);
        return back('scopes');
      }
      await config.store.set(uid, { connected: true, email, refreshToken: seal(tokens.refresh_token, config.key, uid), scopes, updatedAt: new Date(now()).toISOString() });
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
      const link = await store?.get(uid);
      res.json({ google: { available: Boolean(config), connected: link?.connected === true, email: link?.email ?? null } });
    } catch (err) {
      console.warn('Google connection could not be read:', message(err));
      res.status(502).json({ error: 'The connection could not be read.' });
    }
  });

  // Needs only the database: a connection can be removed even when the Google keys are gone.
  app.delete('/api/integrations/google', async (req, res) => {
    const uid = await account(req, res);
    if (!uid) return;
    if (!store) return void res.status(503).json({ error: 'Google connection is not configured.' });
    try {
      const link = await store.get(uid);
      if (link && key) {
        try {
          await revoke(unseal(link.refreshToken, key, uid));
        } catch (err) {
          // Sealed with an earlier key: it can only be deleted.
          console.warn('Google token could not be opened:', message(err));
        }
      }
      await store.remove(uid);
      res.json({ ok: true });
    } catch (err) {
      console.warn('Google could not be disconnected:', message(err));
      res.status(502).json({ error: 'The connection could not be removed.' });
    }
  });

  return {
    /**
     * A short-lived access token for this account's Gmail and Calendar, for the tools that will use
     * them. The uid must come from a verified ID token (res.locals.uid), never from a request body.
     * Null when the account is not connected, or Google no longer accepts the connection.
     */
    async accessToken(uid: string): Promise<string | null> {
      if (!config) return null;
      const link = await config.store.get(uid);
      if (!link) return null;
      const answer = await form(TOKEN_URL, {
        refresh_token: unseal(link.refreshToken, config.key, uid),
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'refresh_token',
      });
      const body = (await answer.json().catch(() => ({}))) as { access_token?: string; error?: string };
      // Withdrawn in the Google account: say so in Settings instead of showing a dead connection.
      if (body.error === 'invalid_grant') {
        await config.store.remove(uid);
        return null;
      }
      if (!answer.ok || !body.access_token) throw new Error(`Google sign-in failed (${answer.status}).`);
      return body.access_token;
    },
  };
}
