import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Cloud,
  Inbox,
  Info,
  Menu,
  Mic,
  Plus,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import { useTasks } from '../hooks/useTasks';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { parseTasksWithAI } from '../services/taskParser';
import {
  formatDueDateLabel,
  formatDueTimeLabel,
  formatFullLocalizedDate,
  formatLiveClockParts,
  getTodayIsoDate,
  isDueToday,
  TASK_CONSTRAINTS,
  type CategoryFilter,
  type Task,
  type TaskInput,
  type TaskViewFilter,
} from '../types/task';
import {
  getAgentSampleFixtures,
  getInitialDevAgentState,
} from '../fixtures/agentFixtures';
import { AgentButton, isAgentButtonEnabled } from './AgentButton';
import { AgentPanel, type AgentState } from './AgentPanel';
import { AiConsentModal } from './AiConsentModal';
import { BrandLogo } from './BrandLogo';
import { PrivacyAndAccountModal } from './PrivacyAndAccountModal';
import { SettingsModal } from './SettingsModal';
import { SidebarNav } from './SidebarNav';
import { TaskComposer } from './TaskComposer';
import { TaskRow } from './TaskRow';

type PendingAiAction =
  | { type: 'voice' }
  | { type: 'parse'; text: string; onDeclineFallback?: () => void };

export function TaskWorkspace() {
  const { user, isGuest, exitGuestMode } = useFirebase();
  const { lang, t } = useLanguage();
  const {
    calendarType,
    clockFormat,
    showClock,
    showSeconds,
    aiConsent,
    setAiConsent,
  } = usePreferences();
  const {
    tasks,
    loading,
    actionError,
    clearActionError,
    pendingIds,
    counts,
    filterTasks,
    addTask,
    addTasksBatch,
    toggleTask,
    updateTask,
    deleteTask,
    restoreTask,
  } = useTasks();

  const [activeView, setActiveView] = useState<TaskViewFilter>('today');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privacyAccountOpen, setPrivacyAccountOpen] = useState(false);
  const [aiConsentOpen, setAiConsentOpen] = useState(false);
  const [lastDeletedTask, setLastDeletedTask] = useState<Task | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedDrafts, setParsedDrafts] = useState<TaskInput[]>([]);
  const [agentOpen, setAgentOpen] = useState(() => getInitialDevAgentState() !== null);
  const [agentState, setAgentState] = useState<AgentState>(
    () => getInitialDevAgentState() ?? 'idle',
  );

  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileAgentButtonRef = useRef<HTMLButtonElement | null>(null);
  const desktopAgentButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileOpenRef = useRef(false);
  const pendingAiActionRef = useRef<PendingAiAction | null>(null);

  const guestActive = isGuest && !user;
  const agentPanelId = 'daoub-agent-panel';
  const agentFixtures = useMemo(() => getAgentSampleFixtures(lang), [lang]);

  const returnFocusToAgentButton = useCallback(() => {
    const mobileBtn = mobileAgentButtonRef.current;
    const desktopBtn = desktopAgentButtonRef.current;
    if (desktopBtn && desktopBtn.offsetParent !== null) {
      desktopBtn.focus({ preventScroll: true });
      return;
    }
    if (mobileBtn && mobileBtn.offsetParent !== null) {
      mobileBtn.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (wasMobileOpenRef.current && !mobileMenuOpen) {
      menuButtonRef.current?.focus();
    }
    wasMobileOpenRef.current = mobileMenuOpen;
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!lastDeletedTask) {
      return;
    }
    const timer = window.setTimeout(() => {
      setLastDeletedTask(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [lastDeletedTask]);

  const executeSmartParse = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) {
        setParseError(t.composer.emptyParseError);
        return;
      }

      setParsing(true);
      setParseError(null);
      try {
        const extracted = await parseTasksWithAI(cleaned);
        setParsedDrafts(extracted);
      } catch (err) {
        setParseError(
          err instanceof Error ? err.message : t.composer.parseFallbackError
        );
      } finally {
        setParsing(false);
      }
    },
    [t.composer.emptyParseError, t.composer.parseFallbackError]
  );

  const runSmartParse = useCallback(
    async (rawText: string, onDeclineFallback?: () => void) => {
      if (aiConsent !== 'granted') {
        if (aiConsent === 'declined') {
          onDeclineFallback?.();
          return;
        }
        pendingAiActionRef.current = { type: 'parse', text: rawText, onDeclineFallback };
        setAiConsentOpen(true);
        return;
      }
      await executeSmartParse(rawText);
    },
    [aiConsent, executeSmartParse]
  );

  const voice = useVoiceDictation((captured) => {
    void executeSmartParse(captured);
  });

  const handleToggleVoice = () => {
    setParseError(null);
    voice.clearError();
    if (voice.listening) {
      voice.stopListening();
      return;
    }
    if (aiConsent !== 'granted') {
      pendingAiActionRef.current = { type: 'voice' };
      setAiConsentOpen(true);
      return;
    }
    voice.startListening();
  };

  const handleAllowAiConsent = () => {
    setAiConsent('granted');
    setAiConsentOpen(false);
    const pending = pendingAiActionRef.current;
    pendingAiActionRef.current = null;
    if (!pending) return;
    if (pending.type === 'voice') {
      voice.startListening();
    } else if (pending.type === 'parse') {
      void executeSmartParse(pending.text);
    }
  };

  const handleDeclineAiConsent = () => {
    setAiConsent('declined');
    setAiConsentOpen(false);
    const pending = pendingAiActionRef.current;
    pendingAiActionRef.current = null;
    if (pending?.type === 'parse') {
      pending.onDeclineFallback?.();
    }
  };

  const handleOpenComposer = () => {
    setComposerOpen(true);
    window.setTimeout(() => {
      composerInputRef.current?.focus();
    }, 0);
  };

  const handleUpdateDraft = (index: number, patch: Partial<TaskInput>) => {
    setParsedDrafts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const handleCycleDraftCategory = (index: number) => {
    const order = TASK_CONSTRAINTS.CATEGORIES;
    setParsedDrafts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const nextIdx = (order.indexOf(item.category) + 1) % order.length;
        return { ...item, category: order[nextIdx] };
      })
    );
  };

  const handleRemoveDraft = (index: number) => {
    setParsedDrafts((prev) => prev.filter((_, idx) => idx !== index));
  };

  const visibleTasks = filterTasks(activeView, 'all', categoryFilter, searchQuery);
  const hasActiveFilters = categoryFilter !== 'all' || searchQuery.trim().length > 0;
  const emptyState = t.workspace.emptyCopy[activeView];
  const hasAnyTasks = tasks.length > 0;

  const { highPriorityTasks, secondaryTasks } = useMemo(() => {
    if (activeView === 'completed') {
      return { highPriorityTasks: [] as Task[], secondaryTasks: visibleTasks };
    }
    const high: Task[] = [];
    const rest: Task[] = [];
    for (const task of visibleTasks) {
      if (task.priority === 'high') {
        high.push(task);
      } else {
        rest.push(task);
      }
    }
    return { highPriorityTasks: high, secondaryTasks: rest };
  }, [activeView, visibleTasks]);

  const summaryStats = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayDueTasks = tasks.filter(
      (task) =>
        isDueToday(task.dueDate, todayIso) ||
        (task.dueDate !== null && task.dueDate < todayIso)
    );
    const total = todayDueTasks.length > 0 ? todayDueTasks.length : tasks.length;
    const done =
      todayDueTasks.length > 0
        ? todayDueTasks.filter((tItem) => tItem.completed).length
        : counts.completed;
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;

    const nextTask = tasks.find((tItem) => !tItem.completed) ?? null;
    return { total, done, percent, nextTask, todayIso };
  }, [tasks, counts.completed]);

  const resetFilters = () => {
    setCategoryFilter('all');
    setSearchQuery('');
  };

  const handleDeleteWithUndo = async (task: Task) => {
    await deleteTask(task);
    setLastDeletedTask(task);
  };

  const handleUndoDelete = async () => {
    if (!lastDeletedTask || restoring) {
      return;
    }
    setRestoring(true);
    const ok = await restoreTask(lastDeletedTask);
    setRestoring(false);
    if (ok) {
      setLastDeletedTask(null);
    }
  };

  const nextTaskMeta = useMemo(() => {
    const next = summaryStats.nextTask;
    if (!next) return null;
    const timeLabel = formatDueTimeLabel(next.dueTime, lang, clockFormat);
    const dateLabel = formatDueDateLabel(next.dueDate, summaryStats.todayIso, lang, calendarType);
    const parts = [t.categories[next.category], timeLabel || dateLabel].filter(Boolean);
    return parts.join(' · ');
  }, [summaryStats.nextTask, summaryStats.todayIso, lang, t.categories, clockFormat, calendarType]);

  const dateHeader = formatFullLocalizedDate(now, lang, calendarType);
  const liveClock = formatLiveClockParts(now, lang, clockFormat, showSeconds);
  const compactClock = formatLiveClockParts(now, lang, clockFormat, showSeconds);
  const voiceDeclined = aiConsent === 'declined';
  const micLabel = voice.listening
    ? t.composer.stopVoiceInput
    : voiceDeclined
      ? t.composer.voiceDisabledHint
      : t.header.dictateTask;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex transition-colors motion-reduce:transition-none">
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        categoryFilter={categoryFilter}
        onSelectCategory={setCategoryFilter}
        counts={counts}
        mobileOpen={mobileMenuOpen}
        settingsOpen={settingsOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenPrivacyAccount={() => setPrivacyAccountOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="lg:hidden flex items-center justify-between gap-2 px-4 py-2.5 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pt-[max(0.625rem,env(safe-area-inset-top))] border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.header.openMenuAria}
              className="daab-focus-ring w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <BrandLogo size="sm" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <AgentButton
              variant="mobile"
              buttonRef={mobileAgentButtonRef}
              expanded={agentOpen}
              controlsId={agentPanelId}
              onClick={() => setAgentOpen((prev) => !prev)}
            />

            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={parsing || voice.transcribing}
              aria-label={micLabel}
              title={micLabel}
              className={`daab-focus-ring w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors motion-reduce:transition-none shrink-0 ${
                voice.listening
                  ? 'bg-rose-600 border-rose-600 text-white'
                  : voiceDeclined
                    ? 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    : 'bg-[var(--bg-surface-alt)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {voice.listening ? (
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenComposer}
              className="daab-focus-ring hidden min-[600px]:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[0.75rem] font-semibold min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.composer.newTaskBtn}</span>
            </button>
          </div>
        </div>

        <main
          className={`flex-1 px-4 sm:px-8 lg:px-10 py-4 sm:py-8 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] min-[600px]:pb-[max(2rem,env(safe-area-inset-bottom))] transition-[margin] duration-200 motion-reduce:transition-none ${
            isAgentButtonEnabled && agentOpen ? 'min-[600px]:me-[400px]' : ''
          }`}
        >
          <div className="max-w-6xl mx-auto space-y-4 min-[600px]:space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-[1.5rem] sm:text-[1.875rem] font-bold text-[var(--text-primary)] tracking-tight">
                  {t.views[activeView]}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.875rem] text-[var(--text-muted)]">
                  <span>{dateHeader}</span>
                  {showClock && (
                    <span className="xl:hidden inline-flex items-center gap-1.5 font-mono tabular-nums text-[var(--accent-text)]">
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">{compactClock.timeText}</span>
                      {compactClock.period && <span>{compactClock.period}</span>}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[180px]">
                  <Search
                    className="w-4 h-4 text-[var(--text-muted)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.workspace.searchPlaceholder}
                    aria-label={t.workspace.searchAria}
                    className="daab-focus-ring w-full ps-10 pe-11 py-2 text-[1rem] sm:text-[0.875rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl focus:border-[var(--accent)] focus:outline-none min-h-[44px]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t.workspace.clearSearchAria}
                      className="daab-focus-ring absolute end-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="hidden lg:block relative shrink-0">
                  {voice.listening && (
                    <span
                      aria-hidden="true"
                      className="mic-pulse-ring absolute inset-0 rounded-xl bg-rose-500/40 pointer-events-none"
                    />
                  )}
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    disabled={parsing || voice.transcribing}
                    aria-label={micLabel}
                    title={micLabel}
                    className={`daab-focus-ring relative z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors motion-reduce:transition-none ${
                      voice.listening
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : voiceDeclined
                          ? 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {voice.listening ? (
                      <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <AgentButton
                  variant="desktop"
                  buttonRef={desktopAgentButtonRef}
                  expanded={agentOpen}
                  controlsId={agentPanelId}
                  onClick={() => setAgentOpen((prev) => !prev)}
                />

                <button
                  type="button"
                  onClick={handleOpenComposer}
                  className="daab-focus-ring hidden lg:inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[0.875rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl transition-colors motion-reduce:transition-none whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  <span>{t.composer.newTaskBtn}</span>
                </button>
              </div>
            </header>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 min-[600px]:gap-6 items-start">
              <div className="xl:col-span-8 space-y-4 min-[600px]:space-y-5">
                <TaskComposer
                  open={composerOpen}
                  onClose={() => setComposerOpen(false)}
                  onAddTask={addTask}
                  onAddTasksBatch={addTasksBatch}
                  inputRef={composerInputRef}
                  defaultDueDate={activeView === 'today' ? getTodayIsoDate() : null}
                  voice={{
                    supported: voice.supported,
                    language: voice.language,
                    mode: voice.mode,
                    listening: voice.listening,
                    transcribing: voice.transcribing,
                    transcript: voice.transcript,
                    error: voice.error,
                    onToggleVoice: handleToggleVoice,
                    onStopListening: voice.stopListening,
                  }}
                  parsing={parsing}
                  parseError={parseError}
                  parsedDrafts={parsedDrafts}
                  onSmartParse={runSmartParse}
                  onUpdateDraft={handleUpdateDraft}
                  onCycleDraftCategory={handleCycleDraftCategory}
                  onRemoveDraft={handleRemoveDraft}
                  onDiscardAllDrafts={() => setParsedDrafts([])}
                  onClearParseError={() => setParseError(null)}
                />

                {actionError && (
                  <div
                    role="alert"
                    className="px-4 py-3 text-[0.875rem] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 rounded-xl flex items-center justify-between gap-4"
                  >
                    <span>{actionError}</span>
                    <button
                      type="button"
                      onClick={clearActionError}
                      className="daab-focus-ring px-3 py-1.5 text-[0.75rem] font-medium underline shrink-0 min-h-[44px]"
                    >
                      {t.workspace.dismiss}
                    </button>
                  </div>
                )}

                {lastDeletedTask && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="px-4 py-2.5 text-[0.875rem] text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-4"
                  >
                    <span className="truncate">
                      {t.workspace.deletedPrefix}{' '}
                      <span className="font-medium">&ldquo;{lastDeletedTask.title}&rdquo;</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleUndoDelete}
                        disabled={restoring}
                        className="daab-focus-ring inline-flex items-center gap-1.5 px-3 py-1.5 text-[0.75rem] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)]/10 rounded-lg min-h-[44px] whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" />
                        <span>{restoring ? t.workspace.restoring : t.workspace.undo}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLastDeletedTask(null)}
                        aria-label={t.workspace.dismissUndoAria}
                        className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {hasActiveFilters && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="daab-focus-ring px-3 py-1.5 text-[0.75rem] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0 min-h-[44px]"
                    >
                      {t.workspace.clearFilters}
                    </button>
                  </div>
                )}

                {loading ? (
                  <div
                    className="space-y-2.5"
                    aria-busy="true"
                    aria-label={t.workspace.loadingTasksAria}
                  >
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="px-4 py-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center gap-3.5 animate-pulse motion-reduce:animate-none"
                      >
                        <div className="w-5 h-5 rounded-full bg-[var(--bg-surface-alt)] shrink-0" />
                        <div className="flex-1 h-4 bg-[var(--bg-surface-alt)] rounded w-2/3" />
                        <div className="w-16 h-5 bg-[var(--bg-surface-alt)] rounded" />
                      </div>
                    ))}
                  </div>
                ) : visibleTasks.length === 0 ? (
                  <div className="px-4 py-5 min-[600px]:px-6 min-[600px]:py-14 text-center rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                    <div className="w-9 h-9 min-[600px]:w-11 min-[600px]:h-11 mx-auto rounded-xl bg-[var(--bg-surface-alt)] flex items-center justify-center text-[var(--accent-text)]">
                      <Inbox className="w-4 h-4 min-[600px]:w-5 min-[600px]:h-5" aria-hidden="true" />
                    </div>
                    <h2 className="mt-2.5 min-[600px]:mt-4 text-[1rem] font-semibold text-[var(--text-primary)]">
                      {hasActiveFilters ? t.workspace.noMatchingTitle : emptyState.title}
                    </h2>
                    <p className="mt-1 min-[600px]:mt-1.5 text-[0.875rem] text-[var(--text-muted)] max-w-md mx-auto">
                      {hasActiveFilters ? t.workspace.noMatchingBody : emptyState.body}
                    </p>
                    <div
                      className={
                        hasActiveFilters
                          ? 'mt-4 min-[600px]:mt-5 flex justify-center'
                          : 'hidden min-[600px]:flex mt-5 justify-center'
                      }
                    >
                      {hasActiveFilters ? (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="daab-focus-ring px-4 py-2 text-[0.875rem] font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-xl whitespace-nowrap min-h-[44px]"
                        >
                          {t.workspace.resetFilters}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenComposer}
                          className="daab-focus-ring inline-flex items-center gap-2 px-4 py-2 text-[0.875rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl whitespace-nowrap min-h-[44px] transition-colors motion-reduce:transition-none"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>{t.workspace.createTask}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {highPriorityTasks.length > 0 && (
                      <section aria-label={t.workspace.highPrioritySection} className="space-y-2.5">
                        <h2 className="text-[0.75rem] font-semibold text-[var(--text-muted)] px-1">
                          {t.workspace.highPrioritySection}
                        </h2>
                        <ul className="space-y-2.5">
                          {highPriorityTasks.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              pending={Boolean(pendingIds[task.id])}
                              onToggle={toggleTask}
                              onUpdate={updateTask}
                              onDelete={handleDeleteWithUndo}
                            />
                          ))}
                        </ul>
                      </section>
                    )}

                    {secondaryTasks.length > 0 && (
                      <section
                        aria-label={
                          activeView === 'today'
                            ? t.workspace.laterTodaySection
                            : t.workspace.otherTasksSection
                        }
                        className="space-y-2.5"
                      >
                        {activeView !== 'completed' && (
                          <h2 className="text-[0.75rem] font-semibold text-[var(--text-muted)] px-1">
                            {activeView === 'today'
                              ? t.workspace.laterTodaySection
                              : t.workspace.otherTasksSection}
                          </h2>
                        )}
                        <ul className="space-y-2.5">
                          {secondaryTasks.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              pending={Boolean(pendingIds[task.id])}
                              onToggle={toggleTask}
                              onUpdate={updateTask}
                              onDelete={handleDeleteWithUndo}
                            />
                          ))}
                        </ul>
                      </section>
                    )}
                  </div>
                )}
              </div>

              <aside className="xl:col-span-4 space-y-4">
                {showClock && (
                  <div className="hidden min-[600px]:block bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-2">
                    <span className="inline-flex items-center gap-2 text-[0.75rem] font-medium text-[var(--text-muted)]">
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>{t.workspace.clockHeading}</span>
                    </span>

                    <div className="flex items-baseline gap-2">
                      <time
                        dateTime={now.toISOString()}
                        dir="ltr"
                        className="font-mono text-[1.25rem] sm:text-[1.375rem] font-bold tabular-nums tracking-tight text-[var(--text-primary)]"
                      >
                        {liveClock.timeText}
                      </time>
                      {liveClock.period && (
                        <span className="text-[0.8125rem] font-semibold text-[var(--accent-text)]">
                          {liveClock.period}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {hasAnyTasks && (
                  <>
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[0.875rem] font-semibold text-[var(--text-primary)]">
                          {t.workspace.progressSummary(summaryStats.done, summaryStats.total)}
                        </span>
                        <span className="font-mono text-[0.875rem] font-semibold tabular-nums text-[var(--accent-text)]">
                          {summaryStats.percent}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={summaryStats.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 w-full rounded-full bg-[var(--track-bg)] overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300 motion-reduce:transition-none"
                          style={{ width: `${summaryStats.percent}%` }}
                        />
                      </div>
                    </div>

                    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-2">
                      <h2 className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                        {t.workspace.nextTaskHeading}
                      </h2>
                      {summaryStats.nextTask ? (
                        <>
                          <p
                            dir="auto"
                            className="text-[1.125rem] font-bold text-[var(--text-primary)] leading-snug break-words"
                          >
                            {summaryStats.nextTask.title}
                          </p>
                          {nextTaskMeta && (
                            <p className="text-[0.75rem] font-mono tabular-nums text-[var(--text-muted)]">
                              {nextTaskMeta}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-[0.875rem] font-medium text-[var(--text-muted)]">
                          {t.workspace.noNextTask}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {guestActive ? (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 min-[600px]:p-5 space-y-2.5 min-[600px]:space-y-3">
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="w-7 h-7 rounded-lg bg-[var(--bg-surface-alt)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                      >
                        <Info className="w-4 h-4" />
                      </span>
                      <p className="text-[0.875rem] font-medium text-[var(--text-secondary)] leading-relaxed">
                        {t.workspace.guestNotice}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={exitGuestMode}
                      className="daab-focus-ring w-full px-3.5 py-2 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.8125rem] font-semibold text-[var(--accent-text)] transition-colors motion-reduce:transition-none min-h-[44px]"
                    >
                      {t.workspace.signInToSync}
                    </button>
                  </div>
                ) : (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-lg bg-[var(--bg-surface-alt)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                    >
                      <Cloud className="w-4 h-4" />
                    </span>
                    <span className="text-[0.875rem] font-medium text-[var(--text-secondary)]">
                      {t.workspace.syncedDevices}
                    </span>
                  </div>
                )}
              </aside>
            </div>
          </div>
        </main>
      </div>

      {!composerOpen && !agentOpen && (
        <button
          type="button"
          onClick={handleOpenComposer}
          aria-label={t.composer.newTaskBtn}
          className="daab-focus-ring min-[600px]:hidden fixed bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] [inset-inline-end:max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] z-30 inline-flex items-center justify-center gap-2 h-14 px-5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[0.9375rem] font-semibold shadow-lg transition-colors motion-reduce:transition-none whitespace-nowrap"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
          <span>{t.composer.newTaskBtn}</span>
        </button>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenPrivacyAccount={() => setPrivacyAccountOpen(true)}
      />

      <PrivacyAndAccountModal
        open={privacyAccountOpen}
        mode="account"
        onClose={() => setPrivacyAccountOpen(false)}
      />

      <AiConsentModal
        open={aiConsentOpen}
        onAllow={handleAllowAiConsent}
        onDecline={handleDeclineAiConsent}
      />

      {isAgentButtonEnabled && (
        <AgentPanel
          id={agentPanelId}
          open={agentOpen}
          state={agentState}
          command={agentState === 'idle' ? '' : agentFixtures.command}
          steps={agentFixtures.steps}
          changes={agentFixtures.changes}
          appliedCount={agentFixtures.appliedCount}
          errorMessage={agentFixtures.errorMessage}
          onClose={() => setAgentOpen(false)}
          onReturnFocus={returnFocusToAgentButton}
          onDevStateChange={import.meta.env.DEV && !import.meta.env.PROD ? setAgentState : undefined}
        />
      )}
    </div>
  );
}
