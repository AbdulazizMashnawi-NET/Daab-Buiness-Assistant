// The caller's own address behind Cloudflare. CF-Connecting-IP is only as trustworthy as the
// firewall: if the origin answers anyone but Cloudflare, a caller can write the header himself.
import { isIP } from 'node:net';
import type { Request } from 'express';

export function clientIp(req: Request): string {
  const header = req.headers['cf-connecting-ip'];
  const claimed = typeof header === 'string' ? header.trim() : '';
  return isIP(claimed) ? claimed : (req.ip ?? 'unknown');
}
