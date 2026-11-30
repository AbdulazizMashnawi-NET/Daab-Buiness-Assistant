// The routes that spend the Gemini key answer only a signed-in account, and each account has a
// ceiling. Counts live in memory: they reset on a restart and are kept per server instance.
import type { Express, NextFunction, Request, Response } from 'express';
import type { VerifyToken } from './webhooks/auth';

export const AI_PATHS = ['/api/dauob/suggest', '/api/dauob/edit-contract', '/api/dauob/chat', '/api/dauob/draft-contract', '/api/parse-tasks', '/api/documents'];

// One chat message can take several requests (one per tool round, then the suggestions).
export const AI_LIMITS = { perMinute: 40, perDay: 600 } as const;

const DAY = 86_400_000;

/** Mounted before the body parser, so a stranger's upload is refused unread. */
export function registerAiGuard(app: Express, verify: VerifyToken, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();

  app.use(AI_PATHS, async (req: Request, res: Response, next: NextFunction) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const uid = token ? await verify(token).catch(() => null) : null;
    if (!uid) return void res.status(401).json({ error: 'Sign in to use AI.' });
    res.locals.uid = uid;

    // Polling a document job (GET) calls no model.
    if (req.method !== 'POST') return next();
    const time = now();
    const recent = (hits.get(uid) ?? []).filter((t) => t > time - DAY);
    if (recent.length >= AI_LIMITS.perDay || recent.filter((t) => t > time - 60_000).length >= AI_LIMITS.perMinute) {
      return void res.status(429).json({ error: 'Too many requests.' });
    }
    hits.set(uid, [...recent, time]);
    next();
  });
}
