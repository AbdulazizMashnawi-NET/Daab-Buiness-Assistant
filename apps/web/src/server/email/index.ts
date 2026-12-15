// Daab's own account emails, over Resend (HTTPS) or Gmail SMTP. Firebase makes the link (service
// account); this server puts it in the brand's message and sends it. Without a sender the routes answer
// 503 and the app falls back to Firebase's own email.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express, Request, Response } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import nodemailer from 'nodemailer';
import { clientIp } from '../clientIp';
import { adminApp, serviceAccount, type ServiceAccountKey } from '../firebaseAdmin';
import { resendSender } from './resend';
import { verificationEmail, type Theme } from './verificationEmail';
import { welcomeEmail } from './welcomeEmail';

export { serviceAccount };

export interface AuthLinks {
  signIn: (email: string) => Promise<string>;
  verify: (email: string) => Promise<string>;
  reset: (email: string) => Promise<string>;
  /** Who a Firebase ID token belongs to; null when it is not valid. */
  who: (idToken: string) => Promise<{ uid: string; email: string; name?: string; verified: boolean } | null>;
  /** The account as it is now: its name (the token can predate a name set at sign-up) and when it was made. */
  profile?: (uid: string) => Promise<{ name?: string; createdAt: number }>;
}

/** Marks who was welcomed, so the welcome email goes once per account. */
export interface WelcomeStore {
  /** True only for the first caller for this account; it marks the account as welcomed. */
  claim: (uid: string) => Promise<boolean>;
  /** Undoes a claim whose email could not be sent, so it can be tried again. */
  release: (uid: string) => Promise<void>;
}

export type SendMail = (to: string, message: { subject: string; html: string; text: string; images: { cid: string; file: string }[] }) => Promise<void>;

export interface AuthEmailOptions {
  env: Record<string, string | undefined>;
  links?: AuthLinks;
  send?: SendMail;
  now?: () => number;
  /** Firestore database of the app; the welcome store lives there. */
  databaseId?: string;
  welcomes?: WelcomeStore;
}

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const HOUR = 3_600_000;
/** Only an account made this recently is welcomed; older accounts never get it late. */
export const WELCOME_WINDOW = 24 * HOUR;
export const MAIL_LIMITS = { perAddress: 4, perCaller: 12 } as const;

/** Anyone may ask for a sign-in link, so each address and each caller get a few an hour. */
function limiter(now: () => number) {
  const hits = new Map<string, number[]>();
  return (key: string, max: number) => {
    const since = now() - HOUR;
    const recent = (hits.get(key) ?? []).filter((t) => t > since);
    if (recent.length >= max) return false;
    if (hits.size > 5000) hits.clear();
    hits.set(key, [...recent, now()]);
    return true;
  };
}

function firebaseLinks(key: ServiceAccountKey): AuthLinks {
  const app = adminApp(key);
  // Firebase insists on an authorized continue address for a sign-in link. The project's own domain
  // always is one, and only the code is used (appLink), so nobody has to add the app's domain.
  const projectUrl = `https://${key.project_id}.firebaseapp.com`;
  const auth = getAuth(app);
  return {
    signIn: (email) => auth.generateSignInWithEmailLink(email, { url: projectUrl, handleCodeInApp: true }),
    verify: (email) => auth.generateEmailVerificationLink(email),
    reset: (email) => auth.generatePasswordResetLink(email),
    who: async (idToken) => {
      const token = await auth.verifyIdToken(idToken).catch(() => null);
      return token?.email ? { uid: token.uid, email: token.email, name: token.name as string | undefined, verified: token.email_verified === true } : null;
    },
    profile: async (uid) => {
      const record = await auth.getUser(uid);
      return { name: record.displayName ?? undefined, createdAt: Date.parse(record.metadata.creationTime) };
    },
  };
}

/** `users/{uid}.welcomedAt`, set in a transaction so two calls at once still send one email. */
function firestoreWelcomes(key: ServiceAccountKey, databaseId?: string): WelcomeStore {
  const app = adminApp(key);
  const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  const doc = (uid: string) => db.doc(`users/${uid}`);
  return {
    claim: (uid) =>
      db.runTransaction(async (tx) => {
        if ((await tx.get(doc(uid))).get('welcomedAt')) return false;
        tx.set(doc(uid), { welcomedAt: FieldValue.serverTimestamp() }, { merge: true });
        return true;
      }),
    release: async (uid) => void (await doc(uid).set({ welcomedAt: FieldValue.delete() }, { merge: true })),
  };
}

/** Daab's page replaces Firebase's own: keep the one-time code and open it in the app. */
function appLink(firebaseLink: string, mode: 'resetPassword' | 'verifyEmail' | 'signIn', appUrl: string, lang: 'ar' | 'en'): string {
  const from = new URL(firebaseLink).searchParams;
  const code = from.get('oobCode');
  if (!code) throw new Error('The link has no code.');
  // The app finishes a sign-in with the browser SDK, which wants the project's public key too.
  const apiKey = mode === 'signIn' ? from.get('apiKey') : null;
  const url = new URL(appUrl);
  url.search = new URLSearchParams({ mode, oobCode: code, ...(apiKey ? { apiKey } : {}), lang }).toString();
  return url.toString();
}

const noAccount = (err: unknown) => /user-not-found|email-not-found|EMAIL_NOT_FOUND/.test(`${(err as { code?: string })?.code} ${(err as Error)?.message}`);

function gmailSender(user: string, pass: string): SendMail {
  // Short waits: where the host blocks SMTP, the app should get to Firebase's email soon.
  const transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass }, connectionTimeout: 10_000, greetingTimeout: 10_000 });
  const here = path.dirname(fileURLToPath(import.meta.url));
  return async (to, { images, ...message }) => {
    await transport.sendMail({
      from: { name: 'دأب', address: user },
      to,
      ...message,
      attachments: [
        { filename: 'daab.png', path: path.join(here, 'logo-on-dark.png'), cid: 'daab-logo' },
        ...images.map(({ cid, file }) => ({ filename: file, path: path.join(here, 'art', file), cid })),
      ],
    });
  };
}

export function registerAuthEmails(app: Express, options: AuthEmailOptions) {
  const { env } = options;
  const user = env.GMAIL_SMTP_USER?.trim();
  const pass = env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, '');
  // Where the link brings the user back: set here, never taken from the request.
  const continueUrl = env.APP_URL?.trim() || 'http://localhost:3000';

  let links = options.links;
  let send = options.send;
  let welcomes = options.welcomes;
  try {
    const key = links && welcomes ? undefined : serviceAccount(env);
    if (key) {
      links ??= firebaseLinks(key);
      welcomes ??= firestoreWelcomes(key, options.databaseId);
    }
    // Resend first: it works over HTTPS where the host blocks SMTP. Gmail SMTP stays for hosts that allow it.
    const resendKey = env.RESEND_API_KEY?.trim();
    const resendFromAddress = env.RESEND_FROM?.trim();
    send ??= resendKey && resendFromAddress ? resendSender(resendKey, resendFromAddress) : user && pass ? gmailSender(user, pass) : undefined;
  } catch (err) {
    console.warn('Daab account emails are off:', err instanceof Error ? err.message : err);
  }

  const allow = limiter(options.now ?? Date.now);
  const ready = () => Boolean(links && send);
  const langOf = (req: Request) => (req.body?.lang === 'en' ? 'en' : 'ar');
  // The email looks like the app did when it was asked for: its language and its theme.
  const themeOf = (req: Request): Theme => (req.body?.theme === 'dark' ? 'dark' : 'light');
  const deliver = async (req: Request, to: string, link: string, kind: 'verify' | 'signIn' | 'reset', name?: string) =>
    send!(to, verificationEmail({ name, link, lang: langOf(req), theme: themeOf(req), kind, logoSrc: 'cid:daab-logo', art: true }));
  const failed = (res: Response, err: unknown) => {
    console.warn('Daab could not send an account email:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'The email could not be sent.' });
  };

  /** The address a signed-out visitor typed, checked and counted; null once an answer was sent. */
  const askedAddress = (req: Request, res: Response): string | null => {
    const refuse = (status: number, error: string) => (res.status(status).json({ error }), null);
    if (!ready()) return refuse(503, 'Account email is not configured.');
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !EMAIL.test(email)) return refuse(400, 'Invalid email.');
    if (!allow(`ip:${clientIp(req)}`, MAIL_LIMITS.perCaller) || !allow(`to:${email}`, MAIL_LIMITS.perAddress)) return refuse(429, 'Too many requests.');
    return email;
  };

  app.post('/api/auth/password-reset', async (req, res) => {
    const email = askedAddress(req, res);
    if (!email) return;
    try {
      await deliver(req, email, appLink(await links!.reset(email), 'resetPassword', continueUrl, langOf(req)), 'reset');
      res.json({ ok: true });
    } catch (err) {
      // The same answer for an address with no account, so nobody learns who has one.
      if (noAccount(err)) return void res.json({ ok: true });
      failed(res, err);
    }
  });

  app.post('/api/auth/sign-in-link', async (req, res) => {
    const email = askedAddress(req, res);
    if (!email) return;
    try {
      await deliver(req, email, appLink(await links!.signIn(email), 'signIn', continueUrl, langOf(req)), 'signIn');
      res.json({ ok: true });
    } catch (err) {
      failed(res, err);
    }
  });

  app.post('/api/auth/verification-email', async (req, res) => {
    if (!ready()) return void res.status(503).json({ error: 'Account email is not configured.' });
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    // The address comes from the account itself, so nobody can have it sent elsewhere.
    const account = token ? await links!.who(token).catch(() => null) : null;
    if (!account) return void res.status(401).json({ error: 'Not signed in.' });
    if (account.verified) return void res.json({ ok: true });
    if (!allow(`to:${account.email}`, MAIL_LIMITS.perAddress)) return void res.status(429).json({ error: 'Too many requests.' });
    try {
      await deliver(req, account.email, appLink(await links!.verify(account.email), 'verifyEmail', continueUrl, langOf(req)), 'verify', account.name);
      res.json({ ok: true });
    } catch (err) {
      failed(res, err);
    }
  });

  // Sent once per account, after it is made. The address and name come from the account itself.
  app.post('/api/auth/welcome', async (req, res) => {
    if (!ready() || !welcomes) return void res.status(503).json({ error: 'Account email is not configured.' });
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const account = token ? await links!.who(token).catch(() => null) : null;
    if (!account) return void res.status(401).json({ error: 'Not signed in.' });
    // The account's age decides, so when it cannot be read nothing is sent (an old account must never be welcomed late).
    const profile = links!.profile ? await links!.profile(account.uid).catch(() => null) : undefined;
    if (profile === null) return void res.json({ ok: true, sent: false });
    if (profile && (options.now ?? Date.now)() - profile.createdAt > WELCOME_WINDOW) return void res.json({ ok: true, sent: false });
    try {
      if (!(await welcomes.claim(account.uid))) return void res.json({ ok: true, sent: false });
    } catch (err) {
      return failed(res, err);
    }
    try {
      const name = profile?.name ?? account.name;
      await send!(account.email, welcomeEmail({ name, appUrl: continueUrl, lang: langOf(req), theme: themeOf(req), logoSrc: 'cid:daab-logo', art: true }));
      res.json({ ok: true, sent: true });
    } catch (err) {
      await welcomes.release(account.uid).catch(() => undefined);
      failed(res, err);
    }
  });
}
