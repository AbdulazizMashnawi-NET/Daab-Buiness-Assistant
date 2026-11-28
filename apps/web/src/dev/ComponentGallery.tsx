// Development-only page: open http://localhost:3000/?gallery to see every design-system
// component in the current language and theme, laid out like the Figma "00 — Components" page.
import { useState, type ReactNode } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  AppSidebar,
  Badge,
  BandsLoader,
  Button,
  Checkbox,
  Chip,
  ICONS,
  IconHome,
  MetricCard,
  NavItem,
  TextField,
  TopBar,
  type AppSection,
} from '../ui';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[var(--space-4)]">
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default function ComponentGallery() {
  const { t, toggleLang } = useLanguage();
  const { toggleTheme } = useTheme();
  const g = t.ui.gallery;

  const [chip, setChip] = useState<'all' | 'overdue'>('all');
  const [checked, setChecked] = useState(true);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<AppSection>('home');

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-[var(--space-10)] px-[var(--space-4)] py-[var(--space-8)] min-[600px]:px-[var(--space-8)]">
        <header className="flex flex-wrap items-end justify-between gap-[var(--space-4)]">
          <div className="flex flex-col gap-[var(--space-1)]">
            <h1 className="font-display text-[32px] font-bold leading-tight">{g.title}</h1>
            <p className="font-body text-[length:var(--text-size-label)] text-ink-muted">{g.subtitle}</p>
          </div>
          <div className="flex gap-[var(--space-2)]">
            <Button variant="secondary" onClick={toggleTheme}>
              {g.toggleTheme}
            </Button>
            <Button variant="secondary" onClick={toggleLang}>
              {g.toggleLanguage}
            </Button>
          </div>
        </header>

        <Section title={g.sections.icons}>
          <div className="flex flex-wrap gap-[var(--space-4)] text-ink-muted">
            {Object.entries(ICONS).map(([name, Icon]) => (
              <span key={name} className="flex flex-col items-center gap-[var(--space-1)]">
                <Icon />
                <span className="font-body text-[11px]" dir="ltr">
                  {name}
                </span>
              </span>
            ))}
          </div>
        </Section>

        <Section title={g.sections.loader}>
          <div className="flex items-end gap-[var(--space-6)]">
            {[14, 24, 40].map((size) => (
              <BandsLoader key={size} size={size} />
            ))}
          </div>
        </Section>

        <Section title={g.sections.buttons}>
          <div className="flex flex-wrap gap-[var(--space-4)]">
            <Button variant="primary">{g.sampleAction}</Button>
            <Button variant="dark">{g.sampleAction}</Button>
            <Button variant="secondary">{g.sampleAction}</Button>
            <Button variant="primary" disabled>
              {g.sampleAction}
            </Button>
          </div>
        </Section>

        <Section title={g.sections.badges}>
          <div className="flex flex-wrap gap-[var(--space-4)]">
            <Badge status="overdue" />
            <Badge status="due" />
            <Badge status="paid" />
          </div>
        </Section>

        <Section title={g.sections.navItems}>
          <div className="flex w-fit flex-wrap gap-[var(--space-4)] rounded-[var(--space-2)] bg-sidebar p-[var(--space-4)]">
            <div className="w-[216px]">
              <NavItem icon={<IconHome />} active>
                {t.ui.nav.home}
              </NavItem>
            </div>
            <div className="w-[216px]">
              <NavItem icon={<IconHome />}>{t.ui.nav.home}</NavItem>
            </div>
          </div>
        </Section>

        <Section title={g.sections.metricCard}>
          <div className="grid grid-cols-1 gap-[var(--space-4)] min-[600px]:grid-cols-3">
            <MetricCard label={g.metricLabel} value="5" note={g.metricNote} />
            <MetricCard label={t.ui.status.overdue} value={<span dir="ltr">8,800</span>} note={g.metricNote} tone="dark" />
            <MetricCard label={t.ui.status.paid} value="81%" note={g.metricNote} noteTone="muted">
              <div className="mt-auto h-2 overflow-hidden rounded-pill bg-tint" role="presentation">
                <div className="h-full w-[81%] rounded-pill bg-brand" />
              </div>
            </MetricCard>
          </div>
        </Section>

        <Section title={g.sections.inputs}>
          <div className="grid grid-cols-1 gap-[var(--space-4)] min-[600px]:grid-cols-2">
            <TextField label={g.emailLabel} placeholder={g.emailPlaceholder} type="email" ltrValue hint={g.emailHint} />
            <TextField label={g.emailLabel} defaultValue={g.emailPlaceholder} type="email" ltrValue />
          </div>
        </Section>

        <div className="flex flex-wrap gap-[var(--space-10)]">
          <Section title={g.sections.checkbox}>
            <div className="flex gap-[var(--space-4)]">
              <Checkbox aria-label={g.checkboxLabel} />
              <Checkbox label={g.checkboxLabel} checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            </div>
          </Section>

          <Section title={g.sections.chips}>
            <div className="flex gap-[var(--space-2)]">
              <Chip selected={chip === 'all'} onClick={() => setChip('all')}>
                {g.chipAll}
              </Chip>
              <Chip selected={chip === 'overdue'} onClick={() => setChip('overdue')}>
                {g.chipOverdue}
              </Chip>
            </div>
          </Section>
        </div>

        <Section title={g.sections.topBar}>
          <TopBar searchValue={search} onSearchChange={setSearch} onAskDauob={() => undefined} notifications={<p className="font-body text-[14px] text-ink-muted">{t.shell.notificationsEmpty}</p>} hasUnread />
        </Section>

        <Section title={g.sections.sidebar}>
          <div className="h-[720px] w-fit overflow-hidden rounded-card">
            <AppSidebar active={section} onNavigate={setSection} user={{ name: g.sampleUserName, role: g.sampleUserRole }} />
          </div>
        </Section>
      </div>
    </div>
  );
}
