// Tasks screen pieces — Figma «02 — المهام». TaskWorkspace keeps owning task state (composer, undo,
// completion animation); these components only lay it out the way the design does.
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { CategoryFilter, Task, TaskCategory, TaskLink } from '../../types/task';
import { Button, Chip, IconDauob } from '../../ui';
import { formatDayMonth } from '../../utils/format';
import { buildWeek, busiestDay, mostLinked, weekBounds, weekProgress, type LinkFilter, type TaskGroup, type TaskRange } from './tasksModel';

const CATEGORIES: TaskCategory[] = ['work', 'finance', 'personal', 'health'];

export function TasksHeader({ tasks, todayIso, onNewTask }: { tasks: Task[]; todayIso: string; onNewTask: () => void }) {
  const { t } = useLanguage();
  const { start, end } = weekBounds(todayIso);
  const week = tasks.filter((task) => task.dueDate !== null && task.dueDate >= start && task.dueDate <= end).length;
  const overdue = tasks.filter((task) => !task.completed && task.dueDate !== null && task.dueDate < todayIso).length;
  return (
    <header className="flex items-start justify-between gap-[var(--space-4)] min-[600px]:items-end">
      <div className="flex min-w-0 flex-col gap-[6px]">
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]">{t.ui.nav.tasks}</h1>
        <p className="font-body text-[15px] text-ink-muted">{t.tasks.summary(week, overdue)}</p>
      </div>
      <span className="hidden shrink-0 min-[600px]:block">
        <Button onClick={onNewTask}>{t.tasks.newTask}</Button>
      </span>
      <button type="button" onClick={onNewTask} aria-label={t.tasks.newTask} className="daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-pill bg-brand text-on-brand min-[600px]:hidden">
        <Plus size={22} aria-hidden="true" />
      </button>
    </header>
  );
}

export function TasksControls({
  range,
  onRange,
  category,
  onCategory,
  linkFilter,
  onLinkFilter,
}: {
  range: TaskRange;
  onRange: (range: TaskRange) => void;
  category: CategoryFilter;
  onCategory: (category: CategoryFilter) => void;
  linkFilter: LinkFilter;
  onLinkFilter: (filter: LinkFilter) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
      <div role="group" aria-label={t.tasks.filtersAria} className="flex flex-wrap gap-[var(--space-2)] max-[599px]:w-full max-[599px]:flex-nowrap max-[599px]:overflow-x-auto max-[599px]:py-1 max-[599px]:[scrollbar-width:none] max-[599px]:[&>*]:shrink-0">
        {/* One filter at a time, like the design: all / linked to contracts / linked to invoices / a category. */}
        <Chip selected={category === 'all' && linkFilter === 'all'} onClick={() => { onCategory('all'); onLinkFilter('all'); }}>
          {t.tasks.filterAll}
        </Chip>
        <Chip selected={linkFilter === 'contract'} onClick={() => { onCategory('all'); onLinkFilter('contract'); }}>
          {t.tasks.filterLinkedContracts}
        </Chip>
        <Chip selected={linkFilter === 'invoice'} onClick={() => { onCategory('all'); onLinkFilter('invoice'); }}>
          {t.tasks.filterLinkedInvoices}
        </Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c} selected={category === c && linkFilter === 'all'} onClick={() => { onLinkFilter('all'); onCategory(c); }}>
            {t.categories[c]}
          </Chip>
        ))}
      </div>
      {/* Segmented switch (Figma "View switch"): day / week / month */}
      <div role="group" aria-label={t.tasks.rangeAria} className="flex gap-[var(--space-1)] rounded-pill bg-surface-raised p-[var(--space-1)] max-[599px]:w-full">
        {(['day', 'week', 'month'] as TaskRange[]).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => onRange(r)}
            className={`daab-focus-ring inline-flex h-[var(--size-chip)] items-center justify-center rounded-pill px-[var(--space-4)] font-body text-[14px] font-medium max-[599px]:flex-1 ${
              range === r ? 'bg-ink text-surface-raised' : 'text-ink hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]'
            }`}
          >
            {t.tasks.ranges[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The white list card with group headings; rows are rendered by the caller (TaskRow). */
export function TaskGroupsCard({ groups, renderTask, emptyAction }: { groups: TaskGroup[]; renderTask: (task: Task) => ReactNode; emptyAction: ReactNode }) {
  const { t, lang } = useLanguage();
  const heading = (group: TaskGroup) =>
    group.id === 'day'
      ? group.tasks[0]?.dueDate
        ? formatDayMonth(group.tasks[0].dueDate, lang)
        : ''
      : group.id === 'linked'
        ? group.tasks[0]?.link
          ? t.tasks.linkChip(group.tasks[0].link.type, group.tasks[0].link.label)
          : ''
        : t.tasks.groups[group.id];

  return (
    <section aria-label={t.ui.nav.tasks} className="flex min-w-0 flex-1 flex-col rounded-card bg-surface-raised p-[var(--space-6)]">
      {groups.length === 0 ? (
        <div className="flex flex-col items-start gap-[var(--space-3)] py-[var(--space-4)]">
          <p className="font-body text-[15px] text-ink-muted">{t.tasks.empty}</p>
          {emptyAction}
        </div>
      ) : (
        groups.map((group, i) => (
          <div key={group.id} className={i > 0 ? 'pt-[20px]' : ''}>
            <h2 className="flex items-center gap-[var(--space-2)] pb-[var(--space-2)]">
              <span className={`font-display text-[16px] font-semibold ${group.id === 'overdue' ? 'text-danger' : 'text-ink'}`}>{heading(group)}</span>
              <span
                className={`rounded-pill px-[var(--space-2)] py-0.5 font-display text-[12px] font-medium ${
                  group.id === 'overdue' ? 'bg-danger-bg text-danger' : 'bg-line text-ink'
                }`}
              >
                {group.tasks.length}
              </span>
            </h2>
            <ul>{group.tasks.map(renderTask)}</ul>
          </div>
        ))
      )}
    </section>
  );
}

export function TasksSidePanel({
  tasks,
  todayIso,
  selectedDay,
  range,
  onSelectDay,
  onShowOverdue,
  onShowLinked,
}: {
  tasks: Task[];
  todayIso: string;
  selectedDay: string;
  range: TaskRange;
  onSelectDay: (iso: string) => void;
  onShowOverdue: () => void;
  onShowLinked: (link: TaskLink) => void;
}) {
  const { t, lang } = useLanguage();
  const T = t.tasks;
  const week = buildWeek(tasks, todayIso);
  const progress = weekProgress(tasks, todayIso);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const busy = busiestDay(week, todayIso);
  const overdue = tasks.filter((task) => !task.completed && task.dueDate !== null && task.dueDate < todayIso).length;
  const linked = mostLinked(tasks);
  // Tip priority: linked tasks to group (the Figma example), then overdue, then the busiest day.
  const tip = linked
    ? { text: T.tipLinked(linked.count, linked.link.type, linked.link.label), action: T.tipShowLinked, run: () => onShowLinked(linked.link) }
    : overdue > 0
      ? { text: T.tipOverdue(overdue), action: T.tipShowOverdue, run: onShowOverdue }
      : busy
        ? { text: '', action: T.tipShowDay, run: () => onSelectDay(busy.iso) }
        : null;
  const weekday = (d: Date) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { weekday: 'long' }).format(d);

  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
      <section aria-labelledby="tasks-week-title" className="flex flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)]">
        <div className="flex items-center justify-between gap-[var(--space-3)]">
          <h2 id="tasks-week-title" className="font-display text-[16px] font-semibold text-ink">
            {T.weekTitle}
          </h2>
          <p className="font-body text-[13px] text-ink-muted">{T.weekRange(formatDayMonth(week[0].iso, lang), formatDayMonth(week[6].iso, lang))}</p>
        </div>
        <div className="grid grid-cols-7 gap-[var(--space-1)]">
          {week.map((day, i) => {
            const selected = range === 'day' && day.iso === selectedDay;
            const isToday = day.iso === todayIso;
            const filled = selected || (isToday && range !== 'day');
            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => onSelectDay(day.iso)}
                aria-pressed={selected}
                aria-label={T.dayAria(`${weekday(day.date)} ${formatDayMonth(day.iso, lang)}`, day.open)}
                aria-current={isToday ? 'date' : undefined}
                className={`daab-focus-ring mx-auto flex h-[84px] w-full max-w-[40px] flex-col items-center justify-center gap-[6px] rounded-pill ${
                  filled ? 'bg-brand text-on-brand' : isToday ? 'ring-2 ring-brand ring-inset text-ink' : 'text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]'
                }`}
              >
                <span className={`font-body text-[12px] ${filled ? 'text-on-brand' : 'text-ink-muted'}`}>{T.weekdayLetters[i]}</span>
                <span className="font-display text-[16px] font-semibold">{day.date.getDate()}</span>
                <span
                  aria-hidden="true"
                  className={`size-[6px] rounded-pill ${
                    day.open ? (filled ? 'bg-on-brand' : 'bg-brand') : day.done ? 'bg-ink-muted' : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="tasks-progress-title" className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
        <div className="flex items-baseline justify-between gap-[var(--space-3)]">
          <h2 id="tasks-progress-title" className="font-display text-[16px] font-semibold text-ink">
            {T.progressTitle}
          </h2>
          {progress.total > 0 && <p className="font-display text-[24px] font-bold text-ink">{T.progressCount(progress.done, progress.total)}</p>}
        </div>
        {progress.total > 0 ? (
          <>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-labelledby="tasks-progress-title"
              className="daab-hatch relative h-4 overflow-hidden rounded-pill bg-tint"
            >
              <div className="absolute inset-y-0 start-0 rounded-pill bg-brand" style={{ width: `${pct}%` }} />
            </div>
            <p className="font-body text-[13px] text-ink-muted">{T.progressNote(pct, progress.total - progress.done)}</p>
          </>
        ) : (
          <p className="font-body text-[13px] text-ink-muted">{T.progressEmpty}</p>
        )}
      </section>

      {tip && (
        <section aria-labelledby="tasks-tip-title" className="flex flex-col items-start gap-[var(--space-3)] rounded-card bg-sidebar p-[var(--space-6)]">
          <h2 id="tasks-tip-title" className="flex items-center gap-[var(--space-2)] font-display text-[16px] font-semibold text-on-dark">
            <IconDauob className="text-brand" />
            {T.tipTitle}
          </h2>
          <p className="font-body text-[14px] leading-[1.7] text-on-dark">
            {tip.text || (busy ? T.tipBusiest(weekday(busy.date), busy.open) : '')}
          </p>
          <button
            type="button"
            onClick={tip.run}
            className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill border border-on-dark-muted px-[var(--space-5)] font-body text-[15px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--on-dark)_8%,transparent)]"
          >
            {tip.action}
          </button>
        </section>
      )}
    </div>
  );
}
