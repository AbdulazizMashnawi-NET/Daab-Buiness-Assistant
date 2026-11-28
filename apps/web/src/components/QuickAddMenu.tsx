import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { FileSpreadsheet, FileText, ListTodo, Plus, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { IconDauob } from '../ui';
import { ResponsiveModal } from './ResponsiveModal';

export type QuickAddKind = 'task' | 'contract' | 'invoice' | 'import';

interface QuickAddMenuProps {
  onSelect: (kind: QuickAddKind) => void;
  /** compact: «إضافة» with a dropdown (Figma 15) · sheet: phone «+» that opens a bottom sheet (M17) */
  variant?: 'compact' | 'sheet';
  className?: string;
}

const CREATE_ITEMS: QuickAddKind[] = ['task', 'contract', 'invoice'];
const ICONS = { task: ListTodo, contract: FileText, invoice: FileSpreadsheet, import: Upload } as const;

/**
 * One "Add" button that behaves the same on every page: it opens a menu asking
 * what to add, with a short description under each option so the choices are clear.
 */
export function QuickAddMenu({ onSelect, variant = 'compact', className = '' }: QuickAddMenuProps) {
  const { t } = useLanguage();
  const copy = t.business;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open || variant === 'sheet') return;
    itemRefs.current[0]?.focus();
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open, variant]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const choose = (kind: QuickAddKind) => {
    setOpen(false);
    onSelect(kind);
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  // One list for both layouts; in the dropdown the rows are menu items driven by the arrow keys.
  const list = (menu: boolean) => (
    <ul role={menu ? 'none' : undefined} className="flex flex-col gap-[var(--space-1)]">
      {[...CREATE_ITEMS, 'import' as const].map((kind, i) => {
        const Icon = ICONS[kind];
        const item = copy.quickAddItems[kind];
        const isImport = kind === 'import';
        const badge = i === 0 ? 'bg-surface-raised text-ink' : isImport ? 'bg-sidebar text-on-dark' : 'bg-surface text-ink';
        return (
          <li key={kind} role={menu ? 'none' : undefined} className={isImport ? 'mt-[var(--space-2)] border-t border-line pt-[var(--space-2)]' : ''}>
            <button
              ref={(el) => {
                if (menu) itemRefs.current[i] = el;
              }}
              type="button"
              role={menu ? 'menuitem' : undefined}
              tabIndex={menu ? -1 : undefined}
              onClick={() => choose(kind)}
              className={`daab-focus-ring flex w-full items-center gap-[var(--space-3)] rounded-field p-[var(--space-3)] text-start hover:bg-surface focus-visible:bg-surface ${i === 0 ? 'bg-surface' : ''}`}
            >
              <span aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-pill ${badge}`}>
                <Icon size={20} strokeWidth={1.6} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[16px] font-semibold text-ink">{item.title}</span>
                <span className="block font-body text-[12px] leading-[1.6] text-ink-muted">{item.desc}</span>
              </span>
              {isImport && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-tint px-[10px] py-1 font-body text-[12px] font-medium text-on-tint">
                  <IconDauob size={14} />
                  {t.ui.nav.dauob}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );

  if (variant === 'sheet') {
    return (
      <div className={`shrink-0 ${className}`}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={copy.quickAdd}
          className="daab-focus-ring flex size-[var(--size-control)] items-center justify-center rounded-pill bg-brand text-on-brand"
        >
          <Plus size={22} aria-hidden="true" />
        </button>
        {createPortal(
          <ResponsiveModal sheet open={open} onClose={() => close(true)} titleId={titleId} title={copy.quickAddTitle} closeAriaLabel={t.privacyModal.closeAria}>
            {list(false)}
          </ResponsiveModal>,
          document.body,
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={copy.quickAddAria}
        className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center gap-[var(--space-2)] whitespace-nowrap rounded-pill bg-brand px-[var(--space-5)] font-body text-[14px] font-medium text-on-brand"
      >
        <Plus
          className={`size-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-45' : ''}`}
          aria-hidden="true"
        />
        <span>{copy.quickAdd}</span>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-labelledby={titleId}
          onKeyDown={onMenuKeyDown}
          className="daab-dialog-in absolute end-0 top-full z-40 mt-[var(--space-2)] w-[min(420px,calc(100vw-2rem))] rounded-card bg-surface-raised p-[var(--space-3)] shadow-xl ring-1 ring-line"
        >
          <p id={titleId} className="px-[var(--space-3)] pb-[var(--space-2)] pt-[var(--space-1)] font-body text-[13px] text-ink-muted">
            {copy.quickAddTitle}
          </p>
          {list(true)}
        </div>
      )}
    </div>
  );
}
