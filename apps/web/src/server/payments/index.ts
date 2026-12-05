// Payment links, groundwork only. The keys are read and the owner can ask what is missing, but no
// provider adapter exists: nothing here calls a payment company, takes a notice or changes a record.
import type { Express, Request, Response } from 'express';
import { PAYMENT_PATHS } from '../../services/paymentProtocol';
import { firebaseVerifier, ownerOnly, type VerifyToken } from '../webhooks/auth';

const KEYS = ['PAYMENT_PROVIDER', 'PAYMENT_SECRET_KEY', 'PAYMENT_WEBHOOK_SECRET'] as const;

/** Which keys are still empty. Names only: a value never leaves this function. */
export const missingPaymentKeys = (env: Record<string, string | undefined>) => KEYS.filter((key) => !env[key]?.trim());

export function registerPayments(app: Express, options: { env: Record<string, string | undefined>; firebaseApiKey: string; verify?: VerifyToken }) {
  // One merchant account, the owner's, as with the client channels.
  const guard = ownerOnly(options.env.DAUOB_OWNER_UID?.trim(), options.verify ?? firebaseVerifier(options.firebaseApiKey));

  app.get(PAYMENT_PATHS.status, guard, (_req: Request, res: Response) => {
    res.json({ available: false, missing: missingPaymentKeys(options.env) });
  });

  app.post(PAYMENT_PATHS.links, guard, (_req: Request, res: Response) => {
    res.status(503).json({ error: 'Payment links are not available yet.' });
  });
}
