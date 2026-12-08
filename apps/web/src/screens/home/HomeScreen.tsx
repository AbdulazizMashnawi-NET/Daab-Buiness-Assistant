// Home dashboard — Figma «01 — الرئيسية» (light/dark, AR/EN). All figures come from the user's
// real tasks, contracts and invoices via buildHomeModel. Layout is authored RTL-first.
import { useMemo, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useContractLibrary } from '../../hooks/useContractLibrary';
import { thresholdsOf, useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import type { OutboundSend } from '../../hooks/useOutboundSend';
import { useSuggestionMemory } from '../../hooks/useSuggestionMemory';
import type { Channel } from '../../services/dauobExternal';
import type { ExternalEvent } from '../../services/dauobInbox';
import type { AppLanguage, Translations } from '../../i18n/translations';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import { Badge, MetricCard } from '../../ui';
import { formatCompact, formatDayMonth, formatMoney, formatMonth, formatNumber, moneyDir } from '../../utils/format';
import { buildHomeModel, periodOfDay, type AttentionItem } from './homeModel';
import { MailHandBackCard } from './MailHandBackCard';
import { MorningCard } from './MorningCard';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import { findSuggestions, visibleSuggestions } from './suggestionsModel';
import { SuggestionsCard, type SuggestionActions } from './SuggestionsCard';

export interface HomeScreenProps extends SuggestionActions {
  /** 'guest' or the Firebase uid: Dauob's rules and what was dismissed. */
  ownerKey: string | null;
  clientEvents?: ExternalEvent[];
  /** The client message channels this account has. */
  clientChannels?: Channel[];
  clearedEvents?: string[];
  /** Conversations in which a client asked not to be messaged. */
  optedOut?: string[];
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
  firstName?: string;
  searchQuery: string;
  onOpenInvoices: () => void;
  onOpenTasks: () => void;
  /** Adds one task (a mail in the morning summary); resolves to its id, or null. */
  onAddTask?: (input: TaskInput) => Promise<string | null>;
  send: OutboundSend;
  /** «Dauob answers client mail»: the conversations it handed back. */
  mailAuto?: MailAutoHook;
}

function Card({ className = '', children, labelledBy }: { className?: string; children: ReactNode; labelledBy?: string }) {
  return (
    <section aria-labelledby={labelledBy} className={`flex min-w-0 flex-col rounded-card bg-surface-raised p-[var(--space-6)] ${className}`}>
      {children}
    </section>
  );
}

const linkButton =
  'daab-focus-ring -my-3 inline-flex min-h-[var(--size-control)] items-center rounded-field font-body text-[13px] font-medium text-brand-text hover:underline';

// ---------- Income chart ----------

function IncomeChart({ model }: { model: ReturnType<typeof buildHomeModel> }) {
  const { t, lang } = useLanguage();
  const D = t.dashboard;
  const money = (n: number) => formatMoney(n, model.currency, lang, D.currency);
  const max = Math.max(...model.income.map((m) => m.amount), 1);
  const hasData = model.income.some((m) => m.amount > 0);
  const current = model.income[model.income.length - 1];

  return (
    <Card labelledBy="home-income-title" className="flex-1 gap-[var(--space-4)]">
      <div className="flex items-start justify-between gap-[var(--space-4)]">
        <div className="flex flex-col gap-0.5">
          <h2 id="home-income-title" className="font-display text-[18px] font-semibold text-ink">
            {D.chart.title}
          </h2>
          <p className="font-body text-[13px] text-ink-muted">{D.chart.period}</p>
        </div>
        <div className="flex flex-col items-end gap-0.5 text-end">
          <p className="font-display text-[28px] font-bold leading-tight text-ink" dir={moneyDir(lang)}>
            {money(model.monthIncome)}
          </p>
          <p className="font-body text-[13px] text-brand-text">{D.chart.monthChange(formatMonth(current.date, lang), model.incomeChangePct)}</p>
        </div>
      </div>

      {hasData ? (
        <>
          <div aria-hidden="true" className="grid h-[210px] grid-cols-6 items-end gap-[var(--space-2)]">
            {model.income.map((m, i) => {
              const isCurrent = i === model.income.length - 1;
              const h = Math.max(8, Math.round((m.amount / max) * 150));
              return (
                <div key={m.key} className="group relative flex min-w-0 flex-col items-center gap-[var(--space-2)]">
                  <span className={`font-display text-[12px] font-medium ${isCurrent ? 'text-ink' : 'text-ink-muted'}`} dir="ltr">
                    {formatCompact(m.amount)}
                  </span>
                  <span
                    style={{ height: h }}
                    className={`block w-full max-w-[44px] rounded-[22px] ${isCurrent ? 'bg-brand' : 'daab-hatch bg-tint'}`}
                  />
                  <span className={`max-w-full text-center font-body text-[12px] leading-tight ${isCurrent ? 'text-ink' : 'text-ink-muted'}`}>{formatMonth(m.date, lang, lang === 'en' ? 'short' : 'long')}</span>
                  {/* Hover tooltip with the exact amount */}
                  <span className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded-field bg-ink px-[var(--space-2)] py-[var(--space-1)] font-body text-[12px] text-surface-raised group-hover:block" dir={moneyDir(lang)}>
                    {money(m.amount)}
                  </span>
                </div>
              );
            })}
          </div>
          <table className="sr-only">
            <caption>{D.chart.tableCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{D.chart.monthHeader}</th>
                <th scope="col">{D.chart.amountHeader}</th>
              </tr>
            </thead>
            <tbody>
              {model.income.map((m) => (
                <tr key={m.key}>
                  <th scope="row">{formatMonth(m.date, lang)}</th>
                  <td>{money(m.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="flex flex-1 items-center font-body text-[14px] text-ink-muted">{D.chart.empty}</p>
      )}
    </Card>
  );
}

// ---------- Paid invoices dots ----------

function PaidDotsCard({ model, onOpenInvoices }: { model: ReturnType<typeof buildHomeModel>; onOpenInvoices: () => void }) {
  const { t, lang } = useLanguage();
  const P = t.dashboard.paid;
  const { paid, total, remainingCount, remainingAmount } = model.monthInvoices;
  // One dot per invoice; very busy months are capped so the card keeps its size.
  const shown = Math.min(total, 40);
  const paidShown = total ? Math.round((paid / total) * shown) : 0;

  return (
    <Card labelledBy="home-paid-title" className="gap-[var(--space-4)] xl:w-[400px] xl:shrink-0">
      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <h2 id="home-paid-title" className="font-display text-[16px] font-semibold text-ink">
          {P.title}
        </h2>
        {total > 0 && (
          <p className="flex items-baseline gap-[var(--space-1)] font-display">
            <span className="text-[32px] font-bold leading-none text-ink">{paid}</span>
            <span className="text-[16px] font-medium text-ink-muted" dir="ltr">
              / {total}
            </span>
          </p>
        )}
      </div>

      {total > 0 ? (
        <>
          <div aria-hidden="true" className="grid grid-cols-8 gap-[var(--space-3)]">
            {Array.from({ length: shown }, (_, i) => (
              <span key={i} className={`aspect-square w-full max-w-[30px] rounded-pill ${i < paidShown ? 'bg-brand' : 'bg-line'}`} />
            ))}
          </div>
          <ul className="flex gap-[20px]">
            <li className="flex items-center gap-[6px] font-body text-[13px] text-ink-muted">
              <span aria-hidden="true" className="size-[10px] rounded-pill bg-brand" />
              {P.paidLegend(paid)}
            </li>
            <li className="flex items-center gap-[6px] font-body text-[13px] text-ink-muted">
              <span aria-hidden="true" className="size-[10px] rounded-pill bg-line ring-1 ring-ink-muted/40" />
              {P.remainingLegend(total - paid)}
            </li>
          </ul>
          <div className="flex-1" />
          <div className="flex items-center justify-between gap-[var(--space-3)] border-t border-line pt-[var(--space-4)]">
            <div className="flex flex-col gap-0.5">
              <p className="font-body text-[14px] font-medium text-ink">{P.remaining(remainingCount)}</p>
              <p className="font-body text-[12px] text-ink-muted">{P.worth(formatMoney(remainingAmount, model.currency, lang, t.dashboard.currency))}</p>
            </div>
            <button type="button" onClick={onOpenInvoices} className={linkButton}>
              {P.viewInvoices}
            </button>
          </div>
        </>
      ) : (
        <p className="font-body text-[14px] text-ink-muted">{P.empty}</p>
      )}
    </Card>
  );
}

/** Second line of an attention row, e.g. «متأخرة 12 يوم» or «ينتهي 3 ديسمبر». */
export function describeAttention(item: AttentionItem, A: Translations['dashboard']['attention'], lang: AppLanguage): string {
  const d = item.detail;
  switch (d.kind) {
    case 'overdueBy':
      return A.overdueBy(d.days);
    case 'dueToday':
      return A.dueToday;
    case 'dueIn':
      return A.dueIn(d.days);
    case 'endsOn':
      return A.endsOn(formatDayMonth(d.date, lang));
    case 'paidAgo':
      return A.paidAgo(d.days);
  }
}

// ---------- Needs attention ----------

function AttentionCard({ items, onOpen, onViewAll }: { items: AttentionItem[]; onOpen: (item: AttentionItem) => void; onViewAll: () => void }) {
  const { t, lang } = useLanguage();
  const A = t.dashboard.attention;
  const detail = (item: AttentionItem) => describeAttention(item, A, lang);

  return (
    <Card labelledBy="home-attention-title" className="flex-1 gap-[var(--space-1)]">
      <div className="flex items-center justify-between gap-[var(--space-3)] pb-[var(--space-2)]">
        <h2 id="home-attention-title" className="font-display text-[18px] font-semibold text-ink">
          {A.title}
        </h2>
        <button type="button" onClick={onViewAll} className={linkButton}>
          {A.viewAll}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="py-[var(--space-3)] font-body text-[14px] text-ink-muted">{A.empty}</p>
      ) : (
        <ul className="flex flex-col">
          {items.slice(0, 4).map((item) => (
            <li key={`${item.type}-${item.id}`} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="daab-focus-ring flex w-full flex-wrap items-center gap-x-[var(--space-4)] gap-y-[var(--space-2)] rounded-field py-[var(--space-3)] text-start hover:bg-[color-mix(in_srgb,var(--ink)_3%,transparent)]"
              >
                {/* Phones: name on its own line, amount and status below. Wider: one row like Figma. */}
                <span className="flex min-w-0 basis-full flex-col gap-0.5 min-[600px]:basis-0 min-[600px]:flex-1">
                  <span className="font-body text-[14px] font-medium text-ink min-[600px]:truncate">
                    {item.type === 'invoice' ? `${t.dashboard.search.invoice} ${item.title}` : item.title} · {item.party}
                  </span>
                  <span className="font-body text-[12px] text-ink-muted">{detail(item)}</span>
                </span>
                <span className="shrink-0 font-display text-[15px] font-semibold text-ink max-[599px]:me-auto" dir={moneyDir(lang)}>
                  {formatMoney(item.amount, item.currency, lang, t.dashboard.currency)}
                </span>
                <Badge status={item.status} className="shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- Search results (top bar search on Home) ----------

function SearchResults({ query, tasks, contracts, invoices, onOpenInvoice, onOpenContract, onOpenTasks }: { query: string } & Pick<HomeScreenProps, 'tasks' | 'contracts' | 'invoices' | 'onOpenInvoice' | 'onOpenContract' | 'onOpenTasks'>) {
  const { t } = useLanguage();
  const S = t.dashboard.search;
  const q = query.trim().toLowerCase();
  const results = [
    ...invoices
      .filter((i) => `${i.invoiceNumber} ${i.client.name}`.toLowerCase().includes(q))
      .map((i) => ({ key: `i-${i.id}`, kind: S.invoice, label: `${i.invoiceNumber} · ${i.client.name}`, open: () => onOpenInvoice(i.id) })),
    ...contracts
      .filter((c) => `${c.title} ${c.firstParty.name} ${c.secondParty.name}`.toLowerCase().includes(q))
      .map((c) => ({ key: `c-${c.id}`, kind: S.contract, label: `${c.title} · ${c.secondParty.name}`, open: () => onOpenContract(c.id) })),
    ...tasks
      .filter((task) => task.title.toLowerCase().includes(q))
      .map((task) => ({ key: `t-${task.id}`, kind: S.task, label: task.title, open: onOpenTasks })),
  ].slice(0, 12);

  return (
    <Card labelledBy="home-search-title" className="gap-[var(--space-2)]">
      <h2 id="home-search-title" className="font-display text-[18px] font-semibold text-ink">
        {S.title(query.trim())}
      </h2>
      {results.length === 0 ? (
        <p className="font-body text-[14px] text-ink-muted">{S.empty}</p>
      ) : (
        <ul className="flex flex-col">
          {results.map((r) => (
            <li key={r.key} className="border-b border-line last:border-b-0">
              <button type="button" onClick={r.open} className="daab-focus-ring flex w-full items-center justify-between gap-[var(--space-3)] rounded-field py-[var(--space-3)] text-start hover:bg-[color-mix(in_srgb,var(--ink)_3%,transparent)]">
                <span className="truncate font-body text-[14px] font-medium text-ink" dir="auto">
                  {r.label}
                </span>
                <span className="shrink-0 font-body text-[12px] text-ink-muted">{r.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- Screen ----------

export function HomeScreen(props: HomeScreenProps) {
  const { tasks, contracts, invoices, firstName, searchQuery, onOpenInvoice, onOpenContract, onOpenInvoices, onOpenTasks } = props;
  const { t, lang } = useLanguage();
  const D = t.dashboard;

  const now = useMemo(() => new Date(), []);
  const { profile } = useOnboardingProfile(props.ownerKey);
  const { library } = useContractLibrary(props.ownerKey);
  const { memory, save: saveMemory } = useSuggestionMemory(props.ownerKey);
  const thresholds = thresholdsOf(profile);
  const model = useMemo(() => buildHomeModel(tasks, contracts, invoices, now, thresholds.endingDays), [tasks, contracts, invoices, now, thresholds.endingDays]);
  const suggestions = visibleSuggestions(
    findSuggestions({ contracts, invoices, events: props.clientEvents, clearedEvents: props.clearedEvents, rules: profile.rules, thresholds, savedTemplates: library.templates.length, channel: profile.contactChannel, optedOut: props.optedOut }, now),
    memory,
    now,
  );
  const money = (n: number) => formatMoney(n, model.currency, lang, D.currency);

  const openAttention = (item: AttentionItem) => (item.type === 'invoice' ? onOpenInvoice(item.id) : onOpenContract(item.id));

  return (
    <div className="flex flex-col gap-[var(--space-6)]">
      <div className="flex flex-col gap-[6px] max-[599px]:hidden">
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[36px]">{D.greeting(periodOfDay(now), firstName)}</h1>
        <p className="font-body text-[15px] text-ink-muted">{D.summary(model.tasksToday, model.overdueCount, model.contractsEndingSoon)}</p>
      </div>

      {searchQuery.trim() && <SearchResults query={searchQuery} {...props} />}

      {/* Phones (Figma 09): the unpaid card first and full width, then tasks and income side by side. */}
      <div className="grid grid-cols-2 gap-[var(--space-3)] min-[600px]:gap-[var(--space-4)] min-[1400px]:grid-cols-4">
        <MetricCard label={D.tasks.label} value={formatNumber(model.tasksToday)} note={model.urgentToday ? D.tasks.urgent(model.urgentToday) : D.tasks.noneUrgent} noteTone={model.urgentToday ? 'brand' : 'muted'} className="max-[599px]:p-[18px]" />
        <MetricCard
          className="max-[599px]:hidden"
          label={D.contracts.label}
          value={formatNumber(model.contractsEndingSoon)}
          note={model.nearestContractDays === null ? D.contracts.none : D.contracts.nearest(model.nearestContractDays)}
          noteTone={model.nearestContractDays === null ? 'muted' : 'brand'}
        />
        <MetricCard
          className="max-[599px]:p-[18px]"
          label={D.income.label}
          value={<span dir={moneyDir(lang)}>{money(model.monthIncome)}</span>}
          note={model.incomeChangePct === null ? D.income.noComparison : D.income.vsLastMonth(model.incomeChangePct)}
          noteTone={model.incomeChangePct === null ? 'muted' : 'brand'}
        />
        <MetricCard
          tone="dark"
          className="max-[599px]:order-first max-[599px]:col-span-2"
          label={D.unpaid.label}
          value={<span dir={moneyDir(lang)}>{money(model.unpaidTotal)}</span>}
          note={model.unpaidCount ? D.unpaid.note(model.unpaidCount, model.overdueCount) : D.unpaid.none}
        />
      </div>

      <MorningCard
        key={props.ownerKey}
        ownerKey={props.ownerKey}
        now={now}
        tasks={tasks}
        attention={model.attention}
        events={props.clientEvents}
        clearedEvents={props.clearedEvents}
        channels={props.clientChannels}
        excluded={profile.excluded}
        contracts={props.contracts}
        invoices={props.invoices}
        onAddTask={props.onAddTask}
        onOpenInvoice={onOpenInvoice}
        onOpenNotifications={props.onOpenNotifications}
      />

      {props.mailAuto && <MailHandBackCard mailAuto={props.mailAuto} />}

      <div className="flex flex-col gap-[var(--space-4)] max-[599px]:flex-col-reverse xl:flex-row">
        <IncomeChart model={model} />
        <SuggestionsCard {...props} suggestions={suggestions} memory={memory} onMemory={saveMemory} />
      </div>

      <div className="flex flex-col gap-[var(--space-4)] xl:flex-row">
        <AttentionCard items={model.attention} onOpen={openAttention} onViewAll={onOpenInvoices} />
        <PaidDotsCard model={model} onOpenInvoices={onOpenInvoices} />
      </div>
    </div>
  );
}
