import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../fixtures/demo/businessDemo';
import { proactiveScan } from './proactiveScan';

test('the scan raises overdue invoices, ending contracts and a closing notice period', () => {
  const now = new Date();
  const alerts = proactiveScan({ tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) }, now, 'ar');
  const kinds = new Set(alerts.map((a) => a.kind));
  for (const kind of ['invoiceOverdue', 'contractEnding', 'noticeDeadline']) assert.ok(kinds.has(kind as never), kind);
  const notice = alerts.find((a) => a.kind === 'noticeDeadline');
  assert.equal(notice?.kind === 'noticeDeadline' && notice.days, 3);
  assert.ok(alerts.every((a) => a.suggestion));
});
