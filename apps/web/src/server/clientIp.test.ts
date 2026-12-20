import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request } from 'express';
import { clientIp } from './clientIp';

const req = (headers: Record<string, string>) => ({ headers, ip: '10.0.0.1' }) as unknown as Request;
const both = { 'x-real-ip': '198.51.100.7', 'cf-connecting-ip': '203.0.113.9' };

function on(railway: string | undefined, run: () => void) {
  const before = process.env.RAILWAY_ENVIRONMENT_NAME;
  if (railway) process.env.RAILWAY_ENVIRONMENT_NAME = railway;
  else delete process.env.RAILWAY_ENVIRONMENT_NAME;
  try {
    run();
  } finally {
    if (before === undefined) delete process.env.RAILWAY_ENVIRONMENT_NAME;
    else process.env.RAILWAY_ENVIRONMENT_NAME = before;
  }
}

test('on Railway a caller cannot pick an address with CF-Connecting-IP', () => {
  on('production', () => {
    assert.equal(clientIp(req(both)), '198.51.100.7');
    assert.equal(clientIp(req({ 'cf-connecting-ip': '203.0.113.9' })), '10.0.0.1');
  });
});

test('behind Cloudflare the address is CF-Connecting-IP, and junk is ignored', () => {
  on(undefined, () => {
    assert.equal(clientIp(req(both)), '203.0.113.9');
    assert.equal(clientIp(req({ 'cf-connecting-ip': 'nonsense' })), '10.0.0.1');
  });
});
