import type {
  AgentPlanStep,
  AgentProposedChange,
  AgentState,
} from '../components/AgentPanel';
import type { AppLanguage } from '../i18n/translations';

export interface AgentSampleFixtures {
  command: string;
  steps: AgentPlanStep[];
  changes: AgentProposedChange[];
  appliedCount: number;
  errorMessage: string;
}

const VALID_AGENT_STATES: ReadonlySet<AgentState> = new Set([
  'idle',
  'working',
  'review',
  'done',
  'error',
]);

/**
 * Dev-only URL preview helper: `?agentState=idle|working|review|done|error`.
 * Returns null in production builds so preview hooks stay excluded from prod UI.
 */
export function getInitialDevAgentState(): AgentState | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') {
    return null;
  }
  const param = new URLSearchParams(window.location.search).get('agentState');
  if (param && VALID_AGENT_STATES.has(param as AgentState)) {
    return param as AgentState;
  }
  return null;
}

export function getAgentSampleFixtures(lang: AppLanguage): AgentSampleFixtures {
  if (lang === 'ar') {
    return {
      command: 'تنظيم عمليات اليوم ومراجعة العقود والفواتير وجدولة الالتزامات المستحقة',
      steps: [
        {
          id: 'step-1',
          label: 'مراجعة العمليات النشطة والعقود ومواعيد الاستحقاق',
          status: 'done',
        },
        {
          id: 'step-2',
          label: 'ترتيب الالتزامات التشغيلية والفواتير حسب الأولوية وموعد التسليم',
          status: 'running',
        },
        {
          id: 'step-3',
          label: 'تحضير التغييرات المقترحة للالتزامات والفواتير المعلقة',
          status: 'needs_approval',
        },
        {
          id: 'step-4',
          label: 'تحديث ملخص سير العمليات الأسبوعي',
          status: 'pending',
        },
        {
          id: 'step-5',
          label: 'مزامنة العمليات المجدولة (تجربة حالة التعذّر)',
          status: 'failed',
        },
      ],
      changes: [
        {
          id: 'chg-1',
          operation: 'add',
          title: 'تجهيز مسودة عقد التوريد السنوي للمراجعة',
          before: 'غير مضافة',
          after: 'اليوم · عمل · أولوية متوسطة',
          selected: true,
        },
        {
          id: 'chg-2',
          operation: 'update',
          title: 'تسليم التقرير المالي الربعي ومراجعة فواتير الموردين',
          before: 'متأخرة (أمس) · أولوية متوسطة',
          after: 'غداً 10:00 ص · أولوية عالية',
          selected: true,
        },
        {
          id: 'chg-3',
          operation: 'update',
          title: 'سداد فاتورة الخدمات السحابية ومراجعة بنود العقد',
          before: 'أولوية منخفضة · مالية',
          after: 'أولوية عالية · غداً',
          selected: true,
        },
        {
          id: 'chg-4',
          operation: 'complete',
          title: 'تجديد ترخيص العمل وتوثيق الالتزام الضريبي',
          before: 'نشطة · عمل',
          after: 'منجزة',
          selected: true,
        },
        {
          id: 'chg-5',
          operation: 'delete',
          title: 'بند مكرر: مسودة اتفاقية سرية المعلومات (NDA)',
          before: 'اليوم · عمل',
          after: 'حذف نهائي',
          selected: true,
        },
      ],
      appliedCount: 5,
      errorMessage: 'تعذّر الوصول إلى خدمة تحليل العمليات والمهام حالياً. يمكنك المحاولة مرة أخرى.',
    };
  }

  return {
    command: "Organize today's operations, review contracts and invoices, and schedule pending obligations",
    steps: [
      {
        id: 'step-1',
        label: 'Inspect active operations, contracts, and due dates',
        status: 'done',
      },
      {
        id: 'step-2',
        label: 'Group obligations and invoices by urgency and workflow',
        status: 'running',
      },
      {
        id: 'step-3',
        label: 'Prepare rescheduled pending obligations for approval',
        status: 'needs_approval',
      },
      {
        id: 'step-4',
        label: 'Draft weekly operations summary adjustments',
        status: 'pending',
      },
      {
        id: 'step-5',
        label: 'Check calendar and workflow conflicts (sample error state)',
        status: 'failed',
      },
    ],
    changes: [
      {
        id: 'chg-1',
        operation: 'add',
        title: 'Prepare annual vendor supply contract draft for review',
        before: 'Not scheduled',
        after: 'Today · Work · Medium priority',
        selected: true,
      },
      {
        id: 'chg-2',
        operation: 'update',
        title: 'Send quarterly financial report and supplier invoice review',
        before: 'Overdue (Yesterday) · Medium',
        after: 'Tomorrow 10:00 · High priority',
        selected: true,
      },
      {
        id: 'chg-3',
        operation: 'update',
        title: 'Pay enterprise cloud invoice and audit SLA terms',
        before: 'Low priority · Finance',
        after: 'High priority · Tomorrow',
        selected: true,
      },
      {
        id: 'chg-4',
        operation: 'complete',
        title: 'Renew commercial license and register compliance audit',
        before: 'Active · Work',
        after: 'Completed',
        selected: true,
      },
      {
        id: 'chg-5',
        operation: 'delete',
        title: 'Duplicate entry: NDA draft review with legal partner',
        before: 'Today · Work',
        after: 'Permanent removal',
        selected: true,
      },
    ],
    appliedCount: 5,
    errorMessage: 'Could not prepare the operations plan right now. Please try again.',
  };
}
