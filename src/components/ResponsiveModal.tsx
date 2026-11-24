import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  const [dragOffsetY, setDragOffsetY] = useState(0);

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
      dragStartYRef.current = null;
      return;
    }

    const focusTimer = window.setTimeout(() => {
      panelRef.current?.focus({ preventScroll: true });
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabled) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, disabled, onClose]);

  if (!open) {
    return null;
  }

  const handlePointerDown = (clientY: number) => {
    if (disabled) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 600) return;
    dragStartYRef.current = clientY;
  };

  const handlePointerMove = (clientY: number) => {
    if (dragStartYRef.current === null || disabled) return;
    const delta = Math.max(0, clientY - dragStartYRef.current);
    setDragOffsetY(delta);
  };

  const handlePointerEnd = () => {
    if (dragStartYRef.current === null) return;
    const shouldDismiss = dragOffsetY > 84 && !disabled;
    dragStartYRef.current = null;
    setDragOffsetY(0);
    if (shouldDismiss) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end min-[600px]:items-center justify-center p-0 min-[600px]:p-4 min-[600px]:pt-[max(1rem,env(safe-area-inset-top))] min-[600px]:pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div
        className="fixed inset-0 bg-slate-950/75"
        onClick={() => {
          if (!disabled) onClose();
        }}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' }
            : undefined
        }
        className={`daab-sheet-panel relative z-10 w-full ${maxWidthClass} bg-[var(--bg-surface)] border-t min-[600px]:border border-[var(--border-subtle)] rounded-t-2xl min-[600px]:rounded-2xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col pb-[env(safe-area-inset-bottom)] min-[600px]:pb-0 focus:outline-none`}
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
            onClick={onClose}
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
