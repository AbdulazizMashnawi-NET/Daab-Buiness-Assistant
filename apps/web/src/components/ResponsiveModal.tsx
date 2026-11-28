import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ResponsiveModalProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  closeAriaLabel: string;
  icon?: ReactNode;
  disabled?: boolean;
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
  disabled = false,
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
    if (disabled || isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    closingTimerRef.current = window.setTimeout(() => {
      isClosingRef.current = false;
      mountedRef.current = false;
      setMounted(false);
      setIsClosing(false);
      onClose();
    }, 250); // covers the longest exit (--dur-exit-slow)
  }, [disabled, onClose]);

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
      panelRef.current?.focus({ preventScroll: true });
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
    const shouldDismiss = (dragOffsetY > 84 || velocityRef.current > 0.5) && !disabled;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end min-[600px]:items-center justify-center p-0 min-[600px]:p-4 min-[600px]:pt-[max(1rem,env(safe-area-inset-top))] min-[600px]:pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div
        className={`fixed inset-0 bg-slate-950/75 ${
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
        className={`relative z-10 w-full ${maxWidthClass} bg-[var(--bg-surface)] border-t min-[600px]:border border-[var(--border-subtle)] rounded-t-2xl min-[600px]:rounded-2xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col pb-[env(safe-area-inset-bottom)] min-[600px]:pb-0 focus:outline-none ${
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

        <div
          className="px-5 min-[600px]:px-6 py-3.5 min-[600px]:py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0"
          onTouchStart={(e) => handlePointerDown(e.touches[0].clientY)}
          onTouchMove={(e) => handlePointerMove(e.touches[0].clientY)}
          onTouchEnd={handlePointerEnd}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {icon}
            <h2
              id={titleId}
              className="text-base font-semibold text-[var(--text-primary)] truncate"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleRequestClose}
            disabled={disabled}
            aria-label={closeAriaLabel}
            className="daab-focus-ring min-w-[44px] min-h-[44px] -me-2 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors motion-reduce:transition-none"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 min-[600px]:px-6 py-5 overflow-y-auto flex-1">
          {children}
        </div>
      </div>
    </div>
  );
}
