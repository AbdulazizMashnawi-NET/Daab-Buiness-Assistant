// Lets Google sign-in run on the app's own address: on daab.example the browser's authDomain is daab.example,
// so the sign-in window opens https://daab.example/__/auth/handler. Firebase Hosting serves those pages on
// <project>.firebaseapp.com; this passes them through unchanged. Only GET and HEAD: the handler is a
// page and init.json a file, nothing is posted to them.
import type { Express, Request, Response } from 'express';

export const AUTH_PROXY_PATHS = ['/__/auth', '/__/firebase'];

// Hop-by-hop headers, and the ones fetch changes by decoding the body.
const DROP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'upgrade']);

export function registerFirebaseAuthProxy(app: Express, firebaseAuthDomain: string, fetchFn: typeof fetch = fetch) {
  const upstream = `https://${firebaseAuthDomain}`;
  app.use(AUTH_PROXY_PATHS, async (req: Request, res: Response) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.sendStatus(405);
    try {
      const reply = await fetchFn(`${upstream}${req.originalUrl}`, {
        method: req.method,
        redirect: 'manual',
        headers: {
          accept: req.get('accept') ?? '*/*',
          'accept-language': req.get('accept-language') ?? '',
          'user-agent': req.get('user-agent') ?? '',
        },
      });
      res.status(reply.status);
      reply.headers.forEach((value, name) => {
        if (!DROP.has(name.toLowerCase())) res.setHeader(name, value);
      });
      if (req.method === 'HEAD') return void res.end();
      res.end(Buffer.from(await reply.arrayBuffer()));
    } catch {
      res.status(502).end();
    }
  });
}
