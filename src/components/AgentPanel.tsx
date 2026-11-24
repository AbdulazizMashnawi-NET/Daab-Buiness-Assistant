import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export type AgentState = 'idle' | 'working' | 'review' | 'done' | 'error';

export type AgentStepStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'needs_approval'
  | 'failed';

export interface AgentPlanStep {
  id: string;
  label: string;
  status: AgentStepStatus;
}

export type AgentChangeOperation = 'add' | 'update' | 'complete' | 'delete';

export interface AgentProposedChange {
  id: string;
  operation: AgentChangeOperation;
  title: string;
  before?: string;
  after?: string;
  selected?: boolean;
}

export interface AgentPanelProps {
  open: boolean;
  id?: string;
  state: AgentState;
  command: string;
  steps: AgentPlanStep[];
  changes: AgentProposedChange[];
  appliedCount?: number;
  errorMessage?: string;
  onSubmit?: (command: string) => void;
  onStop?: () => void;
  onApply?: (selectedIds: string[]) => void;
  onCancel?: () => void;
  onUndo?: () => void;
  onClose?: () => void;
  onMicClick?: () => void;
  onRetry?: () => void;
  onNewRequest?: () => void;
  onReturnFocus?: () => void;
  onDevStateChange?: (state: AgentState) => void;
}

const CHANGE_GROUP_ORDER: AgentChangeOperation[] = [
  'add',
  'update',
  'complete',
  'delete',
];

const DEV_STATES: AgentState[] = ['idle', 'working', 'review', 'done', 'error'];

const defaultOnSubmit = (_command: string) => {
  // TODO: Connect Daoub command submission to the agent runner.
};

const defaultOnStop = () => {
  // TODO: Connect Daoub stop action to abort the active run.
};

const defaultOnApply = (_selectedIds: string[]) => {
  // TODO: Connect Daoub apply action to commit approved task changes.
};

const defaultOnCancel = () => {
  // TODO: Connect Daoub cancel action to discard proposed changes.
};

const defaultOnUndo = () => {
  // TODO: Connect Daoub undo action to revert applied changes.
};

const defaultOnClose = () => {
  // TODO: Connect Daoub close handler.
};

const defaultOnMicClick = () => {
  // TODO: Connect Daoub command mic input.
};

const defaultOnRetry = () => {
  // TODO: Connect Daoub retry handler.
};

const defaultOnNewRequest = () => {
  // TODO: Connect Daoub new request handler.
};

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  const candidates = container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  );
  return Array.from(candidates).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
}

export function AgentPanel({
  open,
  id,
  state,
  command,
  steps,
  changes,
  appliedCount,
  errorMessage,
  onSubmit = defaultOnSubmit,
  onStop = defaultOnStop,
  onApply = defaultOnApply,
  onCancel = defaultOnCancel,
  onUndo = defaultOnUndo,
  onClose = defaultOnClose,
  onMicClick = defaultOnMicClick,
  onRetry = defaultOnRetry,
  onNewRequest = defaultOnNewRequest,
  onReturnFocus,
  onDevStateChange,
}: AgentPanelProps) {
  const { isRtl, t } = useLanguage();
  const titleId = useId();
  const commandInputId = useId();
  const runHintId = useId();

  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const lastYRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const closingTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);

  const [draftCommand, setDraftCommand] = useState(command);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isSnapping, setIsSnapping] = useState(false);
  const [mounted, setMounted] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    changes.filter((change) => change.selected !== false).map((change) => change.id),
  );

  // Refs to avoid stale-closure re-render loops in the open/close effect
  const isClosingRef = useRef(false);
  const mountedRef = useRef(open);

  useEffect(() => {
    setDraftCommand(command);
  }, [command, open]);

  useEffect(() => {
    setSelectedIds(
      changes.filter((change) => change.selected !== false).map((change) => change.id),
    );
  }, [changes]);

  const handleCloseWithFocusReturn = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      isClosingRef.current = false;
      mountedRef.current = false;
      setMounted(false);
      setIsClosing(false);
      onClose();
    }, 200);
  }, [onClose]);

  useEffect(() => {
    if (open) {
      if (closingTimerRef.current) window.clearTimeout(closingTimerRef.current);
      isClosingRef.current = false;
      mountedRef.current = true;
      setMounted(true);
      setIsClosing(false);
      setDragOffsetY(0);
      setIsSnapping(false);
    } else {
      if (!mountedRef.current || isClosingRef.current) return;
      isClosingRef.current = true;
      setIsClosing(true);
      closingTimerRef.current = window.setTimeout(() => {
        isClosingRef.current = false;
        mountedRef.current = false;
        setMounted(false);
        setIsClosing(false);
      }, 200);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (closingTimerRef.current) window.clearTimeout(closingTimerRef.current);
    };
  }, []);

  // Focus entry on open & focus restoration on close
  useEffect(() => {
    if (!mounted || isClosing) {
      setDragOffsetY(0);
      dragStartYRef.current = null;
      if (wasOpenRef.current && !open) {
        wasOpenRef.current = false;
        onReturnFocus?.();
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const focusTimer = window.setTimeout(() => {
        if (state === 'idle' && textareaRef.current) {
          textareaRef.current.focus({ preventScroll: true });
        } else {
          panelRef.current?.focus({ preventScroll: true });
        }
      }, 0);

      return () => {
        window.clearTimeout(focusTimer);
      };
    }
  }, [mounted, isClosing, open, state, onReturnFocus]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCloseWithFocusReturn();
        return;
      }

      // Focus trap inside mobile bottom sheet (< 600px)
      if (event.key === 'Tab' && window.innerWidth < 600) {
        const focusables = getFocusableElements(panelRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !panelRef.current?.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !panelRef.current?.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, handleCloseWithFocusReturn]);

  const groupedChanges = useMemo(() => {
    const groups: Record<AgentChangeOperation, AgentProposedChange[]> = {
      add: [],
      update: [],
      complete: [],
      delete: [],
    };
    for (const item of changes) {
      groups[item.operation].push(item);
    }
    return groups;
  }, [changes]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const resolvedAppliedCount = appliedCount ?? changes.length;

  const liveAnnouncement = useMemo(() => {
    if (!open) return '';
    switch (state) {
      case 'idle':
        return t.agent.liveAnnouncements.idle;
      case 'working':
        return t.agent.liveAnnouncements.working;
      case 'review':
        return t.agent.liveAnnouncements.review(changes.length);
      case 'done':
        return t.agent.liveAnnouncements.done(resolvedAppliedCount);
      case 'error':
        return t.agent.liveAnnouncements.error;
    }
  }, [open, state, changes.length, resolvedAppliedCount, t.agent.liveAnnouncements]);

  if (!mounted && !open) {
    return null;
  }

  const handlePointerDown = (clientY: number) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 600) return;
    if (isClosing) return;
    dragStartYRef.current = clientY;
    lastYRef.current = clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    setIsSnapping(false);
  };

  const handlePointerMove = (clientY: number) => {
    if (dragStartYRef.current === null || isClosing) return;
    const delta = Math.max(0, clientY - dragStartYRef.current);
    const now = performance.now();
    const dt = now - lastTimeRef.current;
    if (dt > 0) {
      velocityRef.current = (clientY - lastYRef.current) / dt;
      lastYRef.current = clientY;
      lastTimeRef.current = now;
    }
    setDragOffsetY(delta);
  };

  const handlePointerEnd = () => {
    if (dragStartYRef.current === null) return;
    const shouldDismiss = (dragOffsetY > 84 || velocityRef.current > 0.5);
    dragStartYRef.current = null;
    if (shouldDismiss) {
      setDragOffsetY(0);
      setIsSnapping(false);
      handleCloseWithFocusReturn();
    } else {
      setIsSnapping(true);
      setDragOffsetY(0);
    }
  };

  const handleCommandKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      const trimmed = draftCommand.trim();
      if (trimmed) {
        onSubmit(trimmed);
      }
    }
  };

  const handleSubmitCommand = () => {
    const trimmed = draftCommand.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  const handleChipSelect = (exampleText: string) => {
    setDraftCommand(exampleText);
    textareaRef.current?.focus();
  };

  const toggleChangeSelection = (changeId: string) => {
    setSelectedIds((prev) =>
      prev.includes(changeId)
        ? prev.filter((item) => item !== changeId)
        : [...prev, changeId],
    );
  };

  const arrowChar = isRtl ? '←' : '→';

  const renderStepIcon = (status: AgentStepStatus) => {
    switch (status) {
      case 'pending':
        return (
          <span
            aria-hidden="true"
            className="w-3.5 h-3.5 rounded-full border-2 border-[var(--border-strong)] shrink-0"
          />
        );
      case 'running':
        return (
          <Loader2
            aria-hidden="true"
            className="w-4 h-4 animate-spin motion-reduce:animate-none text-[var(--accent-text)] shrink-0"
          />
        );
      case 'done':
        return (
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-full bg-emerald-500 shrink-0"
          />
        );
      case 'needs_approval':
        return (
          <span
            aria-hidden="true"
            className="w-3.5 h-3.5 rounded-full border-2 border-[var(--accent)] ring-2 ring-[var(--accent)]/25 shrink-0"
          />
        );
      case 'failed':
        return (
          <X
            aria-hidden="true"
            className="w-4 h-4 text-rose-500 shrink-0"
          />
        );
    }
  };

  const isExpandedDetent = state === 'working' || state === 'review';
  const mobileDetentClass = isExpandedDetent
    ? 'h-[90dvh] max-h-[90dvh]'
    : 'h-[min(94dvh,max(55dvh,360px))] max-h-[94dvh]';

  const panelStyle =
    dragOffsetY > 0
      ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' }
      : isSnapping
        ? { transform: 'translateY(0)', transition: 'transform 300ms var(--ease-spring)' }
        : undefined;

  return (
    <div
      ref={panelRef}
      id={id}
      tabIndex={-1}
      role="dialog"
      aria-modal={false}
      aria-labelledby={titleId}
      style={panelStyle}
      onTransitionEnd={(e) => {
        if (e.target === panelRef.current && isSnapping) {
          setIsSnapping(false);
        }
      }}
      className={`${
        isClosing ? 'daab-agent-side-out' : 'daab-agent-side-in'
      } fixed bottom-0 inset-x-0 z-40 w-full ${mobileDetentClass} rounded-t-2xl border-t border-[var(--border-subtle)] shadow-[0_-12px_32px_-8px_rgba(2,6,23,0.45)] min-[600px]:inset-auto min-[600px]:top-[4.3125rem] lg:top-0 min-[600px]:bottom-0 min-[600px]:end-0 min-[600px]:w-[400px] min-[600px]:max-w-full min-[600px]:h-auto min-[600px]:max-h-none min-[600px]:rounded-none min-[600px]:border-t-0 min-[600px]:border-s min-[600px]:shadow-2xl bg-[var(--bg-surface)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] min-[600px]:pb-0 transition-[height] duration-200 motion-reduce:transition-none focus:outline-none`}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

        {/* Mobile drag handle */}
        <div
          className="min-[600px]:hidden flex justify-center pt-2.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
          onTouchStart={(e) => handlePointerDown(e.touches[0].clientY)}
          onTouchMove={(e) => handlePointerMove(e.touches[0].clientY)}
          onTouchEnd={handlePointerEnd}
          onPointerDown={(e) => handlePointerDown(e.clientY)}
          onPointerMove={(e) => handlePointerMove(e.clientY)}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          aria-hidden="true"
        >
          <span className="w-10 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Panel header */}
        <div
          className="px-5 py-2.5 min-[600px]:py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0"
          onTouchStart={(e) => handlePointerDown(e.touches[0].clientY)}
          onTouchMove={(e) => handlePointerMove(e.touches[0].clientY)}
          onTouchEnd={handlePointerEnd}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] text-[var(--text-secondary)] flex items-center justify-center shrink-0"
            >
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-[1rem] font-semibold text-[var(--text-primary)] leading-tight truncate"
              >
                {t.agent.name}
              </h2>
              <p className="text-[0.8125rem] text-[var(--text-muted)] truncate">
                {t.agent.subtitle}
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={handleCloseWithFocusReturn}
            aria-label={t.agent.closeAria}
            className="daab-focus-ring min-w-[44px] min-h-[44px] -me-2 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors motion-reduce:transition-none shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 min-[600px]:px-5 min-[600px]:py-5 space-y-3.5 min-[600px]:space-y-5">
          {state === 'idle' && (
            <>
              <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl p-2.5 min-[600px]:p-3 space-y-2.5 min-[600px]:space-y-3 focus-within:border-[var(--accent)] transition-colors motion-reduce:transition-none">
                <label htmlFor={commandInputId} className="sr-only">
                  {t.agent.commandLabel}
                </label>
                <textarea
                  ref={textareaRef}
                  id={commandInputId}
                  rows={2}
                  value={draftCommand}
                  onChange={(e) => setDraftCommand(e.target.value)}
                  onKeyDown={handleCommandKeyDown}
                  placeholder={t.agent.commandPlaceholder}
                  dir="auto"
                  className="daab-focus-ring w-full h-14 min-[600px]:h-20 resize-none bg-transparent text-[1rem] sm:text-[0.9375rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] leading-relaxed rounded-lg px-1 py-0.5 focus:outline-none"
                />

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={onMicClick}
                    aria-label={t.agent.micAria}
                    title={t.agent.micAria}
                    className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors motion-reduce:transition-none shrink-0"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-2.5 min-w-0">
                    {!draftCommand.trim() && (
                      <span
                        id={runHintId}
                        className="text-[0.75rem] text-[var(--text-muted)] truncate"
                      >
                        {t.agent.writeRequestHint}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={handleSubmitCommand}
                      disabled={!draftCommand.trim()}
                      title={!draftCommand.trim() ? t.agent.writeRequestHint : undefined}
                      aria-describedby={!draftCommand.trim() ? runHintId : undefined}
                      className="daab-focus-ring min-h-[44px] px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] disabled:bg-[var(--accent)]/35 disabled:hover:bg-[var(--accent)]/35 disabled:border disabled:border-[var(--accent)]/60 disabled:text-[#7c3d06] dark:disabled:bg-[var(--accent)]/30 dark:disabled:border-[var(--accent)]/65 dark:disabled:text-[#ffe3c2] text-[0.875rem] font-semibold transition-colors motion-reduce:transition-none shrink-0"
                    >
                      {t.agent.runBtn}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                  {t.agent.examplesHeading}
                </p>
                <div className="flex flex-wrap gap-2">
                  {t.agent.examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => handleChipSelect(example)}
                      className="daab-focus-ring min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-start text-[0.8125rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {state === 'working' && (
            <div className="space-y-5">
              <div className="bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] rounded-2xl p-4 space-y-1">
                <p className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                  {t.agent.commandTitleLabel}
                </p>
                <p
                  dir="auto"
                  className="text-[0.9375rem] font-semibold text-[var(--text-primary)] leading-snug break-words"
                >
                  {command}
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                  {t.agent.planHeading}
                </h3>
                <ol className="space-y-2">
                  {steps.map((step, index) => (
                    <li
                      key={step.id}
                      style={{ animationDelay: `${index * 50}ms` }}
                      className="daab-agent-step-in flex items-start gap-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] px-3.5 py-3"
                    >
                      <span className="mt-0.5 flex items-center justify-center w-5 h-5 shrink-0">
                        {renderStepIcon(step.status)}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          dir="auto"
                          className="text-[0.875rem] font-medium text-[var(--text-primary)] leading-snug break-words"
                        >
                          {step.label}
                        </p>
                        <p className="text-[0.75rem] text-[var(--text-muted)]">
                          {t.agent.stepStatusLabels[step.status]}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={onStop}
                  className="daab-focus-ring w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.875rem] font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
                >
                  {t.agent.stopBtn}
                </button>
              </div>
            </div>
          )}

          {state === 'review' && (
            <div className="space-y-5">
              {command && (
                <div className="bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] rounded-2xl p-3.5 space-y-1">
                  <p className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                    {t.agent.commandTitleLabel}
                  </p>
                  <p
                    dir="auto"
                    className="text-[0.875rem] font-semibold text-[var(--text-primary)] leading-snug break-words"
                  >
                    {command}
                  </p>
                </div>
              )}

              <div className="space-y-4">
                <h3 className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                  {t.agent.reviewHeading}
                </h3>

                {CHANGE_GROUP_ORDER.map((operation) => {
                  const groupItems = groupedChanges[operation];
                  if (groupItems.length === 0) return null;
                  const isDeleteGroup = operation === 'delete';

                  return (
                    <section key={operation} className="space-y-2">
                      <h4
                        className={`text-[0.8125rem] font-semibold ${
                          isDeleteGroup
                            ? 'text-rose-500 dark:text-rose-400'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {t.agent.changeGroups[operation]}
                      </h4>

                      <div className="space-y-2">
                        {groupItems.map((change) => {
                          const isSelected = selectedSet.has(change.id);
                          const isDeleteRow = change.operation === 'delete';

                          return (
                            <div
                              key={change.id}
                              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors motion-reduce:transition-none ${
                                isDeleteRow
                                  ? 'bg-rose-500/10 border-rose-500/40'
                                  : 'bg-[var(--bg-input)] border-[var(--border-subtle)]'
                              }`}
                            >
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={isSelected}
                                aria-label={t.agent.selectChangeAria(change.title)}
                                onClick={() => toggleChangeSelection(change.id)}
                                className="daab-focus-ring min-w-[44px] min-h-[44px] -ms-2 -my-1 flex items-center justify-center rounded-lg shrink-0"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors motion-reduce:transition-none ${
                                    isSelected
                                      ? isDeleteRow
                                        ? 'bg-rose-600 border-rose-600'
                                        : 'bg-[var(--accent)] border-[var(--accent)]'
                                      : isDeleteRow
                                        ? 'border-rose-500/70 bg-transparent'
                                        : 'border-[var(--border-strong)] bg-transparent'
                                  }`}
                                >
                                  {isSelected && (
                                    <span
                                      className={`w-2.5 h-2.5 rounded-[2px] ${
                                        isDeleteRow ? 'bg-white' : 'bg-[var(--accent-fg)]'
                                      }`}
                                    />
                                  )}
                                </span>
                              </button>

                              <div className="min-w-0 flex-1 py-0.5 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <p
                                    dir="auto"
                                    className={`text-[0.875rem] font-semibold leading-snug break-words ${
                                      isDeleteRow
                                        ? 'text-rose-700 dark:text-rose-200'
                                        : 'text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {change.title}
                                  </p>

                                  {isDeleteRow && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[0.75rem] font-semibold shrink-0">
                                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                                      <span>{t.agent.deleteFlagLabel}</span>
                                    </span>
                                  )}
                                </div>

                                {(change.before || change.after) && (
                                  <p
                                    className={`text-[0.75rem] leading-relaxed break-words ${
                                      isDeleteRow
                                        ? 'text-rose-600 dark:text-rose-300'
                                        : 'text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {change.before && <span dir="auto">{change.before}</span>}
                                    {change.before && change.after && (
                                      <span aria-hidden="true" className="mx-1.5">
                                        {arrowChar}
                                      </span>
                                    )}
                                    {change.after && (
                                      <span
                                        dir="auto"
                                        className={
                                          isDeleteRow
                                            ? 'font-medium'
                                            : 'text-[var(--text-secondary)] font-medium'
                                        }
                                      >
                                        {change.after}
                                      </span>
                                    )}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {state === 'done' && (
            <div className="daab-agent-done-in bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="relative flex items-center justify-center shrink-0 mt-1.5">
                  <span
                    aria-hidden="true"
                    className="daab-agent-pulse absolute inset-0 w-3 h-3 rounded-full bg-emerald-500/50 pointer-events-none"
                  />
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full bg-emerald-500 shrink-0"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <p className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                    {t.agent.doneHeading}
                  </p>
                  <p className="text-[1rem] font-semibold text-[var(--text-primary)]">
                    {t.agent.doneSummary(resolvedAppliedCount)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onUndo}
                  className="daab-focus-ring inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.875rem] font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>{t.agent.undoBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={onNewRequest}
                  className="daab-focus-ring inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[0.875rem] font-semibold transition-colors motion-reduce:transition-none"
                >
                  {t.agent.newRequestBtn}
                </button>
              </div>
            </div>
          )}

          {state === 'error' && (
            <div className="bg-rose-500/10 border border-rose-500/35 rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle
                  aria-hidden="true"
                  className="w-5 h-5 text-rose-500 shrink-0 mt-0.5"
                />
                <div className="space-y-1 min-w-0">
                  <h3 className="text-[0.9375rem] font-semibold text-rose-700 dark:text-rose-200">
                    {t.agent.errorHeading}
                  </h3>
                  <p
                    dir="auto"
                    className="text-[0.875rem] text-rose-600 dark:text-rose-300 leading-relaxed break-words"
                  >
                    {errorMessage || t.agent.defaultError}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onRetry}
                  className="daab-focus-ring min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[0.875rem] font-semibold transition-colors motion-reduce:transition-none"
                >
                  {t.agent.tryAgainBtn}
                </button>

                <button
                  type="button"
                  onClick={handleCloseWithFocusReturn}
                  className="daab-focus-ring min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.875rem] font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
                >
                  {t.agent.closeBtn}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Review footer */}
        {state === 'review' && (
          <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="daab-focus-ring min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.875rem] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
            >
              {t.agent.cancelBtn}
            </button>

            <button
              type="button"
              onClick={() => onApply(selectedIds)}
              disabled={selectedIds.length === 0}
              className="daab-focus-ring flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] text-[0.875rem] font-semibold transition-colors motion-reduce:transition-none"
            >
              {t.agent.applySelected(selectedIds.length)}
            </button>
          </div>
        )}

        {/* Dev-only state preview bar */}
        {import.meta.env.DEV && !import.meta.env.PROD && onDevStateChange && (
          <div className="px-4 py-2 min-[600px]:px-5 min-[600px]:py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] space-y-1 shrink-0">
            <p className="text-[0.75rem] font-medium text-[var(--text-muted)]">
              {t.agent.devPreviewLabel}
            </p>
            <div className="flex flex-wrap gap-2">
              {DEV_STATES.map((devState) => {
                const active = state === devState;
                return (
                  <button
                    key={devState}
                    type="button"
                    onClick={() => onDevStateChange(devState)}
                    aria-pressed={active}
                    className={`daab-focus-ring min-w-[44px] min-h-[44px] px-3 py-1.5 rounded-lg text-[0.75rem] font-medium border transition-colors motion-reduce:transition-none ${
                      active
                        ? 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] font-semibold'
                        : 'bg-transparent border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t.agent.stateNames[devState]}
                  </button>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
}
