// Demo records for guest mode, modelled on the Figma screens (مؤسسة النخبة، شركة رواد، استوديو مدار…).
// They are only used when this device has no guest data yet (the storage key is missing); clearing
// guest data writes empty lists, so the demo does not come back. Dates are relative to "now" so the
// dashboard always shows something current: overdue invoices, a contract ending soon, today's tasks.
// ownerId 'default' marks them as built-in demo data (see useBusinessRecords).
import type { Contract, DocumentParty, Invoice } from '../../types/business';
import type { Task } from '../../types/task';

const ME: DocumentParty = { name: 'استوديو عبدالعزيز للتصميم', role: 'vendor', email: 'hello@example.com' };

function day(now: Date, offset: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function client(name: string, email?: string): DocumentParty {
  return { name, role: 'client', ...(email ? { email } : {}) };
}

interface DemoInvoiceSpec {
  id: string;
  number: string;
  client: DocumentParty;
  total: number;
  issued: number; // days from today
  due: number;
  paidOn?: number;
  status?: Invoice['status'];
}

function invoice(now: Date, spec: DemoInvoiceSpec): Invoice {
  const paid = spec.paidOn !== undefined;
  const subtotal = Math.round(spec.total / 1.15);
  const issueDate = day(now, spec.issued);
  return {
    id: spec.id,
    ownerId: 'default',
    invoiceNumber: spec.number,
    status: spec.status ?? (paid ? 'paid' : 'pending'),
    client: spec.client,
    vendor: ME,
    issueDate,
    dueDate: day(now, spec.due),
    items: [{ id: `${spec.id}-1`, description: 'خدمات تصميم', quantity: 1, unitPrice: subtotal, amount: subtotal }],
    subtotal,
    discount: 0,
    taxRate: 15,
    taxAmount: spec.total - subtotal,
    total: spec.total,
    amountPaid: paid ? spec.total : 0,
    remainingBalance: paid ? 0 : spec.total,
    currency: 'SAR',
    paymentHistory: paid ? [{ id: `${spec.id}-pay`, amount: spec.total, date: day(now, spec.paidOn as number), method: 'bank_transfer' }] : [],
    attachments: [],
    createdAt: `${issueDate}T09:00:00Z`,
    updatedAt: `${day(now, paid ? (spec.paidOn as number) : spec.issued)}T09:00:00Z`,
  };
}

export function buildDemoInvoices(now: Date): Invoice[] {
  const thisMonthStart = -(now.getDate() - 1);
  const specs: DemoInvoiceSpec[] = [
    // Open this month: two overdue, one due soon
    { id: 'demo-inv-1042', number: '#1042', client: client('مؤسسة النخبة', 'accounts@example.com'), total: 4200, issued: -25, due: -12 },
    { id: 'demo-inv-1045', number: '#1045', client: client('مكتب الأفق'), total: 4600, issued: -23, due: -9, status: 'overdue' },
    { id: 'demo-inv-1047', number: '#1047', client: client('شركة رواد'), total: 3600, issued: -11, due: 3 },
    // Paid this month
    { id: 'demo-inv-1039', number: '#1039', client: client('متجر ورد'), total: 4600, issued: Math.max(thisMonthStart, -16), due: -2, paidOn: -1 },
    { id: 'demo-inv-1036', number: '#1036', client: client('استوديو مدار'), total: 9000, issued: Math.max(thisMonthStart, -20), due: -9, paidOn: -6 },
    { id: 'demo-inv-1033', number: '#1033', client: client('عيادات بسمة'), total: 6000, issued: Math.max(thisMonthStart, -24), due: -11, paidOn: -10 },
  ];
  // Older paid invoices so the six-month income chart has history.
  const history = [12000, 9500, 14000, 11500, 15500];
  history.forEach((amount, i) => {
    const monthsAgo = 5 - i;
    const issued = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 5);
    const offset = Math.round((issued.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
    specs.push({ id: `demo-inv-h${i}`, number: `#10${10 + i}`, client: client('استوديو مدار'), total: amount, issued: offset, due: offset + 14, paidOn: offset + 10 });
  });
  return specs.map((spec) => invoice(now, spec));
}

export function buildDemoContracts(now: Date): Contract[] {
  const base = (id: string, title: string, party: string, value: number, start: number, end: number): Contract => ({
    id,
    ownerId: 'default',
    title,
    contractType: 'service',
    status: 'active',
    firstParty: ME,
    secondParty: client(party),
    financialTerms: { totalValue: value, currency: 'SAR', paymentSchedule: 'دفعتين', vatRate: 15 },
    startDate: day(now, start),
    endDate: day(now, end),
    obligations: [],
    clauses: [],
    attachments: [],
    relatedInvoiceIds: [],
    createdAt: `${day(now, start)}T09:00:00Z`,
    updatedAt: `${day(now, start)}T09:00:00Z`,
  });
  return [
    base('demo-cnt-madar', 'عقد تصميم هوية بصرية', 'استوديو مدار', 18000, -176, 7),
    base('demo-cnt-nokhba', 'عقد إدارة حسابات التواصل', 'مؤسسة النخبة', 24000, -340, 25),
    base('demo-cnt-rowad', 'عقد تصميم موقع', 'شركة رواد', 32000, -40, 140),
  ];
}

export function buildDemoTasks(now: Date): Task[] {
  const today = day(now, 0);
  const at = now.getTime();
  const task = (id: string, title: string, priority: Task['priority'], dueDate: string | null, dueTime: string | null, category: Task['category'], completed = false): Task => ({
    id, ownerId: 'guest', title, completed, priority, dueDate, dueTime, category, createdAtMs: at, updatedAtMs: at,
  });
  return [
    task('demo-task-1', 'مراجعة مسودة عقد شركة رواد', 'high', today, '10:00', 'work'),
    task('demo-task-2', 'متابعة دفعة مؤسسة النخبة', 'high', today, '12:30', 'finance'),
    task('demo-task-3', 'تسليم ملفات الهوية لاستوديو مدار', 'medium', today, '15:00', 'work'),
    task('demo-task-4', 'تجهيز عرض سعر لعيادات بسمة', 'medium', today, null, 'work'),
    task('demo-task-5', 'تحديث ملف الأعمال', 'low', today, null, 'personal'),
    task('demo-task-6', 'دفع اشتراك أدوات التصميم', 'medium', day(now, 2), null, 'finance'),
    task('demo-task-7', 'إرسال فاتورة متجر ورد', 'low', day(now, -1), null, 'finance', true),
  ];
}
