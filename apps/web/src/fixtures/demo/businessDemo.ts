// Demo records for guest mode, modelled on the Figma screens (مؤسسة النخبة، شركة رواد، استوديو مدار…).
// They are only used when this device has no guest data yet (the storage key is missing); clearing
// guest data writes empty lists, so the demo does not come back. Dates are relative to "now" so the
// dashboard always shows something current: overdue invoices, a contract ending soon, today's tasks.
// ownerId 'default' marks them as built-in demo data (see useBusinessRecords).
import type { Contract, DocumentParty, Invoice } from '../../types/business';
import type { Task, TaskLink } from '../../types/task';
import type { DauobActivity } from '../../hooks/useDauobActivity';

const ME: DocumentParty = { name: 'استوديو عبدالعزيز للتصميم', role: 'vendor', email: 'hello@example.com', taxId: '310123456700003', address: 'جازان، حي الشاطئ' };

function day(now: Date, offset: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function client(name: string, email?: string, taxId?: string): DocumentParty {
  return { name, role: 'client', ...(email ? { email } : {}), ...(taxId ? { taxId } : {}) };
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
  /** Line items before VAT; the VAT is whatever is left of `total`. */
  items?: { description: string; quantity: number; unitPrice: number }[];
  contractId?: string;
}

function invoice(now: Date, spec: DemoInvoiceSpec): Invoice {
  const paid = spec.paidOn !== undefined;
  const lines = spec.items ?? [{ description: 'خدمات تصميم', quantity: 1, unitPrice: Math.round(spec.total / 1.15) }];
  const subtotal = Math.round(lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0) * 100) / 100;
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
    items: lines.map((l, i) => ({ id: `${spec.id}-${i + 1}`, ...l, amount: Math.round(l.quantity * l.unitPrice * 100) / 100, taxRate: 15 })),
    subtotal,
    discount: 0,
    taxRate: 15,
    taxAmount: Math.round((spec.total - subtotal) * 100) / 100,
    total: spec.total,
    amountPaid: paid ? spec.total : 0,
    remainingBalance: paid ? 0 : spec.total,
    currency: 'SAR',
    paymentHistory: paid ? [{ id: `${spec.id}-pay`, amount: spec.total, date: day(now, spec.paidOn as number), method: 'bank_transfer' }] : [],
    attachments: [],
    ...(spec.contractId ? { relatedContractId: spec.contractId } : {}),
    notes: 'طريقة الدفع: تحويل بنكي.',
    createdAt: `${issueDate}T09:00:00Z`,
    updatedAt: `${day(now, paid ? (spec.paidOn as number) : spec.issued)}T09:00:00Z`,
  };
}

export function buildDemoInvoices(now: Date): Invoice[] {
  const thisMonthStart = -(now.getDate() - 1);
  const specs: DemoInvoiceSpec[] = [
    // Open this month: two overdue, one due soon
    // The Figma «تفاصيل الفاتورة» example: three lines, 3,652.17 + 15% VAT = 4,200.
    {
      id: 'demo-inv-1042', number: '#1042', client: client('مؤسسة النخبة', 'accounts@example.com', '300987654300003'), total: 4200, issued: -25, due: -12,
      contractId: 'demo-cnt-nokhba',
      items: [
        { description: 'تصميم منشورات التواصل الاجتماعي', quantity: 12, unitPrice: 180 },
        { description: 'إدارة حساب انستقرام', quantity: 1, unitPrice: 1200 },
        { description: 'تعديلات إضافية على الحملة', quantity: 1, unitPrice: 292.17 },
      ],
    },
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
  // The Figma «تفاصيل العقد» example: six-month branding contract with an auto-renewal clause.
  const madar: Contract = {
    ...base('demo-cnt-madar', 'عقد تصميم هوية بصرية', 'استوديو مدار', 18000, -176, 7),
    contractType: 'service',
    nonRenewalNoticeDays: 4,
    scopeOfWork: 'تصميم الهوية البصرية الكاملة لاستوديو مدار: الشعار، الألوان، الخطوط، ودليل الاستخدام.',
    financialTerms: { totalValue: 18000, currency: 'SAR', paymentSchedule: 'على دفعتين', vatRate: 15 },
    obligations: [
      { id: 'demo-ob-1', description: 'الدفعة الأولى', responsibleParty: 'استوديو مدار', dueDate: day(now, -176), completed: true },
      { id: 'demo-ob-2', description: 'الدفعة الثانية', responsibleParty: 'استوديو مدار', dueDate: day(now, -84), completed: true },
      { id: 'demo-ob-3', description: 'آخر موعد للإشعار بعدم التجديد', responsibleParty: 'استوديو عبدالعزيز للتصميم', dueDate: day(now, 3) },
    ],
    clauses: [
      { id: 'demo-cl-5', title: 'البند الخامس: المقابل المالي', content: 'يلتزم الطرف الأول بدفع مبلغ إجمالي قدره 18,000 ريال سعودي، يُسدد على دفعتين متساويتين: الأولى عند توقيع العقد، والثانية بعد ثلاثة أشهر من تاريخه.', clauseType: 'payment' },
      { id: 'demo-cl-6', title: 'البند السادس: الملكية الفكرية', content: 'تنتقل جميع حقوق الملكية الفكرية للتصاميم النهائية إلى الطرف الأول بعد سداد كامل المستحقات، ويحق للطرف الثاني عرض الأعمال في ملفه التعريفي.', clauseType: 'general' },
      { id: 'demo-cl-7', title: 'البند السابع: المدة والتجديد', content: 'مدة هذا العقد ستة أشهر تبدأ من تاريخ توقيعه، ويتجدد تلقائيًا لمدة مماثلة ما لم يُخطر أحد الطرفين الآخر كتابيًا برغبته في عدم التجديد قبل أربعة عشر يومًا على الأقل من تاريخ انتهائه.', clauseType: 'termination' },
      { id: 'demo-cl-8', title: 'البند الثامن: الإنهاء', content: 'يحق لأي من الطرفين إنهاء العقد في حال إخلال الطرف الآخر بالتزاماته، بعد إشعاره كتابيًا ومنحه مهلة خمسة عشر يومًا لتصحيح الإخلال.', clauseType: 'termination' },
    ],
    relatedInvoiceIds: ['demo-inv-1036'],
  };
  return [
    madar,
    {
      ...base('demo-cnt-nokhba', 'عقد إدارة حسابات التواصل', 'مؤسسة النخبة', 24000, -340, 25),
      secondParty: client('مؤسسة النخبة', 'accounts@example.com', '300987654300003'),
      // A payment due soon with no invoice yet, so the new-invoice screen can offer «عبّئ من العقد».
      obligations: [{ id: 'pay_15_demo-nokhba-final', description: 'الدفعة الأخيرة · إدارة حسابات التواصل', responsibleParty: 'مؤسسة النخبة', dueDate: day(now, 5), completed: false }],
    },
    base('demo-cnt-rowad', 'عقد تصميم موقع', 'شركة رواد', 32000, -40, 140),
  ];
}

export function buildDemoTasks(now: Date): Task[] {
  const today = day(now, 0);
  const at = now.getTime();
  const madar: TaskLink = { type: 'contract', id: 'demo-cnt-madar', label: 'استوديو مدار' };
  const rowad: TaskLink = { type: 'contract', id: 'demo-cnt-rowad', label: 'شركة رواد' };
  const nokhba: TaskLink = { type: 'invoice', id: 'demo-inv-1042', label: 'مؤسسة النخبة' };
  const ward: TaskLink = { type: 'invoice', id: 'demo-inv-1039', label: 'متجر ورد' };
  const task = (
    id: string,
    title: string,
    priority: Task['priority'],
    dueDate: string | null,
    dueTime: string | null,
    category: Task['category'],
    link: TaskLink | null = null,
    completed = false,
  ): Task => ({ id, ownerId: 'guest', title, completed, priority, dueDate, dueTime, category, link, createdAtMs: at, updatedAtMs: at });
  return [
    task('demo-task-0', 'إرسال عرض السعر لشركة رواد', 'high', day(now, -1), null, 'work', rowad),
    task('demo-task-1', 'مراجعة الفاتورة #1042 قبل التذكير', 'high', day(now, -2), null, 'finance', nokhba),
    task('demo-task-2', 'اجتماع مراجعة الهوية', 'medium', today, '11:00', 'work', madar),
    task('demo-task-3', 'تجهيز تقرير دخل الشهر', 'medium', today, '14:00', 'finance'),
    task('demo-task-4', 'الرد على بريد متجر ورد', 'medium', today, '16:30', 'work', ward),
    task('demo-task-5', 'تحديث بيانات العميل الجديد', 'low', today, null, 'personal', null, true),
    task('demo-task-6', 'تسليم ملفات الهوية لاستوديو مدار', 'medium', day(now, 3), null, 'work', madar),
    task('demo-task-7', 'تجديد عقد استوديو مدار', 'high', day(now, 7), null, 'work', madar),
    task('demo-task-8', 'إصدار فاتورة الشهر الجاي لشركة رواد', 'low', day(now, 9), null, 'finance', rowad),
  ];
}

/** Dauob's activity log for the guest demo (Figma 06), about the demo records above. */
export function buildDemoDauobActivity(now: Date): DauobActivity[] {
  const at = (offset: number, hours: number, minutes: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hours, minutes).toISOString();
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthKey = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;
  return [
    { id: 'demo-act-1', at: at(0, 9, 15), kind: 'contractRead', subject: 'شركة رواد' },
    { id: 'demo-act-2', at: at(-1, 16, 30), kind: 'renewalAlert', subject: 'استوديو مدار' },
    { id: 'demo-act-3', at: at(-1, 11, 0), kind: 'reportPrepared', subject: lastMonthKey },
  ];
}
