// Each account's own Outlook connections (Microsoft 365 or Outlook.com): mail and calendar, each connected
// on its own, as with Google. The refresh tokens are sealed with the same key and kept at
// users/{uid}/integrations/{outlookMail|outlookCalendar}, which the browser cannot read (firestore.rules deny
// it). Not shown in Settings yet: the row there still reads "coming later".
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { getFirestore } from 'firebase-admin/firestore';
import { adminApp, serviceAccount } from '../firebaseAdmin';
import type { VerifyToken } from '../webhooks/auth';
import { encryptionKey, seal, unseal } from './google';

export const MICROSOFT_SERVICES = ['mail', 'calendar'] as const;
export type MicrosoftService = (typeof MICROSOFT_SERVICES)[number];
export const isMicrosoftService = (value: unknown): value is MicrosoftService => MICROSOFT_SERVICES.includes(value as MicrosoftService);

/** Graph permissions each service needs, as Microsoft names them without the https://graph.microsoft.com/ prefix. */
export const SERVICE_SCOPES: Record<MicrosoftService, string[]> = {
  mail: ['Mail.Read', 'Mail.Send'],
  calendar: ['Calendars.ReadWrite'],
};
const GRAPH = 'https://graph.microsoft.com/';
export const CALLBACK_PATH = '/api/auth/microsoft/callback';
const COOKIE = 'daab_microsoft_oauth';
export const STATE_MS = 10 * 60_000;
const SLOT: Record<MicrosoftService, string> = { mail: 'outlookMail', calendar: 'outlookCalendar' };

export interface MicrosoftLink {
  connected: true;
  email: string;
  /** Encrypted (seal). Microsoft hands out a new one on every refresh, and the newest is kept. */
  refreshToken: string;
  scopes: string[];
  updatedAt: string;
}

export interface MicrosoftStore {
  get: (uid: string, service: MicrosoftService) => Promise<MicrosoftLink | undefined>;
  set: (uid: string, service: MicrosoftService, link: MicrosoftLink) => Promise<void>;
  remove: (uid: string, service: MicrosoftService) => Promise<void>;
}

export interface MicrosoftOptions {
  env: Record<string, string | undefined>;
  databaseId: string;
  verify: VerifyToken;
  store?: MicrosoftStore;
  fetchFn?: typeof fetch;
  now?: () => number;
}

/** Graph scopes as compared: no prefix, lower case. The token answer may write them either way. */
export const plainScope = (scope: string) => (scope.toLowerCase().startsWith(GRAPH) ? scope.slice(GRAPH.length) : scope).toLowerCase();

// Its own label: a Google state is never accepted here, nor the other way round.
const sign = (body: string, key: Buffer) => createHmac('sha256', createHmac('sha256', key).update('daab.microsoft.state').digest()).update(body).digest('base64url');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function makeState(uid: string, service: MicrosoftService, nonce: string, key: Buffer, now: number): string {
  const body = Buffer.from(JSON.stringify({ uid, service, nonce, until: now + STATE_MS })).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/** Who asked and for which service, only when the state is ours, in time, and back in the browser that asked. */
export function readState(state: string, nonce: string, key: Buffer, now: number): { uid: string; service: MicrosoftService } | null {
  const [body, signature] = state.split('.');
  if (!body || !signature || !nonce || !same(signature, sign(body, key))) return null;
  const read = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { uid: string; service: unknown; nonce: string; until: number };
  return read.until > now && same(read.nonce, nonce) && isMicrosoftService(read.service) ? { uid: read.uid, service: read.service } : null;
}

/** The address in Microsoft's id token: `email` is often missing, `preferred_username` is the sign-in name. */
export function emailOf(idToken: string | undefined): string | undefined {
  try {
    const claims = JSON.parse(Buffer.from(idToken!.split('.')[1], 'base64url').toString('utf8')) as { email?: string; preferred_username?: string };
    const email = claims.email ?? claims.preferred_username;
    return email?.includes('@') ? email : undefined;
  } catch {
    return undefined;
  }
}

const cookieValue = (req: Request, name: string) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1] ?? '';

function firestoreStore(env: MicrosoftOptions['env'], databaseId: string): MicrosoftStore | undefined {
  const key = serviceAccount(env);
  if (!key) return undefined;
  const db = getFirestore(adminApp(key), databaseId);
  const doc = (uid: string, service: MicrosoftService) => db.doc(`users/${uid}/integrations/${SLOT[service]}`);
  return {
    get: async (uid, service) => (await doc(uid, service).get()).data() as MicrosoftLink | undefined,
    set: async (uid, service, link) => void (await doc(uid, service).set(link)),
    remove: async (uid, service) => void (await doc(uid, service).delete()),
  };
}

export function registerMicrosoft(app: Express, options: MicrosoftOptions) {
  const { env, verify, fetchFn = fetch, now = Date.now } = options;
  const clientId = env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = env.MICROSOFT_CLIENT_SECRET?.trim();
  const redirectUri = env.MICROSOFT_REDIRECT_URI?.trim();
  // `common`: work and personal accounts alike. A tenant id limits it to one organisation.
  const tenant = env.MICROSOFT_TENANT?.trim() || 'common';
  const authority = `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0`;
  const key = encryptionKey(env.ENCRYPTION_KEY);
  let store = options.store;
  try {
    store ??= firestoreStore(env, options.databaseId);
  } catch (err) {
    console.warn('Outlook connection is off:', err instanceof Error ? err.message : err);
  }
  const config = clientId && clientSecret && redirectUri && key && store ? { clientId, clientSecret, redirectUri, key, store } : null;

  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
  const form = (body: Record<string, string>) =>
    fetchFn(`${authority}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(15_000),
    });
  const cookie = (value: string, maxAge: number) =>
    `${COOKIE}=${value}; Path=${CALLBACK_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${redirectUri?.startsWith('https:') ? '; Secure' : ''}`;
  const granted = (service: MicrosoftService, scopes: string[]) => {
    const have = new Set(scopes.map(plainScope));
    return SERVICE_SCOPES[service].every((s) => have.has(s.toLowerCase()));
  };

  /** The signed-in account's uid; null once a 401 was sent. */
  const account = async (req: Request, res: Response): Promise<string | null> => {
    res.setHeader('Cache-Control', 'no-store');
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const uid = token ? await verify(token).catch(() => null) : null;
    if (!uid) res.status(401).json({ error: 'Not signed in.' });
    return uid;
  };

  app.get('/api/auth/microsoft/url', async (req, res) => {
    const uid = await account(req, res);
    if (!uid) return;
    const { service } = req.query;
    if (!isMicrosoftService(service)) return void res.status(400).json({ error: 'Unknown service.' });
    if (!config) return void res.status(503).json({ error: 'Outlook connection is not configured.' });
    const nonce = randomBytes(18).toString('base64url');
    const url = new URL(`${authority}/authorize`);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      response_mode: 'query',
      // offline_access brings the refresh token; only this service's Graph permissions besides.
      scope: ['openid', 'email', 'profile', 'offline_access', ...SERVICE_SCOPES[service].map((s) => GRAPH + s)].join(' '),
      prompt: 'select_account',
      state: makeState(uid, service, nonce, config.key, now()),
    }).toString();
    res.setHeader('Set-Cookie', cookie(nonce, STATE_MS / 1000));
    res.json({ url: url.toString() });
  });

  // Microsoft sends the browser here: the state and the cookie say whose connection this is.
  app.get(CALLBACK_PATH, async (req, res) => {
    let asked = 'outlook';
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
      asked = SLOT[service];
      if (error === 'access_denied' || error === 'consent_required') return back('cancelled');
      if (typeof code !== 'string' || !code) return back('error');
      const answer = await form({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: 'authorization_code',
        scope: SERVICE_SCOPES[service].map((s) => GRAPH + s).concat('offline_access').join(' '),
      });
      if (!answer.ok) throw new Error(`Microsoft refused the code (${answer.status}).`);
      const tokens = (await answer.json()) as { refresh_token?: string; id_token?: string; scope?: string };
      const email = emailOf(tokens.id_token);
      if (!tokens.refresh_token || !email) throw new Error('Microsoft sent no refresh token or address.');
      const scopes = (tokens.scope ?? '').split(' ').filter(Boolean);
      // An organisation's admin can withhold a permission; half a connection is not kept.
      if (!granted(service, scopes)) return back('scopes');
      await config.store.set(uid, service, { connected: true, email, refreshToken: seal(tokens.refresh_token, config.key, uid), scopes, updatedAt: new Date(now()).toISOString() });
      back('connected');
    } catch (err) {
      console.warn('Outlook could not be connected:', message(err));
      back('error');
    }
  });

  app.get('/api/integrations/microsoft/status', async (req, res) => {
    const uid = await account(req, res);
    if (!uid) return;
    try {
      const of = async (service: MicrosoftService) => {
        const link = store ? await store.get(uid, service) : undefined;
        return { connected: link?.connected === true, email: link?.email ?? null };
      };
      res.json({ available: Boolean(config), mail: await of('mail'), calendar: await of('calendar') });
    } catch (err) {
      console.warn('Outlook connection could not be read:', message(err));
      res.status(502).json({ error: 'The connection could not be read.' });
    }
  });

  // Microsoft has no endpoint to withdraw one refresh token: the sealed token is deleted here, and the
  // owner can remove Daab entirely at account.microsoft.com, under app permissions.
  const disconnect = async (req: Request, res: Response, services: readonly MicrosoftService[]) => {
    const uid = await account(req, res);
    if (!uid) return;
    if (!store) return void res.status(503).json({ error: 'Outlook connection is not configured.' });
    try {
      for (const service of services) await store.remove(uid, service);
      res.json({ ok: true });
    } catch (err) {
      console.warn('Outlook could not be disconnected:', message(err));
      res.status(502).json({ error: 'The connection could not be removed.' });
    }
  };
  // Both at once: deleting the account.
  app.delete('/api/integrations/microsoft', (req, res) => disconnect(req, res, MICROSOFT_SERVICES));
  app.delete('/api/integrations/microsoft/:service', (req, res) => {
    const { service } = req.params;
    return isMicrosoftService(service) ? disconnect(req, res, [service]) : void res.status(404).json({ error: 'Unknown service.' });
  });

  return {
    /**
     * A short-lived Graph access token for this account's Outlook mail or calendar. The uid must come from
     * a verified ID token, never from a request body. Null when not connected, or no longer accepted.
     */
    async accessToken(uid: string, service: MicrosoftService): Promise<string | null> {
      if (!config) return null;
      const link = await config.store.get(uid, service);
      if (!link) return null;
      const answer = await form({
        refresh_token: unseal(link.refreshToken, config.key, uid),
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'refresh_token',
        scope: SERVICE_SCOPES[service].map((s) => GRAPH + s).concat('offline_access').join(' '),
      });
      const body = (await answer.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string };
      // Withdrawn at account.microsoft.com, or expired after 90 days unused.
      if (body.error === 'invalid_grant') {
        await config.store.remove(uid, service);
        return null;
      }
      if (!answer.ok || !body.access_token) throw new Error(`Microsoft sign-in failed (${answer.status}).`);
      // The refresh token rotates: keep the new one, or the connection dies once the old one lapses.
      if (body.refresh_token) await config.store.set(uid, service, { ...link, refreshToken: seal(body.refresh_token, config.key, uid), updatedAt: new Date(now()).toISOString() });
      return body.access_token;
    },
  };
}
