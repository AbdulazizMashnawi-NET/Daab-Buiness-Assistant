// How much of a request is read. Only the AI routes take documents, and registerAiGuard (mounted before
// this) has already turned strangers away from them; everywhere else a caller may be anyone.
import express, { type Express } from 'express';
import { AI_PATHS } from '../services/turnstileProtocol';

export const BODY_LIMITS = { signedInAi: '15mb', open: '1mb' } as const;

export function bodyParsers(app: Express) {
  app.use(AI_PATHS, express.json({ limit: BODY_LIMITS.signedInAi }));
  // The WhatsApp signature is computed over the bytes as received. A body parsed above is not read again.
  app.use(express.json({ limit: BODY_LIMITS.open, verify: (req, _res, buf) => void ((req as { rawBody?: Buffer }).rawBody = buf) }));
}
