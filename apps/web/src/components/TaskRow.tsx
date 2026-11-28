import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Trash2, MoreHorizontal } from 'lucide-react';
import { ResponsiveModal } from './ResponsiveModal';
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
  type TaskLink,
  type TaskPriority,
} from '../types/task';
import { TaskLinkSelect, type TaskLinkOption } from './TaskLinkSelect';

export type TaskCompletionPhase = 'holding' | 'collapsing';


interface TaskRowProps {
  task: Task;
  pending: boolean;
  isNew?: boolean;
  completionPhase?: TaskCompletionPhase;
  rowRef?: (el: HTMLElement | null) => void;
  onToggle: (task: Task) => Promise<void> | void;
  onUpdate: (task: Task, input: TaskInput) => Promise<boolean>;
  onDelete: (task: Task) => Promise<void>;
  /** Contracts and invoices offered in the edit form's link picker. */
  linkOptions?: TaskLinkOption[];
  /** Opens the linked contract or invoice when its chip is pressed. */
  onOpenLink?: (link: TaskLink) => void;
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
  linkOptions = [],
  onOpenLink,
}: TaskRowProps) {
  const { lang, t } = useLanguage();
  const { calendarType, clockFormat } = usePreferences();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [draftPriority, setDraftPriority] = useState<TaskPriority>(task.priority);
  const [draftCategory, setDraftCategory] = useState<TaskCategory>(task.category);
  const [draftDueDate, setDraftDueDate] = useState(task.dueDate ?? '');
  const [draftDueTime, setDraftDueTime] = useState(task.dueTime ?? '');
  const [draftLink, setDraftLink] = useState<TaskLink | null>(task.link ?? null);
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
    setDraftLink(task.link ?? null);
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
      link: draftLink,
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
      <li ref={rowRef} className="border-b border-line last:border-b-0">
        <div className="my-[var(--space-2)] rounded-field border-2 border-brand bg-surface-raised p-[var(--space-4)]">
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
                className="daab-focus-ring flex-1 min-w-0 rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[15px] text-ink focus:border-brand focus:outline-none min-h-[44px]"
              />

              <select
                value={draftPriority}
                onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                aria-label={t.taskRow.editPriorityAria}
                className="daab-focus-ring rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] text-ink focus:border-brand focus:outline-none min-h-[44px]"
              >
                <option value="high">{t.priorities.high}</option>
                <option value="medium">{t.priorities.medium}</option>
                <option value="low">{t.priorities.low}</option>
              </select>

              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value as TaskCategory)}
                aria-label={t.taskRow.editCategoryAria}
                className="daab-focus-ring rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] text-ink focus:border-brand focus:outline-none min-h-[44px]"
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
                className="daab-focus-ring rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] tabular-nums text-ink focus:border-brand focus:outline-none min-h-[44px]"
              />

              <input
                type="time"
                value={draftDueTime}
                onChange={(e) => setDraftDueTime(e.target.value)}
                aria-label={t.taskRow.editDueTimeAria}
                className="daab-focus-ring rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] tabular-nums text-ink focus:border-brand focus:outline-none min-h-[44px]"
              />

              <TaskLinkSelect value={draftLink} options={linkOptions} onChange={setDraftLink} />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="font-body text-[13px] font-medium text-danger">
                {editError || ''}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                  className="daab-focus-ring inline-flex min-h-[44px] shrink-0 items-center rounded-pill border border-line bg-surface-raised px-[var(--space-4)] font-body text-[14px] font-medium text-ink whitespace-nowrap"
                >
                  {t.taskRow.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="daab-focus-ring inline-flex min-h-[44px] shrink-0 items-center rounded-pill bg-brand px-[var(--space-5)] font-body text-[14px] font-medium text-on-brand disabled:opacity-60 whitespace-nowrap"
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

  // End-side label, as in Figma: done / relative overdue / time today / date.
  const offset = task.dueDate ? Math.round((Date.parse(task.dueDate) - Date.parse(todayIso)) / 86_400_000) : null;
  const endLabel = displayCompleted
    ? t.tasks.done
    : overdue && offset !== null
      ? offset === -1
        ? t.tasks.yesterday
        : t.tasks.daysAgo(-offset)
      : offset === 0
        ? dueTimeLabel || t.tasks.groups.today
        : [dueLabel, dueTimeLabel].filter(Boolean).join(' · ') || null;

  return (
    <li
      ref={rowRef}
      className={`grid border-b border-line last:border-b-0 transition-[grid-template-rows,opacity] duration-[var(--dur-exit-base)] ease-[var(--ease-in)] motion-reduce:duration-[100ms] ${
        isCollapsing ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
      }`}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={`group relative flex items-center gap-[var(--space-3)] py-[10px] max-[599px]:items-start min-[600px]:gap-[var(--space-4)] ${isNew ? 'daab-task-enter' : ''} ${
            pending ? 'opacity-60' : ''
          }`}
        >
          {isNew && <span aria-hidden="true" className="daab-task-flash pointer-events-none absolute inset-0 rounded-field bg-tint" />}
          {isAnimatingCompletion && <span aria-hidden="true" className="daab-sunset-bar pointer-events-none absolute inset-x-0 bottom-0 h-[3px] rounded-pill bg-brand" />}

          <button
            type="button"
            onClick={() => onToggle(task)}
            disabled={pending}
            role="checkbox"
            aria-checked={displayCompleted}
            aria-label={displayCompleted ? t.taskRow.markActiveAria(task.title) : t.taskRow.markCompletedAria(task.title)}
            className="daab-focus-ring daab-no-press group/check relative z-10 -ms-[11px] flex size-[44px] shrink-0 items-center justify-center rounded-field"
          >
            <span
              className={`flex size-[22px] items-center justify-center rounded-[7px] transition-[background-color,border-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out)] motion-reduce:transition-none group-hover/check:scale-105 ${
                isAnimatingCompletion ? 'daab-check-pop' : ''
              } ${displayCompleted ? 'bg-brand text-on-brand' : 'border-[1.5px] border-ink-muted bg-surface-raised group-hover/check:border-brand'}`}
            >
              {displayCompleted && (
                <svg viewBox="0 0 14 14" className="size-[14px]" fill="none" aria-hidden="true">
                  <path
                    d="M2.91666 6.99998L5.83333 9.91665L11.0833 4.08331"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={isAnimatingCompletion ? 'daab-check-stroke' : undefined}
                  />
                </svg>
              )}
            </span>
          </button>

          <div className="relative z-10 flex min-w-0 flex-1 flex-wrap items-center gap-x-[10px] gap-y-[var(--space-1)]">
            <span
              dir="auto"
              className={`relative inline-block min-w-0 max-w-full break-words font-body text-[15px] font-medium leading-snug max-[599px]:basis-full max-[599px]:py-[10px] transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
                displayCompleted ? `text-ink-muted ${!isAnimatingCompletion ? 'line-through decoration-[1.5px]' : ''}` : 'text-ink'
              }`}
            >
              {task.title}
              {isAnimatingCompletion && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 origin-left bg-current transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] motion-reduce:duration-[100ms] rtl:origin-right ${
                    strikeActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              )}
            </span>
            {task.priority === 'high' && !displayCompleted && (
              <span className="rounded-pill bg-danger-bg px-[var(--space-2)] py-0.5 font-body text-[12px] font-medium text-danger">{t.tasks.urgent}</span>
            )}
            {task.link ? (
              <button
                type="button"
                onClick={() => task.link && onOpenLink?.(task.link)}
                aria-label={t.tasks.openLinkAria(t.tasks.linkChip(task.link.type, task.link.label))}
                className="daab-focus-ring -my-2 inline-flex min-h-[44px] items-center rounded-pill"
              >
                <span dir="auto" className="rounded-pill bg-tint px-[10px] py-[3px] font-body text-[12px] font-medium text-on-tint hover:underline">
                  {t.tasks.linkChip(task.link.type, task.link.label)}
                </span>
              </button>
            ) : (
              <span className="rounded-pill bg-line px-[10px] py-[3px] font-body text-[12px] font-medium text-ink">{t.categories[task.category]}</span>
            )}
          </div>

          {endLabel && (
            <span
              className={`relative z-10 shrink-0 whitespace-nowrap font-body text-[13px] font-medium max-[599px]:py-[12px] max-[599px]:text-[12px] ${
                overdue && !displayCompleted ? 'text-danger' : 'text-ink-muted'
              }`}
            >
              {endLabel}
            </span>
          )}

          {/* Phones: edit and delete sit behind «⋯» (Figma M07c). */}
          <button
            type="button"
            onClick={() => setActionsOpen(true)}
            disabled={pending}
            aria-haspopup="dialog"
            aria-label={t.taskRow.actionsAria(task.title)}
            className="daab-focus-ring relative z-10 -me-[11px] flex size-[44px] shrink-0 items-center justify-center rounded-field text-ink-muted min-[600px]:hidden"
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </button>
          {createPortal(
            <ResponsiveModal sheet bare open={actionsOpen} onClose={() => setActionsOpen(false)} titleId={`task-actions-${task.id}`} title={task.title} closeAriaLabel={t.taskRow.cancel}>
              <div className="flex flex-col gap-[var(--space-1)]">
                <button type="button" onClick={() => { setActionsOpen(false); startEdit(); }} className="daab-focus-ring flex min-h-[52px] w-full items-center gap-[var(--space-3)] rounded-[14px] bg-surface px-[var(--space-4)] text-start font-body text-[15px] font-medium text-ink">
                  <Pencil className="size-4" aria-hidden="true" />
                  {t.taskRow.editTask}
                </button>
                <button type="button" onClick={() => { setActionsOpen(false); onDelete(task); }} className="daab-focus-ring flex min-h-[52px] w-full items-center gap-[var(--space-3)] rounded-[14px] bg-surface px-[var(--space-4)] text-start font-body text-[15px] font-medium text-danger">
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t.taskRow.deleteTask}
                </button>
              </div>
            </ResponsiveModal>,
            document.body,
          )}

          <div className="relative z-10 flex shrink-0 items-center transition-opacity duration-[var(--dur-fast)] motion-reduce:transition-none max-[599px]:hidden min-[600px]:opacity-0 min-[600px]:group-hover:opacity-100 min-[600px]:group-focus-within:opacity-100">
            <button
              type="button"
              onClick={startEdit}
              disabled={pending}
              aria-label={t.taskRow.editAria(task.title)}
              title={t.taskRow.editAria(task.title)}
              className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field text-ink-muted hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-ink"
            >
              <Pencil className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(task)}
              disabled={pending}
              aria-label={t.taskRow.deleteAria(task.title)}
              title={t.taskRow.deleteAria(task.title)}
              className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field text-ink-muted hover:bg-danger-bg hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
