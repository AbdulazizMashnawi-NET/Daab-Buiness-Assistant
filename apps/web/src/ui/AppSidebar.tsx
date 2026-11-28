import { useLanguage } from '../context/LanguageContext';
import { IconContracts, IconDauob, IconHome, IconInvoices, IconSettings, IconTasks } from './icons';
import { BrandMark } from './BrandMark';
import { NavItem } from './NavItem';

export type AppSection = 'home' | 'tasks' | 'contracts' | 'invoices' | 'dauob' | 'settings';

export interface SidebarUser {
  name: string;
  role?: string;
  photoUrl?: string | null;
}

export interface AppSidebarProps {
  /** Null when a page outside the nav is showing (e.g. Notifications). */
  active: AppSection | null;
  onNavigate: (section: AppSection) => void;
  user: SidebarUser;
  /** Opens the account menu when the user block is pressed. */
  onUserClick?: () => void;
  /** Whether that account menu is open (for aria-expanded). */
  userMenuOpen?: boolean;
  /** Sections to leave out, e.g. Dauob when the agent is disabled. */
  hiddenSections?: AppSection[];
  className?: string;
}

const MAIN_SECTIONS = [
  { id: 'home', Icon: IconHome },
  { id: 'tasks', Icon: IconTasks },
  { id: 'contracts', Icon: IconContracts },
  { id: 'invoices', Icon: IconInvoices },
  { id: 'dauob', Icon: IconDauob },
] as const;

/** First letter for the avatar, e.g. «عبدالعزيز» → «ع». */
function initial(name: string): string {
  return Array.from(name.trim())[0] ?? '';
}

/**
 * App sidebar (Figma component "AppSidebar", 264px). Always dark in both themes:
 * logo, main sections, then Settings and the signed-in user pinned to the bottom.
 */
export function AppSidebar({ active, onNavigate, user, onUserClick, userMenuOpen, hiddenSections = [], className = '' }: AppSidebarProps) {
  const { t } = useLanguage();

  return (
    <aside
      className={`flex h-full w-[var(--size-sidebar)] shrink-0 flex-col gap-[var(--space-2)] bg-sidebar px-[var(--space-6)] py-[28px] ${className}`}
    >
      <BrandMark width={84} className="self-start text-logo-cream" />
      <div className="h-[var(--space-6)]" aria-hidden="true" />

      <nav aria-label={t.ui.nav.ariaLabel} className="flex flex-1 flex-col gap-[var(--space-2)]">
        {MAIN_SECTIONS.filter(({ id }) => !hiddenSections.includes(id)).map(({ id, Icon }) => (
          <NavItem key={id} icon={<Icon />} active={active === id} onClick={() => onNavigate(id)}>
            {t.ui.nav[id]}
          </NavItem>
        ))}
        <div className="flex-1" aria-hidden="true" />
        <NavItem icon={<IconSettings />} active={active === 'settings'} onClick={() => onNavigate('settings')}>
          {t.ui.nav.settings}
        </NavItem>
      </nav>

      <button
        type="button"
        onClick={onUserClick}
        disabled={!onUserClick}
        aria-haspopup={onUserClick ? 'menu' : undefined}
        aria-expanded={onUserClick ? Boolean(userMenuOpen) : undefined}
        className="daab-focus-ring flex min-h-[var(--size-control)] items-center gap-[var(--space-3)] rounded-field pt-[var(--space-4)] text-start disabled:cursor-default"
      >
        {user.photoUrl ? (
          <img src={user.photoUrl} alt="" className="size-10 shrink-0 rounded-pill object-cover" />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-brand font-display text-base font-bold text-on-brand"
          >
            {initial(user.name)}
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-body text-[length:var(--text-size-label)] font-medium leading-[2] text-on-dark">{user.name}</span>
          {user.role && <span className="truncate font-body text-xs leading-[2] text-on-dark-muted">{user.role}</span>}
        </span>
      </button>
    </aside>
  );
}
