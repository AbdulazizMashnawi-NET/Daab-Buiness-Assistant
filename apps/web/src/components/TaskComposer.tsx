import {
  useState,
  type ClipboardEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  Calendar,
  Clock,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import type { VoiceCaptureMode, VoiceLanguage } from '../hooks/useVoiceDictation';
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
import { TaskLinkSelect, type TaskLinkOption } from './TaskLinkSelect';

export interface VoiceStateView {
  supported: boolean;
  language: VoiceLanguage;
  mode: VoiceCaptureMode;
  listening: boolean;
  transcribing: boolean;
  transcript: string;
  error: string | null;
  onToggleVoice: () => void;
  onStopListening: () => void;
}

interface TaskComposerProps {
  open: boolean;
  onClose: () => void;
  onAddTask: (input: TaskInput) => Promise<string | null>;
  onAddTasksBatch: (inputs: TaskInput[]) => Promise<string[] | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  defaultDueDate?: string | null;
  voice: VoiceStateView;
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

const PRIORITY_CLASS: Record<TaskPriority, string> = {
  high: 'text-red-600 dark:text-red-400',
  medium: 'text-[var(--accent-text)]',
  low: 'text-[var(--text-muted)]',
};

const WAVE_BARS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export function TaskComposer({
  open,
  onClose,
  onAddTask,
  onAddTasksBatch,
  inputRef,
  defaultDueDate = null,
  voice,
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

  const hasFeedbackContent =
    voice.listening ||
    voice.transcribing ||
    parsing ||
    parsedDrafts.length > 0 ||
    Boolean(voice.error) ||
    Boolean(parseError);

  if (!open && !hasFeedbackContent) {
    return null;
  }

  const voiceLangDisplay =
    voice.language === 'ar-SA'
      ? lang === 'ar'
        ? 'العربية'
        : 'Arabic · العربية'
      : lang === 'ar'
        ? 'الإنجليزية'
        : 'English';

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
  const voiceDeclined = aiConsent === 'declined';

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-5 space-y-3.5 transition-colors motion-reduce:transition-none">
      {open && (
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="flex items-center gap-2.5">
            <div className="flex-1 min-w-0">
              <label htmlFor="new-task-title" className="sr-only">
                {t.composer.titleLabel}
              </label>
              <input
                ref={inputRef}
                id="new-task-title"
                type="text"
                dir="auto"
                value={title}
                maxLength={TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
                onPaste={handleTitlePaste}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder={t.composer.placeholder}
                className="daab-focus-ring w-full px-3.5 py-2.5 text-[1rem] sm:text-[0.9375rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />
            </div>

            <div className="relative shrink-0">
              {voice.listening && (
                <span
                  aria-hidden="true"
                  className="mic-pulse-ring absolute inset-0 rounded-xl bg-rose-500/40 pointer-events-none"
                />
              )}
              <button
                type="button"
                onClick={voice.onToggleVoice}
                disabled={parsing || voice.transcribing}
                aria-label={
                  voice.listening
                    ? t.composer.stopVoiceInput
                    : voiceDeclined
                      ? t.composer.voiceDisabledHint
                      : voice.supported
                        ? t.composer.startVoiceAria(voiceLangDisplay)
                        : t.composer.voiceUnavailableAria
                }
                title={
                  voice.listening
                    ? t.composer.stopVoiceInput
                    : voiceDeclined
                      ? t.composer.voiceDisabledHint
                      : t.composer.dictateTooltip(voiceLangDisplay)
                }
                className={`daab-focus-ring relative z-10 inline-flex items-center justify-center gap-2 px-3 min-w-[44px] min-h-[44px] rounded-xl text-[0.75rem] font-semibold whitespace-nowrap shrink-0 transition-colors motion-reduce:transition-none ${
                  voice.listening
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : voiceDeclined
                      ? 'bg-[var(--bg-surface-alt)] text-[var(--text-muted)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface-alt)] text-[var(--text-muted)] border border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {voice.listening ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">{t.composer.stopLabel}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline">{t.composer.voiceLabel}</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.composer.closeComposerAria}
              className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] shrink-0 transition-colors motion-reduce:transition-none"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="new-task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                aria-label={t.composer.priorityAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-medium text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              >
                <option value="high">{t.priorities.high}</option>
                <option value="medium">{t.priorities.medium}</option>
                <option value="low">{t.priorities.low}</option>
              </select>

              <select
                id="new-task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                aria-label={t.composer.categoryAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-medium text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              >
                <option value="work">{t.categories.work}</option>
                <option value="personal">{t.categories.personal}</option>
                <option value="finance">{t.categories.finance}</option>
                <option value="health">{t.categories.health}</option>
              </select>

              <TaskLinkSelect id="new-task-link" value={link} options={linkOptions} onChange={setLink} />

              <input
                id="new-task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label={t.composer.dueDateAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />

              <input
                id="new-task-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                aria-label={t.composer.dueTimeAria}
                className="daab-focus-ring px-2.5 py-2 text-[1rem] sm:text-[0.75rem] font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || parsing || voice.transcribing}
              className="daab-focus-ring inline-flex items-center justify-center gap-2 px-4 py-2 text-[0.875rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl disabled:opacity-60 transition-colors motion-reduce:transition-none whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? t.composer.addingTask : t.composer.addTask}</span>
            </button>
          </div>
        </form>
      )}

      {voice.listening && (
        <div
          role="status"
          aria-live="polite"
          className="p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--accent)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex items-center gap-1 h-7 px-1 shrink-0" aria-hidden="true">
              {WAVE_BARS.map((bar) => (
                <span
                  key={bar}
                  className="voice-wave-bar w-[3px] h-6 rounded-full bg-[var(--accent)]"
                />
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[0.75rem] font-semibold text-[var(--accent-text)]">
                {voice.mode === 'recorder'
                  ? t.composer.recordingFallback(voiceLangDisplay)
                  : t.composer.listeningSpeech(voiceLangDisplay)}
              </div>
              <p
                dir="auto"
                className="mt-0.5 text-[0.875rem] text-[var(--text-primary)] break-words"
              >
                {voice.transcript ||
                  (voice.language === 'ar-SA'
                    ? t.composer.listeningHintAr
                    : t.composer.listeningHintEn)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={voice.onStopListening}
            className="daab-focus-ring px-3.5 py-2 text-[0.75rem] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {t.composer.doneAndParse}
          </button>
        </div>
      )}

      {(voice.transcribing || parsing) && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--accent)]/40 flex items-center gap-2.5 text-[0.875rem] text-[var(--accent-text)]"
        >
          <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
          <span>{voice.transcribing ? t.composer.transcribing : t.composer.parsing}</span>
        </div>
      )}

      {parsedDrafts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[0.75rem] font-semibold text-[var(--text-primary)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t.composer.parsedCount(parsedDrafts.length)}</span>
            </div>
            <button
              type="button"
              onClick={onDiscardAllDrafts}
              className="daab-focus-ring px-3 py-1.5 text-[0.75rem] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg min-h-[44px]"
            >
              {t.composer.discardAll}
            </button>
          </div>

          <ul className="space-y-2">
            {parsedDrafts.map((draft, idx) => {
              const dateLabel = formatDueDateLabel(draft.dueDate, todayIso, lang, calendarType);
              const timeLabel = formatDueTimeLabel(draft.dueTime, lang, clockFormat);

              return (
                <li
                  key={`${idx}-${draft.category}`}
                  className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="auto"
                      value={draft.title}
                      maxLength={TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
                      onChange={(e) => onUpdateDraft(idx, { title: e.target.value })}
                      aria-label={t.composer.parsedTitleAria(idx + 1)}
                      className="daab-focus-ring flex-1 min-w-0 px-2.5 py-1.5 text-[1rem] sm:text-[0.875rem] font-medium text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
                    />
                    <button
                      type="button"
                      onClick={() => onRemoveDraft(idx)}
                      aria-label={t.composer.removeDraftAria(draft.title)}
                      className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
                    <button
                      type="button"
                      onClick={() => onCycleDraftCategory(idx)}
                      title={t.composer.cycleCategoryTitle}
                      className="daab-focus-ring px-3 py-1.5 rounded-md text-[0.75rem] font-medium bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] min-h-[44px]"
                    >
                      {t.categories[draft.category]}
                    </button>
                    <span className={`font-medium ${PRIORITY_CLASS[draft.priority]}`}>
                      {t.priorities[draft.priority]}
                    </span>
                    {(dateLabel || timeLabel) && (
                      <>
                        <span aria-hidden="true" className="text-[var(--text-muted)]">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--text-muted)]">
                          {dateLabel && (
                            <>
                              <Calendar className="w-3 h-3" aria-hidden="true" />
                              <span>{dateLabel}</span>
                            </>
                          )}
                          {dateLabel && timeLabel && <span aria-hidden="true">·</span>}
                          {timeLabel && (
                            <>
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              <span>{timeLabel}</span>
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveParsedBatch}
              disabled={savingBatch}
              className="daab-focus-ring inline-flex items-center gap-2 px-4 py-2 text-[0.75rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl disabled:opacity-60 min-h-[44px] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {savingBatch
                  ? t.composer.addingTask
                  : t.composer.addBatchBtn(parsedDrafts.length)}
              </span>
            </button>
          </div>
        </div>
      )}

      {(validationError || parseError || voice.error || title.length >= 150) && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[0.75rem]">
          {validationError || parseError || voice.error ? (
            <span role="alert" className="text-red-600 dark:text-red-400 font-medium">
              {validationError || parseError || voice.error}
            </span>
          ) : (
            <span />
          )}
          {title.length >= 150 && (
            <span className="font-mono tabular-nums text-[var(--text-muted)]">
              {title.length}/{TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
