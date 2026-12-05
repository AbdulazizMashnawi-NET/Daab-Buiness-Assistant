// ZATCA integration, groundwork only. The settings are read and the owner can ask what is missing.
// Onboarding (certificates), the UBL invoice, its signature and the calls to Fatoora are not built, so
// nothing here contacts ZATCA.
import type { Express, Request, Response } from 'express';
import { isZatcaEnvironment, ZATCA_PATHS, type ZatcaEnvironment } from '../../services/zatcaProtocol';
import { firebaseVerifier, ownerOnly, type VerifyToken } from '../webhooks/auth';

export interface ZatcaSettings {
  /** Null when unset, or set to anything but a test environment. */
  environment: ZatcaEnvironment | null;
  baseUrl: string | null;
  missing: string[];
}

export function zatcaSettings(env: Record<string, string | undefined>): ZatcaSettings {
  const asked = env.ZATCA_ENVIRONMENT?.trim();
  const environment = isZatcaEnvironment(asked) ? asked : null;
  const url = env.ZATCA_API_BASE_URL?.trim() ?? '';
  const baseUrl = url.startsWith('https://') ? url : null;
  return { environment, baseUrl, missing: [...(environment ? [] : ['ZATCA_ENVIRONMENT']), ...(baseUrl ? [] : ['ZATCA_API_BASE_URL'])] };
}

export function registerZatca(app: Express, options: { env: Record<string, string | undefined>; firebaseApiKey: string; verify?: VerifyToken }) {
  // One taxpayer, the owner: certificates are issued per taxpayer and are not kept per account yet.
  const guard = ownerOnly(options.env.DAUOB_OWNER_UID?.trim(), options.verify ?? firebaseVerifier(options.firebaseApiKey));

  app.get(ZATCA_PATHS.status, guard, (_req: Request, res: Response) => {
    const { environment, missing } = zatcaSettings(options.env);
    res.json({ available: false, environment, missing });
  });

  app.post(ZATCA_PATHS.submissions, guard, (_req: Request, res: Response) => {
    res.status(503).json({ error: 'Sending invoices to ZATCA is not available yet.' });
  });
}
