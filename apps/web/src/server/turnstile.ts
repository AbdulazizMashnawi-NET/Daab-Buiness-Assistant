// Cloudflare Turnstile in front of the AI routes. Only browser requests pass here: webhooks, Gmail
// polling and the server's own replies to clients never go through these paths.
import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { TURNSTILE_PASS_HEADER, TURNSTILE_REFUSED, TURNSTILE_TOKEN_HEADER } from '../services/turnstileProtocol';
import { clientIp } from './clientIp';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const PASS_MS = 10 * 60_000;
const MAX_PASSES = 10_000;

export interface TurnstileOptions {
  secret: string | undefined;
  /** In production a missing secret closes the AI routes instead of opening them. */
  production: boolean;
  fetchFn?: typeof fetch;
  now?: () => number;
}

async function verified(secret: string, token: string, ip: string, fetchFn: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchFn(VERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok && ((await res.json()) as { success?: boolean }).success === true;
  } catch (err) {
    console.warn('Turnstile could not be reached:', err instanceof Error ? err.message : err);
    return false;
  }
}

export function turnstileGate({ secret, production, fetchFn = fetch, now = Date.now }: TurnstileOptions) {
  const key = secret?.trim();
  if (!key) {
    console.warn(
      production
        ? 'TURNSTILE_SECRET_KEY is missing: the AI routes are closed (503).'
        : 'TURNSTILE_SECRET_KEY is not set: the bot check is off in development.',
    );
  }
  /** pass → whose sign-in it was earned with, and until when. Lost on restart: the app then asks again. */
  const passes = new Map<string, { owner: string; until: number }>();

  return async (req: Request, res: Response, next: NextFunction) => {
    // Polling a document job (GET) calls no model.
    if (req.method !== 'POST') return next();
    if (!key) return production ? void res.status(503).json({ error: 'AI is not configured on this server.' }) : next();
    // Without a sign-in the next guard answers 401, which the app already knows how to explain.
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) return next();

    const owner = createHash('sha256').update(authorization).digest('hex');
    const held = passes.get(req.get(TURNSTILE_PASS_HEADER) ?? '');
    if (held && held.owner === owner && held.until > now()) return next();

    const token = req.get(TURNSTILE_TOKEN_HEADER) ?? '';
    if (!token || token.length > 2048 || !(await verified(key, token, clientIp(req), fetchFn))) {
      return void res.status(403).json({ error: 'The bot check failed.', code: TURNSTILE_REFUSED });
    }
    if (passes.size >= MAX_PASSES) passes.clear();
    const pass = randomBytes(24).toString('base64url');
    passes.set(pass, { owner, until: now() + PASS_MS });
    res.setHeader(TURNSTILE_PASS_HEADER, pass);
    next();
  };
}
