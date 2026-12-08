// Where the automatic mail replies are switched on. They need Firebase Admin, to keep each account's
// switch and conversations and to reach its Gmail; without it nothing is kept, so there is nothing to erase.
import type { Express } from 'express';
import { MAIL_AUTO_PATH } from '../../services/mailAutoReplyProtocol';
import { adminApp, serviceAccount } from '../firebaseAdmin';
import { registerMailAuto, type MailAutoOptions } from './index';
import { firestoreMailAuto } from './store';

export interface MailWireOptions extends Omit<MailAutoOptions, 'store'> {
  env: Record<string, string | undefined>;
  databaseId: string;
}

export function wireMailAuto(app: Express, { env, databaseId, ...options }: MailWireOptions) {
  const key = serviceAccount(env);
  if (!key) {
    app.use(MAIL_AUTO_PATH, (req, res) =>
      void (req.method === 'DELETE' ? res.json({ ok: true }) : req.method === 'GET' ? res.json({ available: false, on: false, threads: [] }) : res.status(503).json({ error: 'unavailable' })),
    );
    return undefined;
  }
  return registerMailAuto(app, { ...options, store: firestoreMailAuto(adminApp(key), databaseId) });
}
