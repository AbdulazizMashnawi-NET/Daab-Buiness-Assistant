// Headers every answer carries. Framing is limited to this origin, not refused: Google sign-in frames
// /__/auth/iframe from the app's own pages. No script or connect rules here: Firebase, Turnstile and
// the fonts would each need listing and testing first.
import type { NextFunction, Request, Response } from 'express';

export function securityHeaders(production: boolean) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'self'");
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Browsers remember this one, so never from a development server.
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  };
}
