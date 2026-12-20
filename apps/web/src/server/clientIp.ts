// The caller's own address, from the header the host in front writes. On Railway that is X-Real-IP,
// which its edge overwrites; CF-Connecting-IP passes through there as the caller sent it. Elsewhere the
// server sits behind Cloudflare, and CF-Connecting-IP is only as trustworthy as the firewall: if the
// origin answers anyone but Cloudflare, a caller can write the header himself.
import { isIP } from 'node:net';
import type { Request } from 'express';

export function clientIp(req: Request): string {
  // Railway sets this variable in every service it runs.
  const header = req.headers[process.env.RAILWAY_ENVIRONMENT_NAME ? 'x-real-ip' : 'cf-connecting-ip'];
  const claimed = typeof header === 'string' ? header.trim() : '';
  return isIP(claimed) ? claimed : (req.ip ?? 'unknown');
}
