import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import {
  formatDueDateLabel,
  formatDueTimeLabel,
  getTodayIsoDate,
  isOverdue,
  TASK_CONSTRAINTS,
  validateTaskInput,
  type Task,
  type TaskCategory,
  type TaskInput,
  type TaskPriority,
} from '../types/task';

export type TaskCompletionPhase = 'holding' | 'collapsing';

const PRIORITY_BADGE_STYLE: Record<
  TaskPriority,
  { labelClass: string; dotClass: string; borderClass: string }
> = {
  high: {
    labelClass: 'text-red-700 dark:text-red-300 bg-red-500/10 border-red-500/30',
    dotClass: 'bg-red-500',
    borderClass: 'border-s-4 border-s-red-500',
  },
  medium: {
    labelClass: 'text-amber-800 dark:text-amber-300 bg-amber-500/10 border-amber-500/30',
    dotClass: 'bg-amber-500',
    borderClass: 'border-s-4 border-s-amber-500',
  },
  low: {
    labelClass: 'text-slate-600 dark:text-slate-400 bg-slate-500/10 border-slate-500/30',
    dotClass: 'bg-slate-400',
    borderClass: 'border-s-4 border-s-slate-400/50',
  },
};

interface TaskRowProps {
  task: Task;
  pending: boolean;
  isNew?: boolean;
  completionPhase?: TaskCompletionPhase;
  rowRef?: (el: HTMLElement | null) => void;
  onToggle: (task: Task) => Promise<void> | void;
  onUpdate: (task: Task, input: TaskInput) => Promise<boolean>;
  onDelete: (task: Task) => Promise<void>;
}

export function TaskRow({
  task,
  pending,
  isNew = false,
  completionPhase,
  rowRef,
  onToggle,
  onUpdate,
  onDelete,
}: TaskRowProps) {
  const { lang, t } = useLanguage();
  const { calendarType, clockFormat } = usePreferences();
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [draftPriority, setDraftPriority] = useState<TaskPriority>(task.priority);
  const [draftCategory, setDraftCategory] = useState<TaskCategory>(task.category);
  const [draftDueDate, setDraftDueDate] = useState(task.dueDate ?? '');
  const [draftDueTime, setDraftDueTime] = useState(task.dueTime ?? '');
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [strikeActive, setStrikeActive] = useState(false);

  const displayCompleted = task.completed || Boolean(completionPhase);
  const isAnimatingCompletion = Boolean(completionPhase);
  const isCollapsing = completionPhase === 'collapsing';

  useEffect(() => {
    if (!isAnimatingCompletion) {
      setStrikeActive(false);
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      setStrikeActive(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isAnimatingCompletion]);

  const todayIso = getTodayIsoDate();
  const overdue = isOverdue(task.dueDate, displayCompleted, todayIso);
  const dueLabel = formatDueDateLabel(task.dueDate, todayIso, lang, calendarType);
  const dueTimeLabel = formatDueTimeLabel(task.dueTime, lang, clockFormat);

  const startEdit = () => {
    setDraftTitle(task.title);
    setDraftPriority(task.priority);
    setDraftCategory(task.category);
    setDraftDueDate(task.dueDate ?? '');
    setDraftDueTime(task.dueTime ?? '');
    setEditError(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditError(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload: TaskInput = {
      title: draftTitle,
      priority: draftPriority,
      category: draftCategory,
      dueDate: draftDueDate.trim() ? draftDueDate.trim() : null,
      dueTime: draftDueTime.trim() ? draftDueTime.trim() : null,
    };
    const err = validateTaskInput(payload, t.validation);
    if (err) {
      setEditError(err);
      return;
    }
    setSaving(true);
    const ok = await onUpdate(task, payload);
    setSaving(false);
    if (ok) {
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <li ref={rowRef} className="pb-2.5 last:pb-0">
        <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--accent)]/60">
          <form onSubmit={handleSave} className="space-y-3" noValidate>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="text"
                dir="auto"
                value={draftTitle}
                maxLength={TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
                onChange={(e) => {
                  setDraftTitle(e.target.value);
                  if (editError) setEditError(null);
                }}
                aria-label={t.taskRow.editTitleAria}
                autoFocus
                className="daab-focus-ring flex-1 min-w-0 px-3 py-2 text-[1rem] sm:text-[0.875rem] text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />

              <select
                value={draftPriority}
                onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                aria-label={t.taskRow.editPriorityAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-medium text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              >
                <option value="high">{t.priorities.high}</option>
                <option value="medium">{t.priorities.medium}</option>
                <option value="low">{t.priorities.low}</option>
              </select>

              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value as TaskCategory)}
                aria-label={t.taskRow.editCategoryAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-medium text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              >
                <option value="work">{t.categories.work}</option>
                <option value="finance">{t.categories.finance}</option>
                <option value="health">{t.categories.health}</option>
                <option value="personal">{t.categories.personal}</option>
              </select>

              <input
                type="date"
                value={draftDueDate}
                onChange={(e) => setDraftDueDate(e.target.value)}
                aria-label={t.taskRow.editDueDateAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />

              <input
                type="time"
                value={draftDueTime}
                onChange={(e) => setDraftDueTime(e.target.value)}
                aria-label={t.taskRow.editDueTimeAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="text-[0.75rem] text-red-600 dark:text-red-400 font-medium">
                {editError || ''}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                  className="daab-focus-ring px-3.5 py-2 text-[0.75rem] font-medium text-[var(--text-secondary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-lg hover:bg-[var(--bg-surface-hover)] whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  {t.taskRow.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="daab-focus-ring px-4 py-2 text-[0.75rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  {saving ? t.taskRow.saving : t.taskRow.saveChanges}
                </button>
              </div>
            </div>
          </form>
        </div>
      </li>
    );
  }

  const timeOrDateLabel =
    dueTimeLabel || (dueLabel ? (overdue ? t.taskRow.overdueLabel(dueLabel) : dueLabel) : null);

  const priorityStyle = PRIORITY_BADGE_STYLE[task.priority];

  return (
    <li
      ref={rowRef}
      className={`grid transition-[grid-template-rows,opacity] duration-[250ms] ease-[var(--ease-in)] motion-reduce:duration-[100ms] ${
        isCollapsing
          ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
          : 'grid-rows-[1fr] opacity-100 pb-2.5 last:pb-0'
      }`}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={`group relative overflow-hidden px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] ${priorityStyle.borderClass} flex flex-wrap min-[460px]:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 transition-[border-color,opacity] duration-[var(--dur-fast)] ease-[var(--ease-out)] motion-reduce:transition-none ${
            isNew ? 'daab-task-enter' : ''
          } ${pending ? 'opacity-60' : displayCompleted ? 'opacity-85' : 'opacity-100'}`}
        >
          {isNew && (
            <span
              aria-hidden="true"
              className="daab-task-flash pointer-events-none absolute inset-0 rounded-xl bg-[var(--accent)]/10"
            />
          )}

          <div className="relative z-10 flex items-center gap-3 min-w-0 grow basis-full min-[460px]:basis-0">
            <button
              type="button"
              onClick={() => onToggle(task)}
              disabled={pending}
              role="checkbox"
              aria-checked={displayCompleted}
              aria-label={
                displayCompleted
                  ? t.taskRow.markActiveAria(task.title)
                  : t.taskRow.markCompletedAria(task.title)
              }
              className="daab-focus-ring daab-no-press group/check min-w-[44px] min-h-[44px] -ms-2.5 flex items-center justify-center rounded-full shrink-0"
            >
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-[background-color,border-color,transform] duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none group-hover/check:scale-110 group-active/check:scale-90 ${
                  isAnimatingCompletion ? 'daab-check-pop' : ''
                } ${
                  displayCompleted
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-transparent border-[var(--border-strong)] group-hover/check:border-[var(--accent)]'
                }`}
              >
                {displayCompleted && (
                  <svg
                    viewBox="0 0 16 16"
                    className="w-3 h-3"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3.5 8.5L6.5 11.5L12.5 4.5"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={isAnimatingCompletion ? 'daab-check-stroke' : undefined}
                    />
                  </svg>
                )}
              </span>
            </button>

            <span
              dir="auto"
              className={`relative inline-block text-[0.9375rem] leading-snug break-words min-w-0 max-w-full transition-colors duration-[200ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
                displayCompleted
                  ? `text-[var(--text-muted)] ${!isAnimatingCompletion ? 'line-through decoration-[1.5px]' : ''}`
                  : 'font-medium text-[var(--text-primary)]'
              }`}
            >
              {task.title}
              {isAnimatingCompletion && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-current origin-left rtl:origin-right transition-transform duration-[200ms] ease-[var(--ease-out)] motion-reduce:duration-[100ms] ${
                    strikeActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              )}
            </span>
          </div>

          <div className="relative z-10 flex items-center gap-2 sm:gap-2.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[0.75rem] font-medium border ${priorityStyle.labelClass} whitespace-nowrap`}
              title={t.priorities[task.priority]}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${priorityStyle.dotClass}`}
              />
              <span>{t.priorities[task.priority]}</span>
            </span>

            <span className="px-2.5 py-1 rounded-md text-[0.75rem] font-medium bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] whitespace-nowrap">
              {t.categories[task.category]}
            </span>

            {timeOrDateLabel && (
              <span
                className={`font-mono text-[0.75rem] tabular-nums whitespace-nowrap ${
                  overdue
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {timeOrDateLabel}
              </span>
            )}

            <div className="flex items-center gap-2 min-[600px]:gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-[var(--dur-fast)] motion-reduce:transition-none">
              <button
                type="button"
                onClick={startEdit}
                disabled={pending}
                aria-label={t.taskRow.editAria(task.title)}
                title={t.taskRow.editAria(task.title)}
                className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(task)}
                disabled={pending}
                aria-label={t.taskRow.deleteAria(task.title)}
                title={t.taskRow.deleteAria(task.title)}
                className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
