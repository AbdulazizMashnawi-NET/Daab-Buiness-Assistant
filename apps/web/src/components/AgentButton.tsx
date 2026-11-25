import type { RefObject } from 'react';
import { Sparkles } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export const isAgentButtonEnabled =
  import.meta.env.VITE_ENABLE_AGENT !== undefined
    ? import.meta.env.VITE_ENABLE_AGENT === 'true'
    : import.meta.env.DEV;

interface AgentButtonProps {
  onClick?: () => void;
  expanded?: boolean;
  controlsId?: string;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  variant?: 'desktop' | 'mobile';
  className?: string;
}

const defaultOnClick = () => {
  // TODO: Wire AgentButton to the agent logic.
};

export function AgentButton({
  onClick = defaultOnClick,
  expanded = false,
  controlsId,
  buttonRef,
  variant = 'desktop',
  className = '',
}: AgentButtonProps) {
  const { t } = useLanguage();

  if (!isAgentButtonEnabled) {
    return null;
  }

  const displayClass = variant === 'desktop' ? 'hidden lg:inline-flex' : 'inline-flex';

  const surfaceClass =
    variant === 'mobile'
      ? expanded
        ? 'bg-[var(--bg-surface-hover)] border-[var(--accent)] text-[var(--accent-text)]'
        : 'bg-[var(--bg-surface-alt)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
      : expanded
        ? 'bg-[var(--bg-surface-hover)] border-[var(--accent)] text-[var(--accent-text)]'
        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]';

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={t.agent.name}
      title={t.agent.name}
      aria-expanded={expanded}
      aria-controls={controlsId}
      className={`daab-focus-ring min-w-[44px] min-h-[44px] ${displayClass} items-center justify-center rounded-xl border transition-colors motion-reduce:transition-none shrink-0 ${surfaceClass} ${className}`.trim()}
    >
      <Sparkles className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
