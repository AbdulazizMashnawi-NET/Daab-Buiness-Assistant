// Confirmation dialog (Figma 16a / 16b; bottom sheet on phones, M18a / M18b).
// Destructive actions are red with a warning badge; others are dark with a tint badge.
import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { ResponsiveModal } from './ResponsiveModal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  closeAriaLabel: string;
  destructive?: boolean;
  /** Replaces the warning triangle in the badge (26px). */
  icon?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

const ACTION =
  'daab-focus-ring flex min-h-[52px] items-center justify-center rounded-pill border px-6 py-2 text-center font-body text-[1rem] font-medium transition-opacity hover:opacity-85 motion-reduce:transition-none min-[600px]:min-h-[48px] min-[600px]:flex-1 min-[600px]:text-[0.9375rem]';

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  closeAriaLabel,
  destructive = true,
  icon,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <ResponsiveModal
      open={open}
      onClose={onCancel}
      titleId="confirm-dialog-title"
      title={title}
      closeAriaLabel={closeAriaLabel}
      maxWidthClass="max-w-[480px]"
      confirm
      icon={
        <span
          aria-hidden="true"
          className={`flex size-[52px] items-center justify-center rounded-pill ${destructive ? 'bg-danger-bg text-danger' : 'bg-tint text-brand-text'}`}
        >
          {icon ?? <AlertTriangle size={26} />}
        </span>
      }
    >
      <p className="font-body text-[1rem] leading-[1.7] text-ink-muted">{body}</p>

      <div className="flex flex-col gap-2.5 pt-7 min-[600px]:flex-row">
        <button
          type="button"
          onClick={onConfirm}
          className={`${ACTION} ${destructive ? 'border-danger bg-danger text-surface-raised' : 'border-transparent bg-sidebar text-on-dark dark:border-line'}`}
        >
          {confirmLabel}
        </button>
        <button type="button" onClick={onCancel} className={`${ACTION} border-ink text-ink`}>
          {cancelLabel}
        </button>
      </div>
    </ResponsiveModal>
  );
}
