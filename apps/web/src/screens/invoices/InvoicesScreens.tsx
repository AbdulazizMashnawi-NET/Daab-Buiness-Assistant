// Invoices list — Figma «05 — الفواتير» (desktop) and «M09 — الفواتير» (phone).
// Maths lives in invoicesModel.ts; this file only lays it out.
import type { OutboundSend } from '../../hooks/useOutboundSend';
import { Plus } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { useLanguage } from '../../context/LanguageContext';
import type { Invoice } from '../../types/business';
import { Badge, Button, Chip, IconDauob } from '../../ui';
import { formatDayMonth, formatMoney, formatMonth, moneyDir, plainMoneyText } from '../../utils/format';
import { invoiceRemaining } from '../home/homeModel';
import { daysOverdue, filterInvoices, invoiceBucket, paidOn, reminderQueue, summarizeInvoices, type InvoiceFilter } from './invoicesModel';
import { netTotal } from '../../utils/invoiceAdjustments';

const PAGE = 10;
const FILTERS: InvoiceFilter[] = ['all', 'overdue', 'due', 'paid'];

/** Status pill for an invoice: overdue with its days, due (or part paid), paid, or a neutral draft / cancelled pill. */
export function InvoiceStatusBadge({ invoice, todayIso }: { invoice: Invoice; todayIso: string }) {
  const { t } = useLanguage();
  const I = t.invoicesUi;
  const bucket = invoiceBucket(invoice, todayIso);
  if (bucket === 'overdue') return <Badge status="overdue">{I.overdueBadge(Math.max(1, daysOverdue(invoice, todayIso)))}</Badge>;
  if (bucket === 'due') return <Badge status="due">{invoice.status === 'partially_paid' ? I.partial : undefined}</Badge>;
  if (bucket === 'paid') return <Badge status="paid" />;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-pill bg-line px-[var(--space-3)] py-[var(--space-1)] font-body text-[length:var(--text-size-caption)] font-medium text-ink">
      {invoice.status === 'draft' ? I.draft : I.cancelled}
    </span>
  );
}

function SummaryCard({ label, amount, hint, dark = false, className = '', children }: { label: string; amount?: string; hint?: string; dark?: boolean; className?: string; children?: ReactNode }) {
  const { lang } = useLanguage();
  return (
    <div className={`@container flex min-w-0 flex-col gap-[var(--space-2)] rounded-card p-[18px] min-[600px]:p-[var(--space-6)] ${dark ? 'bg-sidebar' : 'bg-surface-raised'} ${className}`}>
      <p className={`font-body text-[13px] min-[600px]:text-[14px] ${dark ? 'text-on-dark-muted' : 'text-ink-muted'}`}>{label}</p>
      {amount !== undefined && (
        <p
          dir={moneyDir(lang)}
          className={`whitespace-nowrap text-start font-display font-bold leading-tight ${dark ? 'text-[min(34px,13cqi)] text-brand min-[600px]:text-[min(32px,13cqi)]' : 'text-[min(20px,12cqi)] text-ink min-[600px]:text-[min(32px,13cqi)]'}`}
        >
          {amount}
        </p>
      )}
      {hint && <p className={`font-body text-[12px] min-[600px]:text-[13px] ${dark ? 'text-on-dark' : 'text-ink-muted'}`}>{hint}</p>}
      {children}
    </div>
  );
}

export interface InvoicesListProps {
  send: OutboundSend;
  invoices: Invoice[];
  todayIso: string;
  query?: string;
  loading?: boolean;
  error?: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
}

export function InvoicesList({ send, invoices, todayIso, query = '', loading = false, error = null, onOpen, onNew }: InvoicesListProps) {
  const { t, lang } = useLanguage();
  const I = t.invoicesUi;
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [reminders, setReminders] = useState<Invoice[] | null>(null);

  const summary = summarizeInvoices(invoices, todayIso);
  const rows = filterInvoices(invoices, filter, todayIso, query);
  const shown = rows.slice(0, limit);
  const queue = reminderQueue(invoices, todayIso);
  const money = (n: number, currency = summary.currency) => formatMoney(n, currency, lang, t.dashboard.currency);
  const [y, m] = todayIso.split('-').map(Number);
  const monthLabel = `${formatMonth(new Date(y, m - 1, 1), lang)} ${y}`;

  useEffect(() => setLimit(PAGE), [filter, query]);

  const rowAction = (inv: Invoice) => {
    const bucket = invoiceBucket(inv, todayIso);
    if (bucket === 'overdue')
      return (
        <button
          type="button"
          onClick={() => setReminders([inv])}
          aria-label={I.remindFor(inv.invoiceNumber, inv.client.name)}
          className="daab-focus-ring relative inline-flex h-[36px] items-center rounded-pill border border-line bg-surface-raised px-[18px] font-body text-[15px] font-medium text-ink before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] hover:bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface-raised))]"
        >
          {I.remind}
        </button>
      );
    if (bucket === 'paid')
      return (
        <button
          type="button"
          onClick={() => onOpen(inv.id)}
          aria-label={I.viewReceiptFor(inv.invoiceNumber)}
          className="daab-focus-ring min-h-[44px] rounded-field font-body text-[13px] font-medium text-brand-text hover:underline"
        >
          {I.viewReceipt}
        </button>
      );
    return <span aria-hidden="true" className="font-body text-[14px] text-ink-muted">—</span>;
  };

  const metaLine = (inv: Invoice) => {
    const bucket = invoiceBucket(inv, todayIso);
    if (bucket === 'paid') return I.paidOn(formatDayMonth(paidOn(inv), lang));
    if (bucket === 'overdue') return I.dueWas(formatDayMonth(inv.dueDate, lang));
    return I.dueOn(formatDayMonth(inv.dueDate, lang));
  };

  return (
    <div className="flex flex-col gap-[var(--space-4)] min-[600px]:gap-[var(--space-6)]">
      <header className="flex items-start justify-between gap-[var(--space-4)] min-[600px]:items-end">
        <div className="flex min-w-0 flex-col gap-[6px]">
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]">{t.ui.nav.invoices}</h1>
          <p className="font-body text-[14px] text-ink-muted min-[600px]:text-[15px]">{I.summary(monthLabel, summary.count)}</p>
        </div>
        <span className="hidden shrink-0 min-[600px]:block">
          <Button onClick={onNew}>{I.newInvoice}</Button>
        </span>
        <button type="button" onClick={onNew} aria-label={I.newInvoice} className="daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-pill bg-brand text-on-brand min-[600px]:hidden">
          <Plus size={22} aria-hidden="true" />
        </button>
      </header>

      {/* Summary: overdue → due → paid → collection rate (phone: overdue hero, then due + paid). */}
      <section aria-label={I.collectionRate} className="grid grid-cols-2 gap-[12px] min-[600px]:gap-[var(--space-4)] xl:grid-cols-4">
        <SummaryCard
          dark
          className="col-span-2 min-[600px]:col-span-1"
          label={I.filters.overdue}
          amount={money(summary.overdue.amount)}
          hint={summary.overdue.count ? I.overdueHint(summary.overdue.count, Math.max(1, summary.overdue.oldestDays)) : I.noneOverdue}
        >
          {queue.length > 0 && (
            <div className="mt-[var(--space-1)] min-[600px]:hidden">
              <Button onClick={() => setReminders(queue)}>{I.remindAll(queue.length)}</Button>
            </div>
          )}
        </SummaryCard>
        <SummaryCard
          label={I.filters.due}
          amount={money(summary.due.amount)}
          hint={summary.due.nextDue ? undefined : I.noneDue}
        >
          {/* Phone shows the short form («تستحق 29 نوفمبر») like M09. */}
          {summary.due.nextDue && (
            <>
              <p className="font-body text-[12px] text-ink-muted min-[600px]:hidden">{I.dueHintShort(formatDayMonth(summary.due.nextDue, lang))}</p>
              <p className="hidden font-body text-[13px] text-ink-muted min-[600px]:block">{I.dueHint(summary.due.count, formatDayMonth(summary.due.nextDue, lang))}</p>
            </>
          )}
        </SummaryCard>
        <SummaryCard label={I.filters.paid} amount={money(summary.paid.amount)} hint={I.invoicesCount(summary.paid.count)} />
        <SummaryCard className="hidden min-[600px]:flex" label={I.collectionRate}>
          {summary.collectionRate === null ? (
            <p className="font-body text-[14px] text-ink-muted">{I.collectionNone}</p>
          ) : (
            <>
              <p className="font-display text-[min(32px,13cqi)] font-bold leading-tight text-ink">
                <span className="sr-only">{I.collectionRate}: </span>
                <bdi dir="ltr">{summary.collectionRate}%</bdi>
              </p>
              <div
                role="progressbar"
                aria-label={I.collectionRate}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={summary.collectionRate}
                className="h-3 w-full max-w-[220px] overflow-hidden rounded-pill bg-tint"
              >
                <div className="h-full rounded-pill bg-brand" style={{ width: `${summary.collectionRate}%` }} />
              </div>
            </>
          )}
        </SummaryCard>
      </section>

      {queue.length > 0 && (
        <section aria-label={I.bannerTitle(queue.length)} className="hidden flex-wrap items-center justify-between gap-[var(--space-3)] rounded-[20px] bg-tint px-[20px] py-[var(--space-4)] text-on-tint min-[600px]:flex">
          <div className="flex min-w-0 flex-1 items-center gap-[12px]">
            <IconDauob className="shrink-0" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="font-display text-[15px] font-semibold">{I.bannerTitle(queue.length)}</p>
              <p className="font-body text-[13px]">{I.bannerBody}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReminders(queue)}
            className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center whitespace-nowrap rounded-pill bg-sidebar px-[var(--space-5)] font-body text-[15px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--sidebar)_85%,var(--on-dark))]"
          >
            {I.reviewReminders}
          </button>
        </section>
      )}

      {/* Filters: chips on tablet / desktop, a segmented control on phones (M09). */}
      <div role="group" aria-label={I.filtersLabel} className="hidden flex-wrap gap-[var(--space-2)] min-[600px]:flex">
        {FILTERS.map((f) => (
          <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>
            {I.filters[f]} · {summary.counts[f]}
          </Chip>
        ))}
      </div>
      <div role="group" aria-label={I.filtersLabel} className="flex gap-[var(--space-1)] rounded-pill bg-surface-raised p-[var(--space-1)] min-[600px]:hidden">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`daab-focus-ring min-h-[44px] min-w-0 flex-1 rounded-pill px-[var(--space-2)] font-body text-[14px] font-medium ${filter === f ? 'bg-ink text-surface-raised' : 'text-ink'}`}
          >
            {I.filters[f]}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-danger">{error}</p>}

      <section aria-label={t.ui.nav.invoices} className="rounded-card bg-surface-raised px-[18px] py-[var(--space-1)] min-[600px]:px-[var(--space-6)] min-[600px]:py-[var(--space-2)]">
        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_120px_120px_130px_130px_130px] items-center gap-[var(--space-4)] border-b border-line py-[14px] font-body text-[13px] font-medium text-ink-muted lg:grid">
          <span>{I.columns.invoice}</span>
          <span>{I.columns.issued}</span>
          <span>{I.columns.due}</span>
          <span>{I.columns.amount}</span>
          <span>{I.columns.status}</span>
          <span />
        </div>
        {loading && invoices.length === 0 ? null : rows.length === 0 ? (
          <p className="py-[var(--space-6)] font-body text-[15px] text-ink-muted">{invoices.length ? I.emptyFiltered : I.empty}</p>
        ) : (
          <ul>
            {shown.map((inv) => {
              const bucket = invoiceBucket(inv, todayIso);
              const amount = bucket === 'due' || bucket === 'overdue' ? invoiceRemaining(inv) : netTotal(inv);
              return (
                <li key={inv.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[12px] gap-y-[var(--space-2)] border-b border-line py-[12px] last:border-b-0 lg:grid-cols-[minmax(0,1fr)_120px_120px_130px_130px_130px] lg:gap-[var(--space-4)] lg:py-[14px]">
                  <button
                    type="button"
                    onClick={() => onOpen(inv.id)}
                    aria-label={I.openInvoice(inv.invoiceNumber, inv.client.name)}
                    className="daab-focus-ring flex min-h-[44px] min-w-0 flex-col items-start justify-center gap-0.5 rounded-field text-start"
                  >
                    <span className="w-full truncate font-body text-[14px] font-medium text-ink lg:text-[15px]"><bdi>{inv.client.name}</bdi></span>
                    <span className="w-full truncate font-body text-[12px] text-ink-muted">
                      <span className="lg:hidden">
                        <bdi>{inv.invoiceNumber}</bdi> · {metaLine(inv)}
                      </span>
                      <span className="hidden lg:inline">{I.invoiceNo(inv.invoiceNumber)}</span>
                    </span>
                  </button>
                  <span className="hidden font-body text-[14px] text-ink-muted lg:block">{formatDayMonth(inv.issueDate, lang)}</span>
                  <span className={`hidden font-body text-[14px] lg:block ${bucket === 'overdue' ? 'text-brand-text' : 'text-ink'}`}>{formatDayMonth(inv.dueDate, lang)}</span>
                  {/* Phone: amount over badge at the end side; desktop: their own columns. */}
                  <div className="flex flex-col items-end gap-[6px] lg:contents">
                    <span dir={moneyDir(lang)} className="whitespace-nowrap text-start font-display text-[14px] font-semibold text-ink">{money(amount, inv.currency)}</span>
                    <span className="lg:order-none">
                      <InvoiceStatusBadge invoice={inv} todayIso={todayIso} />
                    </span>
                  </div>
                  <div className="hidden lg:block">{rowAction(inv)}</div>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > shown.length && (
          <div className="border-t border-line py-[var(--space-3)]">
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="daab-focus-ring min-h-[44px] rounded-field font-body text-[14px] font-medium text-brand-text hover:underline">
              {I.showMore(Math.min(PAGE, rows.length - shown.length))}
            </button>
          </div>
        )}
      </section>

      <ReminderDialog send={send} queue={reminders} todayIso={todayIso} onClose={() => setReminders(null)} onEdit={(id) => { setReminders(null); onOpen(id); }} />
    </div>
  );
}

/** Dauob's reminder drafts, one overdue invoice at a time. Nothing is sent from Daab: «اعتمد وأرسل» opens the user's mail app. */
function ReminderDialog({ send, queue, todayIso, onClose, onEdit }: { send: OutboundSend; queue: Invoice[] | null; todayIso: string; onClose: () => void; onEdit: (id: string) => void }) {
  const { t, lang } = useLanguage();
  const I = t.invoicesUi;
  const S = t.dashboard.suggestions;
  const titleId = useId();
  const [index, setIndex] = useState(0);
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const current = queue?.[index];

  useEffect(() => {
    if (queue) setIndex(0);
  }, [queue]);
  useEffect(() => {
    setCopied(false);
    if (!current) return;
    setText(S.draft(current.invoiceNumber, formatMoney(invoiceRemaining(current), current.currency, lang, t.dashboard.currency), formatDayMonth(current.dueDate, lang)));
  }, [current, S, lang, t.dashboard.currency]);

  const approve = async () => {
    if (!current) return;
    if (current.client.email) {
      const at = index;
      send.approveReminder(current, { subject: S.emailSubject(current.invoiceNumber), body: text }, () => setIndex(at));
      setIndex(at + 1);
      return;
    }
    try {
      await navigator.clipboard.writeText(plainMoneyText(text));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <ResponsiveModal open={Boolean(queue)} onClose={onClose} titleId={titleId} title={I.dialogTitle} closeAriaLabel={I.close} icon={<IconDauob />}>
      {current ? (
        <div className="flex flex-col gap-[var(--space-4)]">
          {queue && queue.length > 1 && <p className="font-body text-[13px] text-ink-muted">{S.counter(index + 1, queue.length)}</p>}
          <p className="font-body text-[15px] font-medium leading-[1.65] text-ink">{S.reminder(current.invoiceNumber, current.client.name, Math.max(1, daysOverdue(current, todayIso)))}</p>
          <label className="flex flex-col gap-[var(--space-2)]">
            <span className="font-body text-[13px] font-medium text-ink-muted">{S.draftLabel}</span>
            <textarea
              rows={4}
              dir="auto"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="daab-focus-ring w-full resize-y rounded-field border border-line bg-surface-raised px-[var(--space-4)] py-[var(--space-3)] font-body text-[15px] leading-[1.7] text-ink focus:border-brand focus:outline-none"
            />
          </label>
          {!current.client.email && <p className="font-body text-[13px] text-ink-muted">{I.noEmail}</p>}
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <Button onClick={approve}>{current.client.email ? S.approveSend : copied ? S.copied : S.copy}</Button>
            <Button variant="secondary" onClick={() => onEdit(current.id)}>{S.edit}</Button>
            <Button variant="secondary" onClick={() => setIndex((i) => i + 1)}>{queue && index < queue.length - 1 ? I.next : I.done}</Button>
          </div>
          <p role="status" className="sr-only">{copied ? S.copied : ''}</p>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-[var(--space-4)]">
          <p className="font-body text-[15px] text-ink">{I.allDone}</p>
          <Button variant="secondary" onClick={onClose}>{I.close}</Button>
        </div>
      )}
    </ResponsiveModal>
  );
}
