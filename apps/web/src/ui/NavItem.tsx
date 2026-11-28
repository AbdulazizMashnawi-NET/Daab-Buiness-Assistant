import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface NavItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  active?: boolean;
  /** Small trailing count, e.g. number of overdue invoices. */
  badge?: ReactNode;
}

/**
 * Sidebar navigation item (Figma component "NavItem"): 48px pill, icon at the start, label after it.
 * Default = on-dark-muted on the sidebar; Active = brand fill with on-brand text.
 */
export function NavItem({ icon, active = false, badge, type = 'button', className = '', children, ...rest }: NavItemProps) {
  return (
    <button
      type={type}
      aria-current={active ? 'page' : undefined}
      className={`daab-focus-ring flex h-[var(--size-nav-item)] w-full items-center gap-[var(--space-3)] rounded-pill px-[var(--space-4)] text-start font-body text-[length:var(--text-size-body)] font-medium transition-colors motion-reduce:transition-none ${
        active
          ? 'bg-brand text-on-brand'
          : 'text-on-dark-muted hover:bg-[color-mix(in_srgb,var(--on-dark)_8%,transparent)] hover:text-on-dark'
      } ${className}`}
      {...rest}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate leading-[2]">{children}</span>
      {badge}
    </button>
  );
}
