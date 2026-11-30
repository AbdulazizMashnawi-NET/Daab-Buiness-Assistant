// Daab's own account emails over Gmail SMTP. Firebase makes the link (service account); this server
// puts it in the brand's message and sends it. Without both keys the routes answer 503 and the app
// falls back to Firebase's own email.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express, Request, Response } from 'express';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import nodemailer from 'nodemailer';
import { verificationEmail } from './verificationEmail';

export interface AuthLinks {
  signIn: (email: string, continueUrl: string) => Promise<string>;
  verify: (email: string) => Promise<string>;
  reset: (email: string) => Promise<string>;
  /** Who a Firebase ID token belongs to; null when it is not valid. */
  who: (idToken: string) => Promise<{ email: string; name?: string; verified: boolean } | null>;
}

export type SendMail = (to: string, message: { subject: string; html: string; text: string }) => Promise<void>;

export interface AuthEmailOptions {
  env: Record<string, string | undefined>;
  links?: AuthLinks;
  send?: SendMail;
  now?: () => number;
}

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const HOUR = 3_600_000;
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

function firebaseLinks(file: string): AuthLinks {
  const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(readFileSync(file, 'utf8'))) });
  const auth = getAuth(app);
  return {
    signIn: (email, url) => auth.generateSignInWithEmailLink(email, { url, handleCodeInApp: true }),
    // No continue address: only the code is used (appLink), so no authorized domain is needed.
    verify: (email) => auth.generateEmailVerificationLink(email),
    reset: (email) => auth.generatePasswordResetLink(email),
    who: async (idToken) => {
      const token = await auth.verifyIdToken(idToken).catch(() => null);
      return token?.email ? { email: token.email, name: token.name as string | undefined, verified: token.email_verified === true } : null;
    },
  };
}

/** Daab's page replaces Firebase's own: keep the one-time code and open it in the app. */
function appLink(firebaseLink: string, mode: 'resetPassword' | 'verifyEmail', appUrl: string): string {
  const code = new URL(firebaseLink).searchParams.get('oobCode');
  if (!code) throw new Error('The link has no code.');
  const url = new URL(appUrl);
  url.search = new URLSearchParams({ mode, oobCode: code }).toString();
  return url.toString();
}

const noAccount = (err: unknown) => /user-not-found|email-not-found|EMAIL_NOT_FOUND/.test(`${(err as { code?: string })?.code} ${(err as Error)?.message}`);

function gmailSender(user: string, pass: string): SendMail {
  const transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  const logo = path.join(path.dirname(fileURLToPath(import.meta.url)), 'logo-on-dark.png');
  return async (to, message) => {
    await transport.sendMail({
      from: { name: 'دأب', address: user },
      to,
      ...message,
      attachments: [{ filename: 'daab.png', path: logo, cid: 'daab-logo' }],
    });
  };
}

export function registerAuthEmails(app: Express, options: AuthEmailOptions) {
  const { env } = options;
  const file = env.FIREBASE_SERVICE_ACCOUNT_FILE?.trim();
  const user = env.GMAIL_SMTP_USER?.trim();
  const pass = env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, '');
  // Where the link brings the user back: set here, never taken from the request.
  const continueUrl = env.APP_URL?.trim() || 'http://localhost:3000';

  let links = options.links;
  let send = options.send;
  try {
    links ??= file ? firebaseLinks(file) : undefined;
    send ??= user && pass ? gmailSender(user, pass) : undefined;
  } catch (err) {
    console.warn('Daab account emails are off:', err instanceof Error ? err.message : err);
  }

  const allow = limiter(options.now ?? Date.now);
  const ready = () => Boolean(links && send);
  const langOf = (req: Request) => (req.body?.lang === 'en' ? 'en' : 'ar');
  const deliver = async (to: string, link: string, lang: 'ar' | 'en', kind: 'verify' | 'signIn' | 'reset', name?: string) =>
    send!(to, verificationEmail({ name, link, lang, kind, logoSrc: 'cid:daab-logo' }));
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
    if (!allow(`ip:${req.ip}`, MAIL_LIMITS.perCaller) || !allow(`to:${email}`, MAIL_LIMITS.perAddress)) return refuse(429, 'Too many requests.');
    return email;
  };

  app.post('/api/auth/password-reset', async (req, res) => {
    const email = askedAddress(req, res);
    if (!email) return;
    try {
      await deliver(email, appLink(await links!.reset(email), 'resetPassword', continueUrl), langOf(req), 'reset');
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
      await deliver(email, await links!.signIn(email, continueUrl), langOf(req), 'signIn');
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
      await deliver(account.email, appLink(await links!.verify(account.email), 'verifyEmail', continueUrl), langOf(req), 'verify', account.name);
      res.json({ ok: true });
    } catch (err) {
      failed(res, err);
    }
  });
}
