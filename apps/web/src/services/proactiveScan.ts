// What Dauob raises on his own: overdue invoices, contracts about to end or close their notice period,
// and tasks piling up. The same rules as the Notifications page, with a ready request to Dauob each.
import { buildNotifications, type AppNotification } from '../screens/notifications/notificationsModel';
import type { Contract, Invoice } from '../types/business';
import type { Task } from '../types/task';

const RAISED = new Set<AppNotification['kind']>(['invoiceOverdue', 'contractEnding', 'noticeDeadline', 'taskOverdue', 'taskBacklog']);

export type ScanAlert = AppNotification & { suggestion: string };

function suggestionFor(n: AppNotification, lang: 'ar' | 'en'): string {
  const ar = lang === 'ar';
  switch (n.kind) {
    case 'invoiceOverdue':
      return ar ? `ذكّر ${n.client} بالفاتورة ${n.invoiceNumber}` : `Remind ${n.client} about invoice ${n.invoiceNumber}`;
    case 'contractEnding':
      return ar ? `جدد عقد ${n.party || n.title}` : `Renew the contract with ${n.party || n.title}`;
    case 'noticeDeadline':
      return ar ? `وش المرتبط بعقد ${n.party || n.title} قبل ما تنتهي مهلة الإشعار؟` : `What is linked to the ${n.party || n.title} contract before the notice period closes?`;
    default:
      return ar ? 'وش المهام المتأخرة؟' : 'Which tasks are overdue?';
  }
}

export function proactiveScan(records: { tasks: Task[]; contracts: Contract[]; invoices: Invoice[] }, now: Date, lang: 'ar' | 'en'): ScanAlert[] {
  return buildNotifications(records.tasks, records.contracts, records.invoices, [], now)
    .filter((n) => RAISED.has(n.kind))
    .map((n) => ({ ...n, suggestion: suggestionFor(n, lang) }));
}
