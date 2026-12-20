import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { bodyParsers } from './bodyLimits';

test('only the AI routes read a large body', async () => {
  const app = express();
  bodyParsers(app);
  app.use((req, res) => void res.json({ length: (req.body as { text?: string })?.text?.length ?? 0 }));
  app.use((err: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => void res.sendStatus(err.status ?? 500));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const send = (path: string, size: number) =>
    fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(size) }),
    });
  assert.equal((await send('/api/documents/process', 3_000_000)).status, 200);
  assert.equal((await send('/api/auth/password-reset', 3_000_000)).status, 413);
  assert.equal((await send('/api/dauob/proactive-scan', 3_000_000)).status, 413);
  assert.equal((await send('/webhooks/whatsapp', 1000)).status, 200);
  server.close();
});
