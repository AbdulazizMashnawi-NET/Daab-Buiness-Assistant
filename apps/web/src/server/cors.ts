// Which other origins may call /api from a browser. It only adds headers: a same-origin request also
// carries Origin, so nothing is refused here, and the browser blocks what gets no permission.
import type { NextFunction, Request, Response } from 'express';
import { TURNSTILE_PASS_HEADER, TURNSTILE_TOKEN_HEADER } from '../services/turnstileProtocol';

export function cors(allowedOrigin: string | undefined) {
  const allowed = new Set(
    ['http://localhost:3000', ...(allowedOrigin ?? '').split(',')].map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
  );
  return (req: Request, res: Response, next: NextFunction) => {
    res.vary('Origin');
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Expose-Headers', TURNSTILE_PASS_HEADER);
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', `Content-Type, Authorization, ${TURNSTILE_TOKEN_HEADER}, ${TURNSTILE_PASS_HEADER}`);
      }
    }
    if (req.method === 'OPTIONS') return void res.sendStatus(204);
    next();
  };
}
