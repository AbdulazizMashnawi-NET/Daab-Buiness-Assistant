import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ResponsiveModalProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  closeAriaLabel: string;
  icon?: ReactNode;
  /** Small label above the title. Setting it gives the long-read document layout (Figma 16c / 16d). */
  eyebrow?: string;
  /** Short confirmation (Figma 16a / 16b, M18a / M18b): icon badge and close, then the title. */
  confirm?: boolean;
  /** Figma bottom sheet (M17): large title on the raised surface, no divider. */
  sheet?: boolean;
  /** A sheet of actions with no visible header (M07c); the title only names the dialog. */
  bare?: boolean;
  disabled?: boolean;
  /** A question that must be answered by its own buttons: no close button, Escape, backdrop or drag. */
  locked?: boolean;
  maxWidthClass?: string;
  children: ReactNode;
}

export function ResponsiveModal({
  open,
  onClose,
  titleId,
  title,
  closeAriaLabel,
  icon,
  eyebrow,
  confirm = false,
  sheet = false,
  bare = false,
  disabled = false,
  locked = false,
  maxWidthClass = 'max-w-lg',
  children,
}: ResponsiveModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const lastYRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const closingTimerRef = useRef<number | null>(null);

  const [mounted, setMounted] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isSnapping, setIsSnapping] = useState(false);

  // Use refs to avoid stale-closure loops in the close effect
  const isClosingRef = useRef(false);
  const mountedRef = useRef(open);

  const handleRequestClose = useCallback(() => {
    if (disabled || locked || isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      isClosingRef.current = false;
      mountedRef.current = false;
      setMounted(false);
      setIsClosing(false);
      onClose();
    }, 250); // covers the longest exit (--dur-exit-slow)
  }, [disabled, locked, onClose]);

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
      }, 250); // covers the longest exit (--dur-exit-slow)
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (closingTimerRef.current) window.clearTimeout(closingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mounted || isClosing) return;

    const focusTimer = window.setTimeout(() => {
      // This effect re-runs when the parent re-renders; never pull focus out of a field in use.
      if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus({ preventScroll: true });
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabled) {
        handleRequestClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mounted, isClosing, disabled, handleRequestClose]);

  if (!mounted && !open) {
    return null;
  }

  const handlePointerDown = (clientY: number) => {
    if (disabled || isClosing) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 600) return;
    dragStartYRef.current = clientY;
    lastYRef.current = clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    setIsSnapping(false);
  };

  const handlePointerMove = (clientY: number) => {
    if (dragStartYRef.current === null || disabled || isClosing) return;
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
    const shouldDismiss = (dragOffsetY > 84 || velocityRef.current > 0.5) && !disabled && !locked;
    dragStartYRef.current = null;
    if (shouldDismiss) {
      setDragOffsetY(0);
      setIsSnapping(false);
      handleRequestClose();
    } else {
      setIsSnapping(true);
      setDragOffsetY(0);
    }
  };

  const panelStyle = dragOffsetY > 0
    ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' }
    : isSnapping
      ? { transform: 'translateY(0)', transition: 'transform var(--dur-base) var(--ease-out)' }
      : undefined;

  const isDocument = Boolean(eyebrow);
  // Document and confirmation layouts share the Figma surface, scrim and round close button.
  const isFigma = isDocument || confirm || sheet;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end min-[600px]:items-center justify-center p-0 min-[600px]:p-4 min-[600px]:pt-[max(1rem,env(safe-area-inset-top))] min-[600px]:pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div
        className={`fixed inset-0 ${isFigma ? 'bg-[color-mix(in_srgb,var(--sidebar)_60%,transparent)]' : 'bg-slate-950/75'} ${
          isClosing ? 'daab-scrim-out' : 'daab-scrim-in'
        }`}
        onClick={handleRequestClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={panelStyle}
        onTransitionEnd={(e) => {
          if (e.target === panelRef.current && isSnapping) {
            setIsSnapping(false);
          }
        }}
        className={`relative z-10 w-full ${maxWidthClass} ${isFigma ? 'bg-surface-raised rounded-t-[28px] min-[600px]:rounded-[24px]' : 'bg-[var(--bg-surface)] rounded-t-2xl min-[600px]:rounded-2xl'} border-t min-[600px]:border ${confirm || sheet ? 'border-transparent dark:border-line' : 'border-[var(--border-subtle)]'} overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col pb-[env(safe-area-inset-bottom)] min-[600px]:pb-0 focus:outline-none ${
          isClosing ? 'daab-sheet-panel-out' : 'daab-sheet-panel'
        }`}
      >
        <div
          className="min-[600px]:hidden flex justify-center pt-2.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing"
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

        {bare && <h2 id={titleId} className="sr-only">{title}</h2>}
        {!bare && <div
          className={`flex justify-between gap-4 shrink-0 ${
            sheet
              ? 'items-center px-6 pt-3 pb-1'
              : confirm
              ? 'items-start px-6 min-[600px]:px-7 pt-3 min-[600px]:pt-7'
              : isDocument
              ? 'items-start px-5 min-[600px]:px-10 pt-3 pb-3 min-[600px]:pt-9 min-[600px]:pb-2'
              : 'items-center px-5 min-[600px]:px-6 py-3.5 min-[600px]:py-4 border-b border-[var(--border-subtle)]'
          }`}
          onTouchStart={(e) => handlePointerDown(e.touches[0].clientY)}
          onTouchMove={(e) => handlePointerMove(e.touches[0].clientY)}
          onTouchEnd={handlePointerEnd}
        >
          {sheet ? (
            <h2 id={titleId} className="min-w-0 font-display text-[1.375rem] font-bold leading-[1.5] text-ink">
              {title}
            </h2>
          ) : confirm ? (
            <span className="flex shrink-0">{icon}</span>
          ) : isDocument ? (
            <div className="min-w-0 flex flex-col gap-2 min-[600px]:gap-2.5">
              <p className="flex items-center gap-1.5 min-[600px]:gap-2 font-mono text-[0.75rem] min-[600px]:text-[0.8125rem] font-medium text-brand-text">
                {icon}
                {eyebrow}
              </p>
              <h2 id={titleId} className="font-display text-[1.75rem] min-[600px]:text-[2.125rem] font-bold leading-tight text-ink">
                {title}
              </h2>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              {icon}
              <h2
                id={titleId}
                className="text-base font-semibold text-[var(--text-primary)] truncate"
              >
                {title}
              </h2>
            </div>
          )}

          {!locked && <button
            type="button"
            onClick={handleRequestClose}
            disabled={disabled}
            aria-label={closeAriaLabel}
            className={`daab-focus-ring min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center transition-colors motion-reduce:transition-none ${
              isFigma
                ? 'rounded-full bg-surface text-ink hover:text-brand-text'
                : '-me-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>}
        </div>}

        <div className={`overflow-y-auto flex-1 ${sheet ? 'px-5 pt-3 pb-6' : confirm ? 'px-6 min-[600px]:px-7 pt-5 pb-6 min-[600px]:pb-7' : isDocument ? 'px-5 min-[600px]:px-10 pt-1 min-[600px]:pt-2 pb-10' : 'px-5 min-[600px]:px-6 py-5'}`}>
          {confirm && (
            <h2 id={titleId} className="pb-2 font-display text-[1.375rem] font-bold leading-[1.35] text-ink">
              {title}
            </h2>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
