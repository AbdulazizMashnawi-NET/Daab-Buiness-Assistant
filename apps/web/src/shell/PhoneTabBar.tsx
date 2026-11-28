// Phone navigation (Figma «Tab bar» on the M frames): a floating dark pill with the five main
// sections. Wider screens use AppNavigation instead.
import { useLanguage } from '../context/LanguageContext';
import { IconContracts, IconDauob, IconHome, IconInvoices, IconTasks, type AppSection } from '../ui';

const TABS = [
  { id: 'home', Icon: IconHome },
  { id: 'tasks', Icon: IconTasks },
  { id: 'contracts', Icon: IconContracts },
  { id: 'invoices', Icon: IconInvoices },
  { id: 'dauob', Icon: IconDauob },
] as const;

export interface PhoneTabBarProps {
  active: AppSection | null;
  onNavigate: (section: AppSection) => void;
  hiddenSections?: AppSection[];
}

export function PhoneTabBar({ active, onNavigate, hiddenSections = [] }: PhoneTabBarProps) {
  const { t } = useLanguage();
  return (
    <nav
      aria-label={t.ui.nav.ariaLabel}
      className="fixed inset-x-5 bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.5rem))] z-30 mx-auto flex h-[68px] max-w-[420px] items-center justify-between rounded-pill bg-sidebar px-[11px] shadow-lg dark:ring-1 dark:ring-line min-[600px]:hidden"
    >
      {TABS.filter(({ id }) => !hiddenSections.includes(id)).map(({ id, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onNavigate(id)}
          aria-label={t.ui.nav[id]}
          aria-current={active === id ? 'page' : undefined}
          className={`daab-focus-ring flex size-12 shrink-0 items-center justify-center rounded-pill transition-colors motion-reduce:transition-none ${
            active === id ? 'bg-brand text-on-brand' : 'text-on-dark-muted hover:text-on-dark'
          }`}
        >
          <Icon />
        </button>
      ))}
    </nav>
  );
}
