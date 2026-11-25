import { AlertTriangle } from 'lucide-react';
import { ResponsiveModal } from './ResponsiveModal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  closeAriaLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  closeAriaLabel,
  destructive = true,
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
      maxWidthClass="max-w-md"
      icon={
        <AlertTriangle
          className={`w-5 h-5 shrink-0 ${
            destructive ? 'text-red-500 dark:text-red-400' : 'text-[var(--accent-text)]'
          }`}
          aria-hidden="true"
        />
      }
    >
      <div className="space-y-5">
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{body}</p>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="daab-focus-ring px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-xl hover:bg-[var(--bg-surface-hover)] min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`daab-focus-ring px-4 py-2.5 text-sm font-semibold rounded-xl min-h-[44px] whitespace-nowrap transition-colors motion-reduce:transition-none ${
              destructive
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
