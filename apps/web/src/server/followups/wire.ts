// Where the follow-ups are switched on. They need Firebase Admin, to keep the conversations and to
// reach each account's Gmail; without it nothing is kept, so there is also nothing to erase.
import type { Express } from 'express';
import { DAY } from '../../services/followUpModel';
import { FOLLOW_UP_PATH } from '../../services/followUpProtocol';
import { adminApp, serviceAccount } from '../firebaseAdmin';
import type { VerifyToken } from '../webhooks/auth';
import { registerFollowUps, SWEEP_MS, type FollowUpOptions } from './index';
import { firestoreFollowUps } from './store';

export interface WireOptions {
  env: Record<string, string | undefined>;
  databaseId: string;
  verify: VerifyToken;
  accessToken: FollowUpOptions['accessToken'];
  compose?: FollowUpOptions['compose'];
}

/** FOLLOW_UP_DAY_MS shortens a day for trying the follow-ups out. Never in production. */
export function dayLength(env: WireOptions['env']): number {
  const asked = Number(env.FOLLOW_UP_DAY_MS);
  return env.NODE_ENV !== 'production' && Number.isFinite(asked) && asked >= 60_000 && asked < DAY ? asked : DAY;
}

export function wireFollowUps(app: Express, { env, databaseId, verify, accessToken, compose }: WireOptions) {
  const key = serviceAccount(env);
  if (!key) {
    app.use(FOLLOW_UP_PATH, (req, res) => void (req.method === 'DELETE' ? res.json({ ok: true }) : res.status(503).json({ error: 'unavailable' })));
    return undefined;
  }
  const dayMs = dayLength(env);
  if (dayMs !== DAY) console.warn(`FOLLOW_UP_DAY_MS is set: a follow-up «day» lasts ${dayMs / 1000}s. Real clients would get them that fast.`);
  return registerFollowUps(app, { store: firestoreFollowUps(adminApp(key), databaseId), verify, accessToken, compose, dayMs, sweepMs: Math.min(SWEEP_MS, dayMs / 4) });
}
