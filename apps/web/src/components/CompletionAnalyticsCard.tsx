import { useMemo } from 'react';
import { Award, BarChart3, CheckCircle2, TrendingUp } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { Task } from '../types/task';

interface CompletionAnalyticsCardProps {
  tasks: Task[];
  animatedPercent: number;
}

export function CompletionAnalyticsCard({
  tasks,
  animatedPercent,
}: CompletionAnalyticsCardProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === 'ar';

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const active = total - completed;
    const overallRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // By Priority completion
    const priorities = ['high', 'medium', 'low'] as const;
    const priorityStats = priorities.map((p) => {
      const pTasks = tasks.filter((t) => t.priority === p);
      const pTotal = pTasks.length;
      const pDone = pTasks.filter((t) => t.completed).length;
      const rate = pTotal > 0 ? Math.round((pDone / pTotal) * 100) : 0;
      return { priority: p, total: pTotal, done: pDone, rate };
    });

    // By Category completion
    const categories = ['work', 'personal', 'finance', 'health'] as const;
    const categoryStats = categories.map((c) => {
      const cTasks = tasks.filter((t) => t.category === c);
      const cTotal = cTasks.length;
      const cDone = cTasks.filter((t) => t.completed).length;
      const rate = cTotal > 0 ? Math.round((cDone / cTotal) * 100) : 0;
      return { category: c, total: cTotal, done: cDone, rate };
    });

    return { total, completed, active, overallRate, priorityStats, categoryStats };
  }, [tasks]);

  if (stats.total === 0) return null;

  // Ring geometry
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (animatedPercent / 100) * circumference;

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <span className="inline-flex items-center gap-2 text-[0.8125rem] font-semibold text-[var(--text-primary)]">
          <BarChart3 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{isAr ? 'مؤشر الإنجاز' : 'Completion Overview'}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-[var(--text-muted)]">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          <span>{isAr ? `${stats.completed}/${stats.total} منجز` : `${stats.completed}/${stats.total} done`}</span>
        </span>
      </div>

      {/* Circular Progress & Key Metrics */}
      <div className="flex items-center gap-4">
        <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="text-[var(--bg-surface-alt)]"
              strokeWidth="8"
              stroke="currentColor"
              fill="transparent"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="text-[var(--accent)] transition-[stroke-dashoffset] duration-[var(--dur-base)] ease-[var(--ease-out)]"
              strokeWidth="8"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              stroke="currentColor"
              fill="transparent"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {animatedPercent}%
            </span>
            <span className="text-[0.625rem] font-medium text-[var(--text-muted)] uppercase tracking-wider">
              {isAr ? 'معدل' : 'Rate'}
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-2 text-xs">
          <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--bg-surface-alt)]">
            <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>{isAr ? 'مكتملة' : 'Completed'}</span>
            </span>
            <span className="font-mono font-bold text-[var(--text-primary)]">{stats.completed}</span>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-[var(--bg-surface-alt)]">
            <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
              <span>{isAr ? 'متبقية' : 'Pending'}</span>
            </span>
            <span className="font-mono font-bold text-[var(--text-primary)]">{stats.active}</span>
          </div>
        </div>
      </div>

      {/* Progress Breakdown by Category */}
      <div className="space-y-2.5 pt-1">
        <span className="text-[0.75rem] font-semibold text-[var(--text-muted)] block">
          {isAr ? 'الإنجاز حسب الفئة' : 'Progress by Category'}
        </span>
        <div className="space-y-2">
          {stats.categoryStats.map((item) => (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between text-[0.75rem]">
                <span className="flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: `var(--category-${item.category})` }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span>{t.categories[item.category]}</span>
                </span>
                <span className="font-mono tabular-nums text-[var(--text-muted)] text-[0.6875rem]">
                  {item.done}/{item.total} ({item.rate}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface-alt)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-[var(--dur-base)] ease-[var(--ease-out)]"
                  style={{
                    width: `${item.rate}%`,
                    backgroundColor: `var(--category-${item.category})`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* High Priority completion indicator */}
      {stats.priorityStats.find((p) => p.priority === 'high' && p.total > 0) && (
        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-between text-xs">
          <span className="text-red-700 dark:text-red-300 font-medium flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-red-500" />
            <span>{isAr ? 'المهام ذات الأولوية العالية' : 'High Priority Tasks'}</span>
          </span>
          <span className="font-mono font-semibold text-red-700 dark:text-red-300">
            {stats.priorityStats.find((p) => p.priority === 'high')?.done}/
            {stats.priorityStats.find((p) => p.priority === 'high')?.total}
          </span>
        </div>
      )}
    </div>
  );
}
