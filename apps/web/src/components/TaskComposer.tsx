import {
  useEffect,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Chip } from '../ui';
import { ResponsiveModal } from './ResponsiveModal';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import {
  formatDueDateLabel,
  formatDueTimeLabel,
  getTodayIsoDate,
  TASK_CONSTRAINTS,
  validateTaskInput,
  type TaskCategory,
  type TaskInput,
  type TaskPriority,
  type TaskLink,
} from '../types/task';
import type { TaskLinkOption } from './TaskLinkSelect';
import { TASK_FIELD, TASK_PILL, TaskFormFields } from './TaskFormFields';
import { BandsLoader } from '../ui/BandsLoader';

interface TaskComposerProps {
  open: boolean;
  onClose: () => void;
  onAddTask: (input: TaskInput) => Promise<string | null>;
  onAddTasksBatch: (inputs: TaskInput[]) => Promise<string[] | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  defaultDueDate?: string | null;
  parsing: boolean;
  parseError: string | null;
  parsedDrafts: TaskInput[];
  onSmartParse: (rawText: string, onDeclineFallback?: () => void) => Promise<void>;
  onUpdateDraft: (index: number, patch: Partial<TaskInput>) => void;
  onCycleDraftCategory: (index: number) => void;
  onRemoveDraft: (index: number) => void;
  onDiscardAllDrafts: () => void;
  onClearParseError: () => void;
  /** Contracts and invoices the new task can be linked to. */
  linkOptions?: TaskLinkOption[];
}

export function TaskComposer({
  open,
  onClose,
  onAddTask,
  onAddTasksBatch,
  inputRef,
  defaultDueDate = null,
  parsing,
  parseError,
  parsedDrafts,
  onSmartParse,
  onUpdateDraft,
  onCycleDraftCategory,
  onRemoveDraft,
  onDiscardAllDrafts,
  onClearParseError,
  linkOptions = [],
}: TaskComposerProps) {
  const { lang, t } = useLanguage();
  const { calendarType, clockFormat, aiConsent } = usePreferences();
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [link, setLink] = useState<TaskLink | null>(null);
  const [dueDate, setDueDate] = useState<string>(defaultDueDate ?? '');
  const [dueTime, setDueTime] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);

  // The dialog mounts after `open` and takes focus itself, so move focus to the title just after.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, inputRef]);

  const handleTitlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (aiConsent === 'declined') {
      return;
    }
    const pasted = e.clipboardData.getData('text');
    const isMultiLineOrParagraph =
      pasted.includes('\n') || pasted.trim().length >= 55;
    if (isMultiLineOrParagraph && !title.trim()) {
      e.preventDefault();
      void onSmartParse(pasted, () => {
        setTitle(pasted.trim().slice(0, TASK_CONSTRAINTS.TITLE_MAX_LENGTH));
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload: TaskInput = {
      title,
      priority,
      category,
      link,
      dueDate: dueDate.trim() ? dueDate.trim() : null,
      dueTime: dueTime.trim() ? dueTime.trim() : null,
    };

    const err = validateTaskInput(payload, t.validation);
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    setSubmitting(true);
    const ok = await onAddTask(payload);
    setSubmitting(false);

    if (ok) {
      setTitle('');
      setPriority('medium');
      setCategory('work');
      setLink(null);
      setDueDate(defaultDueDate ?? '');
      setDueTime('');
      onClose();
    }
  };

  const handleSaveParsedBatch = async () => {
    if (parsedDrafts.length === 0 || savingBatch) return;
    for (const draft of parsedDrafts) {
      const err = validateTaskInput(draft, t.validation);
      if (err) {
        return;
      }
    }
    onClearParseError();
    setSavingBatch(true);
    const ok = await onAddTasksBatch(parsedDrafts);
    setSavingBatch(false);
    if (ok) {
      onDiscardAllDrafts();
      onClose();
    }
  };

  const todayIso = getTodayIsoDate();
  const C = t.composer;
  const showParsed = parsedDrafts.length > 0;
  return createPortal(
    <ResponsiveModal
      confirm
      maxWidthClass="max-w-[500px]"
      open={open}
      onClose={onClose}
      titleId="task-composer-title"
      title={showParsed ? C.parsedCount(parsedDrafts.length) : C.title}
      closeAriaLabel={C.closeComposerAria}
    >
      <div className="flex flex-col gap-[var(--space-4)]">
        <p className="font-body text-[14px] leading-[1.7] text-ink-muted">{showParsed ? C.parsedHint : C.hint}</p>

        {parsing && (
          <div role="status" className="flex items-center gap-[var(--space-3)] rounded-field bg-tint px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-on-tint">
            <BandsLoader size={16} />
            <span>{C.parsing}</span>
          </div>
        )}

        {(validationError || parseError) && (
          <p role="alert" className="rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-danger">{validationError || parseError}</p>
        )}

        {showParsed ? (
          <>
            <ul className="flex flex-col gap-[10px]">
              {parsedDrafts.map((draft, idx) => {
                const meta = [t.priorities[draft.priority], formatDueDateLabel(draft.dueDate, todayIso, lang, calendarType), formatDueTimeLabel(draft.dueTime, lang, clockFormat)].filter(Boolean).join(' · ');
                return (
                  <li key={`${idx}-${draft.category}`} className="flex flex-col gap-[var(--space-2)] rounded-[14px] bg-surface p-[var(--space-3)]">
                    <div className="flex items-center gap-[var(--space-2)]">
                      <input
                        type="text"
                        dir="auto"
                        value={draft.title}
                        maxLength={TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
                        onChange={(e) => onUpdateDraft(idx, { title: e.target.value })}
                        aria-label={C.parsedTitleAria(idx + 1)}
                        className={TASK_FIELD}
                      />
                      <button type="button" onClick={() => onRemoveDraft(idx)} aria-label={C.removeDraftAria(draft.title)} className="daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-pill text-ink-muted hover:bg-danger-bg hover:text-danger">
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                      <Chip selected={false} onClick={() => onCycleDraftCategory(idx)} title={C.cycleCategoryTitle}>
                        {t.categories[draft.category]}
                      </Chip>
                      <span className="font-body text-[12px] text-ink-muted">{meta}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-col gap-[10px] min-[600px]:flex-row">
              <button type="button" onClick={handleSaveParsedBatch} disabled={savingBatch} className={`${TASK_PILL} bg-brand text-on-brand`}>
                {savingBatch ? C.addingTask : C.addBatchBtn(parsedDrafts.length)}
              </button>
              <button type="button" onClick={onDiscardAllDrafts} className={`${TASK_PILL} border border-ink text-ink`}>
                {C.discardAll}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-[var(--space-3)]" noValidate>
            <TaskFormFields
              idPrefix="new-task"
              values={{ title, priority, category, link, dueDate, dueTime }}
              onChange={(patch) => {
                if (patch.title !== undefined) {
                  setTitle(patch.title);
                  if (validationError) setValidationError(null);
                }
                if (patch.priority) setPriority(patch.priority);
                if (patch.category) setCategory(patch.category);
                if (patch.link !== undefined) setLink(patch.link);
                if (patch.dueDate !== undefined) setDueDate(patch.dueDate);
                if (patch.dueTime !== undefined) setDueTime(patch.dueTime);
              }}
              linkOptions={linkOptions}
              inputRef={inputRef}
              onTitlePaste={handleTitlePaste}
            />

            <div className="flex flex-col gap-[10px] pt-[var(--space-2)] min-[600px]:flex-row">
              <button type="submit" disabled={submitting || parsing} className={`${TASK_PILL} bg-brand text-on-brand`}>
                {submitting ? C.addingTask : C.addTask}
              </button>
              <button type="button" onClick={onClose} className={`${TASK_PILL} border border-ink text-ink`}>
                {C.cancel}
              </button>
            </div>
          </form>
        )}
      </div>
    </ResponsiveModal>,
    document.body,
  );
}
