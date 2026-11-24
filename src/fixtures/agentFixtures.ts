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
      command: 'نظّم مهام اليوم والأسبوع وانقل المتأخرة للغد',
      steps: [
        {
          id: 'step-1',
          label: 'مراجعة المهام النشطة وتواريخ الاستحقاق',
          status: 'done',
        },
        {
          id: 'step-2',
          label: 'ترتيب المهام حسب الأولوية وموعد التسليم',
          status: 'running',
        },
        {
          id: 'step-3',
          label: 'تحضير التغييرات المقترحة للمهام المتأخرة',
          status: 'needs_approval',
        },
        {
          id: 'step-4',
          label: 'تحديث الملخص الأسبوعي',
          status: 'pending',
        },
        {
          id: 'step-5',
          label: 'مزامنة القواعد المجدولة (تجربة حالة التعذّر)',
          status: 'failed',
        },
      ],
      changes: [
        {
          id: 'chg-1',
          operation: 'add',
          title: 'تجهيز قائمة مراجعة اجتماع الأحد',
          before: 'غير مضافة',
          after: 'اليوم · عمل · أولوية متوسطة',
          selected: true,
        },
        {
          id: 'chg-2',
          operation: 'update',
          title: 'تسليم التقرير الربعي لفهد',
          before: 'متأخرة (أمس) · أولوية متوسطة',
          after: 'غداً 10:00 ص · أولوية عالية',
          selected: true,
        },
        {
          id: 'chg-3',
          operation: 'update',
          title: 'سداد فاتورة الكهرباء',
          before: 'أولوية منخفضة · مالية',
          after: 'أولوية عالية · غداً',
          selected: true,
        },
        {
          id: 'chg-4',
          operation: 'complete',
          title: 'تأكيد حجز عيادة الأسنان',
          before: 'نشطة · صحة',
          after: 'منجزة',
          selected: true,
        },
        {
          id: 'chg-5',
          operation: 'delete',
          title: 'ملاحظة مكررة: مراجعة مسودة العرض',
          before: 'اليوم · شخصي',
          after: 'حذف نهائي',
          selected: true,
        },
      ],
      appliedCount: 5,
      errorMessage: 'تعذّر الوصول إلى خدمة تحليل المهام حالياً. يمكنك المحاولة مرة أخرى.',
    };
  }

  return {
    command: "Reorder today's tasks by priority and move overdue items to tomorrow",
    steps: [
      {
        id: 'step-1',
        label: 'Inspect active tasks and due dates',
        status: 'done',
      },
      {
        id: 'step-2',
        label: 'Group tasks by urgency and category',
        status: 'running',
      },
      {
        id: 'step-3',
        label: 'Prepare rescheduled overdue tasks for approval',
        status: 'needs_approval',
      },
      {
        id: 'step-4',
        label: 'Draft weekly summary adjustments',
        status: 'pending',
      },
      {
        id: 'step-5',
        label: 'Check external calendar conflicts (sample error state)',
        status: 'failed',
      },
    ],
    changes: [
      {
        id: 'chg-1',
        operation: 'add',
        title: 'Prepare Sunday standup checklist',
        before: 'Not scheduled',
        after: 'Today · Work · Medium priority',
        selected: true,
      },
      {
        id: 'chg-2',
        operation: 'update',
        title: 'Send quarterly report to Fahad',
        before: 'Overdue (Yesterday) · Medium',
        after: 'Tomorrow 10:00 · High priority',
        selected: true,
      },
      {
        id: 'chg-3',
        operation: 'update',
        title: 'Pay electricity bill',
        before: 'Low priority · Finance',
        after: 'High priority · Tomorrow',
        selected: true,
      },
      {
        id: 'chg-4',
        operation: 'complete',
        title: 'Confirm dental clinic appointment',
        before: 'Active · Health',
        after: 'Completed',
        selected: true,
      },
      {
        id: 'chg-5',
        operation: 'delete',
        title: 'Duplicate note: review slide deck draft',
        before: 'Today · Personal',
        after: 'Permanent removal',
        selected: true,
      },
    ],
    appliedCount: 5,
    errorMessage: 'Could not prepare the task plan right now. Please try again.',
  };
}
