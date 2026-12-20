// The routes that spend the Gemini key answer only a signed-in account that passed the bot check,
// and each address and each account has a ceiling. Counts live in memory: they reset on a restart
// and are kept per server instance.
import type { Express, NextFunction, Request, Response } from 'express';
import { AI_PATHS } from '../services/turnstileProtocol';
import { clientIp } from './clientIp';
import type { VerifyToken } from './webhooks/auth';

export { AI_PATHS };

// One chat message can take several requests (one per tool round, then the suggestions).
export const AI_LIMITS = { perMinute: 40, perDay: 600 } as const;
// Higher than an account's: an office shares one address.
export const IP_LIMITS = { perMinute: 80, perDay: 2000 } as const;
/** The scan calls no model and needs no account, so each address gets its own small ceiling. */
export const SCAN_LIMITS = { perMinute: 20, perDay: 500 } as const;

/** Checking a large file takes the server over a second on its one thread, so documents have a lower ceiling. */
export const DOCUMENT_UPLOAD_LIMITS = { perMinute: 10, perDay: 200 } as const;

const DAY = 86_400_000;
const MAX_KEYS = 10_000;

/** Counts a request against `key`; false once the key is at a ceiling. */
function ceiling(limits: { perMinute: number; perDay: number }, now: () => number) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const time = now();
    const recent = (hits.get(key) ?? []).filter((t) => t > time - DAY);
    if (recent.length >= limits.perDay || recent.filter((t) => t > time - 60_000).length >= limits.perMinute) return false;
    if (hits.size >= MAX_KEYS) {
      for (const [k, times] of hits) if (times[times.length - 1] <= time - DAY) hits.delete(k);
    }
    hits.set(key, [...recent, time]);
    return true;
  };
}

type Guard = (req: Request, res: Response, next: NextFunction) => unknown;

/** Mounted before the body parser, so a stranger's upload is refused unread. */
export function registerAiGuard(app: Express, verify: VerifyToken, now: () => number = Date.now, botCheck?: Guard) {
  const allowAddress = ceiling(IP_LIMITS, now);
  const allowAccount = ceiling(AI_LIMITS, now);
  const allowDocument = ceiling(DOCUMENT_UPLOAD_LIMITS, now);
  const tooMany = (res: Response) => void res.status(429).json({ error: 'Too many requests.' });

  const allowScan = ceiling(SCAN_LIMITS, now);
  app.use('/api/dauob/proactive-scan', (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST' || allowScan(clientIp(req))) return next();
    tooMany(res);
  });

  // First, so a flood costs neither a bot check nor an account lookup.
  app.use(AI_PATHS, (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST' || allowAddress(clientIp(req))) return next();
    tooMany(res);
  });

  if (botCheck) app.use(AI_PATHS, botCheck);

  app.use(AI_PATHS, async (req: Request, res: Response, next: NextFunction) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const uid = token ? await verify(token).catch(() => null) : null;
    if (!uid) return void res.status(401).json({ error: 'Sign in to use AI.' });
    res.locals.uid = uid;

    // Polling a document job (GET) calls no model.
    // baseUrl is the mount path as the caller typed it, in any case.
    const upload = req.baseUrl.toLowerCase() === '/api/documents';
    if (req.method !== 'POST' || ((!upload || allowDocument(uid)) && allowAccount(uid))) return next();
    tooMany(res);
  });
}
