import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  ListTodo,
  Plus,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { Contract, Invoice } from '../types/business';
import type { Task, TaskViewFilter } from '../types/task';
import type { QuickAddKind } from './QuickAddMenu';

interface HomeDashboardProps {
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
  onOpenView: (view: TaskViewFilter) => void;
  onOpenContract: (id: string) => void;
  onOpenInvoice: (id: string) => void;
  onQuickAdd: (kind: QuickAddKind) => void;
}

// ---------- date helpers (local calendar days) ----------

const DAY_MS = 86_400_000;

function startOfToday(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole days from today to an ISO date (negative = past). null when missing/invalid. */
function daysFromToday(iso: string | null | undefined, today: number): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Math.round((new Date(y, m - 1, d).getTime() - today) / DAY_MS);
}

const OPEN_INVOICE = (inv: Invoice) =>
  inv.status !== 'paid' && inv.status !== 'cancelled' && inv.status !== 'draft';

const invoiceRemaining = (inv: Invoice) =>
  inv.remainingBalance ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));

const fmtMoney = (n: number) => Math.round(n).toLocaleString('en-US');

// ---------- types for derived data ----------

type Urgency = 'critical' | 'warning' | 'info';

interface AttentionItem {
  key: string;
  kind: 'task' | 'invoice' | 'contract';
  title: string;
  meta: string;
  urgency: Urgency;
  dueLabel: string;
  sortDays: number;
  onOpen: () => void;
}

const WEEKS = 4;

export function HomeDashboard({
  tasks,
  contracts,
  invoices,
  onOpenView,
  onOpenContract,
  onOpenInvoice,
  onQuickAdd,
}: HomeDashboardProps) {
  const { lang, t } = useLanguage();
  const h = t.home;
  const isAr = lang === 'ar';

  const data = useMemo(() => {
    const today = startOfToday();

    // ----- tasks -----
    const openTasks = tasks.filter((x) => !x.completed);
    const todayAll = tasks.filter((x) => daysFromToday(x.dueDate, today) === 0);
    const todayDone = todayAll.filter((x) => x.completed).length;
    const overdueTasks = openTasks.filter((x) => {
      const d = daysFromToday(x.dueDate, today);
      return d !== null && d < 0;
    });

    // ----- invoices (amounts shown in the most common currency) -----
    const currencyCounts = new Map<string, number>();
    for (const inv of invoices) currencyCounts.set(inv.currency, (currencyCounts.get(inv.currency) ?? 0) + 1);
    const currency = [...currencyCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'SAR';

    const openInvoices = invoices.filter(OPEN_INVOICE);
    const isOverdueInvoice = (inv: Invoice) => {
      const d = daysFromToday(inv.dueDate, today);
      return inv.status === 'overdue' || (d !== null && d < 0);
    };
    const overdueInvoices = openInvoices.filter(isOverdueInvoice);
    const outstanding = openInvoices
      .filter((inv) => inv.currency === currency)
      .reduce((sum, inv) => sum + invoiceRemaining(inv), 0);

    const issued = invoices.filter(
      (inv) => inv.currency === currency && inv.status !== 'draft' && inv.status !== 'cancelled'
    );
    let paid = 0;
    let pending = 0;
    let overdue = 0;
    for (const inv of issued) {
      const rem = inv.status === 'paid' ? 0 : invoiceRemaining(inv);
      paid += inv.total - rem;
      if (rem > 0) {
        if (isOverdueInvoice(inv)) overdue += rem;
        else pending += rem;
      }
    }
    const billed = paid + pending + overdue;

    // ----- contracts -----
    const activeContracts = contracts.filter((c) => c.status === 'active');
    const expiringContracts = activeContracts.filter((c) => {
      const d = daysFromToday(c.endDate ?? null, today);
      return d !== null && d >= 0 && d <= 30;
    });

    // ----- needs attention (ranked by urgency, then nearest date) -----
    const items: AttentionItem[] = [];
    for (const task of overdueTasks) {
      const d = daysFromToday(task.dueDate, today)!;
      items.push({
        key: `t-${task.id}`,
        kind: 'task',
        title: task.title,
        meta: h.typeTask,
        urgency: 'critical',
        dueLabel: h.overdueBy(-d),
        sortDays: d,
        onOpen: () => onOpenView('all'),
      });
    }
    for (const task of openTasks) {
      if (task.priority !== 'high' || daysFromToday(task.dueDate, today) !== 0) continue;
      items.push({
        key: `th-${task.id}`,
        kind: 'task',
        title: task.title,
        meta: h.highPriority,
        urgency: 'warning',
        dueLabel: h.dueToday,
        sortDays: 0,
        onOpen: () => onOpenView('today'),
      });
    }
    for (const inv of openInvoices) {
      const d = daysFromToday(inv.dueDate, today);
      const isLate = isOverdueInvoice(inv);
      if (!isLate && (d === null || d > 7)) continue;
      items.push({
        key: `i-${inv.id}`,
        kind: 'invoice',
        title: `${inv.invoiceNumber} · ${inv.client.name}`,
        meta: `${h.typeInvoice} · ${fmtMoney(invoiceRemaining(inv))} ${inv.currency}`,
        urgency: isLate ? 'critical' : 'warning',
        dueLabel: isLate ? h.overdueBy(Math.max(0, -(d ?? 0))) : d === 0 ? h.dueToday : h.dueIn(d ?? 0),
        sortDays: d ?? 0,
        onOpen: () => onOpenInvoice(inv.id),
      });
    }
    for (const c of expiringContracts) {
      const d = daysFromToday(c.endDate ?? null, today)!;
      items.push({
        key: `c-${c.id}`,
        kind: 'contract',
        title: c.title,
        meta: `${h.typeContract} · ${c.secondParty.name}`,
        urgency: d <= 7 ? 'warning' : 'info',
        dueLabel: h.endsIn(d),
        sortDays: d,
        onOpen: () => onOpenContract(c.id),
      });
    }
    const rank: Record<Urgency, number> = { critical: 0, warning: 1, info: 2 };
    items.sort((a, b) => rank[a.urgency] - rank[b.urgency] || a.sortDays - b.sortDays);

    // ----- next 4 weeks, by week -----
    const weeks = Array.from({ length: WEEKS }, () => ({ tasks: 0, invoices: 0, contracts: 0 }));
    const bucket = (d: number | null) => (d !== null && d >= 0 && d < WEEKS * 7 ? Math.floor(d / 7) : -1);
    for (const task of openTasks) {
      const w = bucket(daysFromToday(task.dueDate, today));
      if (w >= 0) weeks[w].tasks += 1;
    }
    for (const inv of openInvoices) {
      const w = bucket(daysFromToday(inv.dueDate, today));
      if (w >= 0) weeks[w].invoices += 1;
    }
    for (const c of activeContracts) {
      const w = bucket(daysFromToday(c.endDate ?? null, today));
      if (w >= 0) weeks[w].contracts += 1;
    }

    return {
      todayRemaining: todayAll.length - todayDone,
      todayDone,
      todayTotal: todayAll.length,
      overdueTaskCount: overdueTasks.length,
      overdueInvoiceCount: overdueInvoices.length,
      currency,
      outstanding,
      openInvoiceCount: openInvoices.length,
      activeContractCount: activeContracts.length,
      expiringContractCount: expiringContracts.length,
      attention: items,
      weeks,
      collection: { paid, pending, overdue, billed },
    };
  }, [tasks, contracts, invoices, h, onOpenView, onOpenContract, onOpenInvoice]);

  const overdueTotal = data.overdueTaskCount + data.overdueInvoiceCount;
  const todayPct = data.todayTotal > 0 ? Math.round((data.todayDone / data.todayTotal) * 100) : 0;

  // Brand-new workspace: one clear starting point instead of a wall of zeros and empty charts.
  if (tasks.length === 0 && contracts.length === 0 && invoices.length === 0) {
    return <WelcomeCard onQuickAdd={onQuickAdd} />;
  }

  return (
    <section aria-label={t.views.today} className="space-y-4 min-[600px]:space-y-6 daab-app-enter">
      {/* KPI tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 min-[600px]:gap-6">
        <StatTile
          icon={<ListTodo className="w-4 h-4" aria-hidden="true" />}
          label={h.kpiTodayTitle}
          value={String(data.todayRemaining)}
          sub={data.todayTotal > 0 ? h.kpiTodaySub(data.todayDone, data.todayTotal) : h.kpiTodayEmpty}
          onClick={() => onOpenView('today')}
          meter={data.todayTotal > 0 ? todayPct : undefined}
          meterLabel={h.kpiTodaySub(data.todayDone, data.todayTotal)}
        />
        <StatTile
          icon={
            overdueTotal > 0 ? (
              <AlertOctagon className="w-4 h-4 text-[var(--status-critical)]" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[var(--status-good)]" aria-hidden="true" />
            )
          }
          label={h.kpiOverdueTitle}
          value={String(overdueTotal)}
          sub={overdueTotal > 0 ? h.kpiOverdueSub(data.overdueTaskCount, data.overdueInvoiceCount) : h.kpiOverdueNone}
          onClick={() => onOpenView(data.overdueInvoiceCount > data.overdueTaskCount ? 'invoices' : 'all')}
        />
        <StatTile
          icon={<FileSpreadsheet className="w-4 h-4" aria-hidden="true" />}
          label={h.kpiOutstandingTitle}
          value={fmtMoney(data.outstanding)}
          unit={data.currency}
          sub={h.kpiOutstandingSub(data.openInvoiceCount)}
          onClick={() => onOpenView('invoices')}
        />
        <StatTile
          icon={<FileText className="w-4 h-4" aria-hidden="true" />}
          label={h.kpiContractsTitle}
          value={String(data.activeContractCount)}
          sub={h.kpiContractsSub(data.expiringContractCount)}
          onClick={() => onOpenView('contracts')}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 min-[600px]:gap-6 items-stretch">
        <AttentionCard items={data.attention} isAr={isAr} />

        <div className="xl:col-span-4 flex flex-col gap-4 min-[600px]:gap-6">
          <CollectionCard
            currency={data.currency}
            {...data.collection}
            onOpen={() => onOpenView('invoices')}
          />
          <WorkloadCard weeks={data.weeks} />
        </div>
      </div>
    </section>
  );
}

// ---------- shared card shell ----------

const CARD = 'rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 min-[600px]:p-5';

function CardHeader({
  id,
  icon,
  title,
  action,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 h-8 mb-3">
      <h2 id={id} className="flex items-center gap-2 text-[0.9375rem] font-semibold text-[var(--text-primary)]">
        <span className="text-[var(--accent-text)]" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      {action}
    </div>
  );
}

/** Small text action that keeps a 44px touch target without growing the header. */
function HeaderAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="daab-focus-ring -my-1.5 min-h-[44px] px-2 rounded-lg text-[0.75rem] font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-surface-alt)]"
    >
      {label}
    </button>
  );
}

// ---------- welcome (no data yet) ----------

function WelcomeCard({ onQuickAdd }: { onQuickAdd: (kind: QuickAddKind) => void }) {
  const { t } = useLanguage();
  const h = t.home;
  const items = t.business.quickAddItems;
  const actions: { kind: QuickAddKind; Icon: typeof ListTodo }[] = [
    { kind: 'task', Icon: ListTodo },
    { kind: 'contract', Icon: FileText },
    { kind: 'invoice', Icon: FileSpreadsheet },
    { kind: 'import', Icon: Upload },
  ];
  return (
    <section aria-labelledby="home-welcome-title" className={`${CARD} daab-app-enter`}>
      <h2 id="home-welcome-title" className="text-[1.125rem] font-bold text-[var(--text-primary)]">
        {h.welcomeTitle}
      </h2>
      <p className="mt-1 text-[0.875rem] text-[var(--text-muted)]">{h.welcomeBody}</p>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {actions.map(({ kind, Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => onQuickAdd(kind)}
            className="daab-focus-ring flex items-start gap-3 p-3.5 rounded-xl text-start bg-[var(--bg-surface-alt)] border border-transparent hover:border-[var(--border-strong)] transition-colors motion-reduce:transition-none"
          >
            <span className="w-9 h-9 shrink-0 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-text)]">
              <Icon className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1 text-[0.875rem] font-semibold text-[var(--text-primary)]">
                <Plus className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                {items[kind].title}
              </span>
              <span className="block text-[0.75rem] leading-snug text-[var(--text-muted)]">{items[kind].desc}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------- stat tile ----------

function StatTile({
  icon,
  label,
  value,
  unit,
  sub,
  onClick,
  meter,
  meterLabel,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  unit?: string;
  sub: string;
  onClick: () => void;
  meter?: number;
  meterLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="daab-focus-ring group text-start p-4 min-[600px]:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors motion-reduce:transition-none flex flex-col gap-2 min-w-0"
    >
      <span className="flex items-center justify-between gap-2 text-[0.75rem] font-medium text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="text-[var(--accent-text)] shrink-0">{icon}</span>
          <span className="leading-tight">{label}</span>
        </span>
        <ArrowUpRight
          className="w-3.5 h-3.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity rtl:-scale-x-100"
          aria-hidden="true"
        />
      </span>
      <span className="flex items-baseline gap-1.5 min-w-0">
        <span className="text-[1.5rem] min-[600px]:text-[1.75rem] font-bold leading-none tracking-tight text-[var(--text-primary)] truncate" dir="ltr">
          {value}
        </span>
        {unit && <span className="text-[0.75rem] font-semibold text-[var(--text-muted)]">{unit}</span>}
      </span>
      {meter !== undefined && (
        <span
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={meter}
          aria-label={meterLabel}
          className="block h-1.5 rounded-full bg-[var(--bg-surface-alt)] overflow-hidden"
        >
          <span
            className="block h-full rounded-full bg-[var(--accent)] transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${meter}%` }}
          />
        </span>
      )}
      <span className="text-[0.75rem] text-[var(--text-muted)] leading-snug">{sub}</span>
    </button>
  );
}

// ---------- needs attention ----------

const URGENCY_STYLE: Record<Urgency, { color: string; Icon: typeof AlertOctagon }> = {
  critical: { color: 'var(--status-critical)', Icon: AlertOctagon },
  warning: { color: 'var(--status-warning)', Icon: AlertTriangle },
  info: { color: 'var(--text-muted)', Icon: Clock },
};

const KIND_ICON = { task: ListTodo, invoice: FileSpreadsheet, contract: FileText } as const;

const ATTENTION_LIMIT = 6;

function AttentionCard({ items, isAr }: { items: AttentionItem[]; isAr: boolean }) {
  const { t } = useLanguage();
  const h = t.home;
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, ATTENTION_LIMIT);
  const Chevron = isAr ? ChevronLeft : ChevronRight;

  return (
    <section
      aria-labelledby="home-attention-title"
      className={`xl:col-span-8 ${CARD}`}
    >
      <CardHeader
        id="home-attention-title"
        icon={<BellRing className="w-4 h-4" />}
        title={h.attentionTitle}
        action={
          items.length > 0 ? (
            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-alt)] text-[0.75rem] font-semibold text-[var(--text-secondary)] tabular-nums">
              {items.length}
            </span>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--bg-surface-alt)]">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-[var(--status-good)]" aria-hidden="true" />
          <div>
            <p className="text-[0.875rem] font-semibold text-[var(--text-primary)]">{h.attentionEmptyTitle}</p>
            <p className="text-[0.8125rem] text-[var(--text-muted)]">{h.attentionEmptyBody}</p>
          </div>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[var(--border-subtle)] -mx-2">
            {shown.map((item) => {
              const KindIcon = KIND_ICON[item.kind];
              const { color, Icon } = URGENCY_STYLE[item.urgency];
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={item.onOpen}
                    className="daab-focus-ring w-full flex items-center gap-3 px-2 py-2.5 rounded-xl text-start hover:bg-[var(--bg-surface-alt)] transition-colors motion-reduce:transition-none min-h-[52px]"
                  >
                    <span className="w-8 h-8 shrink-0 rounded-lg bg-[var(--bg-surface-alt)] flex items-center justify-center text-[var(--text-secondary)]">
                      <KindIcon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-[0.875rem] font-medium text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span className="block truncate text-[0.75rem] text-[var(--text-muted)]">{item.meta}</span>
                      <span className="min-[600px]:hidden mt-0.5 inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-[var(--text-secondary)]">
                        <Icon className="w-3.5 h-3.5" style={{ color }} aria-hidden="true" />
                        <span>{item.dueLabel}</span>
                      </span>
                    </span>
                    <span className="hidden min-[600px]:inline-flex shrink-0 items-center gap-1.5 text-[0.75rem] font-medium text-[var(--text-secondary)] whitespace-nowrap">
                      <Icon className="w-3.5 h-3.5" style={{ color }} aria-hidden="true" />
                      <span>{item.dueLabel}</span>
                    </span>
                    <Chevron className="w-4 h-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {items.length > ATTENTION_LIMIT && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="daab-focus-ring mt-2 text-[0.8125rem] font-semibold text-[var(--accent-text)] hover:underline min-h-[44px] px-1"
            >
              {expanded ? h.showLess : h.showAll(items.length)}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// ---------- invoice collection: tall segmented bar ----------

function CollectionCard({
  currency,
  paid,
  pending,
  overdue,
  billed,
  onOpen,
}: {
  currency: string;
  paid: number;
  pending: number;
  overdue: number;
  billed: number;
  onOpen: () => void;
}) {
  const { t } = useLanguage();
  const h = t.home;
  const [hover, setHover] = useState<number | null>(null);

  const parts = [
    { label: h.segPaid, value: paid, color: 'var(--status-good)', ink: '#ffffff', Icon: CheckCircle2 },
    { label: h.segPending, value: pending, color: 'var(--status-warning)', ink: '#0b0b0b', Icon: Clock },
    { label: h.segOverdue, value: overdue, color: 'var(--status-critical)', ink: '#ffffff', Icon: AlertOctagon },
  ];
  const pct = (v: number) => (billed > 0 ? Math.round((v / billed) * 100) : 0);

  return (
    <section
      aria-labelledby="home-collection-title"
      className={CARD}
    >
      <CardHeader
        id="home-collection-title"
        icon={<Wallet className="w-4 h-4" />}
        title={h.collectionTitle}
        action={<HeaderAction label={h.viewAll} onClick={onOpen} />}
      />

      {billed <= 0 ? (
        <p className="text-[0.8125rem] text-[var(--text-muted)]">{h.collectionEmpty}</p>
      ) : (
        <>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mb-3">
            {h.collectedOf(pct(paid), fmtMoney(billed), currency)}
          </p>

          <div className="relative">
            <div className="flex gap-[2px] h-7" role="img" aria-label={parts.map((p) => `${p.label} ${fmtMoney(p.value)} ${currency} (${pct(p.value)}%)`).join('، ')}>
              {parts.map((p, i) =>
                p.value > 0 ? (
                  <div
                    key={p.label}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    className="h-full rounded-[4px] flex items-center px-2 overflow-hidden transition-[flex-grow] duration-500 motion-reduce:transition-none"
                    style={{ flexGrow: p.value, flexBasis: 0, backgroundColor: p.color, color: p.ink }}
                  >
                    {pct(p.value) >= 14 && (
                      <span className="text-[0.75rem] font-semibold tabular-nums" dir="ltr">
                        {pct(p.value)}%
                      </span>
                    )}
                  </div>
                ) : null
              )}
            </div>
            {hover !== null && (
              <div
                role="tooltip"
                className="absolute z-10 -top-2 -translate-y-full start-0 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-lg text-[0.75rem] whitespace-nowrap pointer-events-none"
              >
                <span className="font-semibold text-[var(--text-primary)]">{parts[hover].label}</span>
                <span className="text-[var(--text-secondary)]">
                  {' · '}
                  {fmtMoney(parts[hover].value)} {currency} ({pct(parts[hover].value)}%)
                </span>
              </div>
            )}
          </div>

          <ul className="mt-3 space-y-1.5">
            {parts.map((p) => (
              <li key={p.label} className="flex items-center justify-between gap-2 text-[0.8125rem]">
                <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                  <p.Icon className="w-3.5 h-3.5" style={{ color: p.color }} aria-hidden="true" />
                  {p.label}
                </span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]" dir="ltr">
                  {fmtMoney(p.value)} <span className="text-[var(--text-muted)] font-medium">{currency}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ---------- next 4 weeks: stacked columns ----------

function WorkloadCard({ weeks }: { weeks: { tasks: number; invoices: number; contracts: number }[] }) {
  const { t } = useLanguage();
  const h = t.home;
  const [hover, setHover] = useState<number | null>(null);

  const series = [
    { key: 'tasks' as const, label: h.seriesTasks, color: 'var(--series-1)' },
    { key: 'invoices' as const, label: h.seriesInvoices, color: 'var(--series-2)' },
    { key: 'contracts' as const, label: h.seriesContracts, color: 'var(--series-3)' },
  ];
  const totals = weeks.map((w) => w.tasks + w.invoices + w.contracts);
  const max = Math.max(...totals, 0);
  // Integer ticks: 0, step, 2*step… with at most 4 gridlines
  const step = Math.max(1, Math.ceil(max / 4));
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const PLOT_H = 132;

  return (
    <section
      aria-labelledby="home-workload-title"
      className={`${CARD} flex-1`}
    >
      <CardHeader id="home-workload-title" icon={<CalendarClock className="w-4 h-4" />} title={h.workloadTitle} />

      {/* Legend: always present for ≥2 series */}
      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1">
        {series.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-1.5 text-[0.75rem] text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: s.color }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>

      {max === 0 ? (
        <p className="text-[0.8125rem] text-[var(--text-muted)]">{h.workloadEmpty}</p>
      ) : (
        <>
          <div className="flex gap-2" aria-hidden="true">
            {/* y-axis ticks */}
            <div className="relative w-5 shrink-0" style={{ height: PLOT_H }}>
              {ticks.map((v) => (
                <span
                  key={v}
                  className="absolute end-0 text-[0.6875rem] tabular-nums text-[var(--text-muted)]"
                  style={{ bottom: `${(v / top) * 100}%`, transform: 'translateY(50%)' }}
                >
                  {v}
                </span>
              ))}
            </div>

            <div className="relative flex-1" style={{ height: PLOT_H }}>
              {ticks.map((v) => (
                <div
                  key={v}
                  className="absolute inset-x-0 border-t"
                  style={{
                    bottom: `${(v / top) * 100}%`,
                    borderColor: v === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)',
                  }}
                />
              ))}

              <div className="absolute inset-0 flex">
                {weeks.map((w, i) => (
                  <div
                    key={i}
                    className="relative flex-1 flex justify-center items-end"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                  >
                    {/* hover band (hit target larger than the mark) */}
                    <div
                      className={`absolute inset-x-1 inset-y-0 rounded-lg transition-colors ${
                        hover === i ? 'bg-[var(--bg-surface-alt)]' : ''
                      }`}
                    />
                    <div
                      className="relative w-full max-w-[24px] flex flex-col-reverse gap-[2px]"
                      style={{ height: `${(totals[i] / top) * 100}%` }}
                    >
                      {series.map((s, si) => {
                        const v = w[s.key];
                        if (v === 0) return null;
                        const isTop = series.slice(si + 1).every((n) => w[n.key] === 0);
                        return (
                          <div
                            key={s.key}
                            className={isTop ? 'rounded-t-[4px]' : ''}
                            style={{ flexGrow: v, flexBasis: 0, backgroundColor: s.color }}
                          />
                        );
                      })}
                    </div>

                    {hover === i && (
                      <div
                        role="tooltip"
                        className="absolute z-10 bottom-full mb-2 left-1/2 -translate-x-1/2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-lg text-[0.75rem] whitespace-nowrap pointer-events-none"
                      >
                        <p className="font-semibold text-[var(--text-primary)] mb-1">{h.weekLabels[i]}</p>
                        {series.map((s) => (
                          <p key={s.key} className="flex items-center justify-between gap-4 text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: s.color }} />
                              {s.label}
                            </span>
                            <span className="font-semibold tabular-nums text-[var(--text-primary)]">{w[s.key]}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* x-axis labels */}
          <div className="flex gap-2 mt-2" aria-hidden="true">
            <div className="w-5 shrink-0" />
            <div className="flex-1 flex">
              {h.weekLabels.map((label) => (
                <span key={label} className="flex-1 text-center text-[0.6875rem] leading-tight text-[var(--text-muted)]">
                  {label}
                </span>
              ))}
            </div>
          </div>

          {/* Table view for screen readers */}
          <table className="sr-only">
            <caption>{h.workloadTitle}</caption>
            <thead>
              <tr>
                <th scope="col">{h.weekHeader}</th>
                {series.map((s) => (
                  <th key={s.key} scope="col">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((w, i) => (
                <tr key={i}>
                  <th scope="row">{h.weekLabels[i]}</th>
                  {series.map((s) => (
                    <td key={s.key}>{w[s.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
