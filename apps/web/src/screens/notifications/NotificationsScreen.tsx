// Notifications page (Figma «14 — الإشعارات» desktop, «M16» phone). Every row comes from the user's own
// records (notificationsModel.ts); approving anything still goes through Dauob or the record itself,
// so nothing is sent from here. Read / dismissed / «لاحقًا» state lives on this device.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { Translations } from '../../i18n/translations';
import type { AppLanguage } from '../../i18n/translations';
import { Button, Checkbox, Chip, IconBack, IconContracts, IconDauob, IconInvoices, IconMore, IconTasks } from '../../ui';
import { formatDayMonth, formatFullDate, formatMoneyExact, formatTime } from '../../utils/format';
import { isoDay } from '../home/homeModel';
import {
  buildView,
  groupOf,
  type AppNotification,
  type NotificationCategory,
  type NotificationFilter,
  type NotificationState,
  type ViewItem,
} from './notificationsModel';

export interface NotificationsScreenProps {
  notifications: AppNotification[];
  state: NotificationState;
  now: Date;
  onMarkRead: (ids: string[]) => void;
  onDismiss: (id: string) => void;
  onSnooze: (id: string, today: string) => void;
  onSetAlert: (category: NotificationCategory, on: boolean) => void;
  onBack: () => void;
  onOpenInvoice: (id: string) => void;
  onOpenContract: (id: string) => void;
  onOpenTasks: () => void;
  /** Opens Dauob with a reminder request for this invoice (the draft is reviewed and approved there). */
  onReviewReminder: (client: string, invoiceNumber: string) => void;
  /** The owner reaches clients by phone only. */
  callsOnly?: boolean;
  /** Opens a message about a closing notice period for the owner to review and send. */
  onPrepareOutreach: (n: Extract<AppNotification, { kind: 'noticeDeadline' }>) => void;
  onOpenSettings: () => void;
  /** Dauob's brief of client conversations, above the list. */
  brief?: ReactNode;
}

const FILTERS: NotificationFilter[] = ['all', 'approval', 'tasks', 'contracts', 'invoices'];
const ALERTS: NotificationCategory[] = ['tasks', 'invoices', 'contracts'];

type N = Translations['notifications'];

export function NotificationsScreen({
  notifications,
  state,
  now,
  onMarkRead,
  onDismiss,
  onSnooze,
  onSetAlert,
  onBack,
  onOpenInvoice,
  onOpenContract,
  onOpenTasks,
  onReviewReminder,
  callsOnly = false,
  onPrepareOutreach,
  onOpenSettings,
  brief,
}: NotificationsScreenProps) {
  const { t, lang } = useLanguage();
  const T = t.notifications;
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const today = isoDay(now);

  const view = useMemo(() => buildView(notifications, state, filter, unreadOnly, now), [notifications, state, filter, unreadOnly, now]);
  const unreadIds = useMemo(
    () => buildView(notifications, state, 'all', true, now).groups.flatMap((g) => g.items.map((i) => i.notification.id)),
    [notifications, state, now],
  );
  const markAllRead = () => onMarkRead(unreadIds);

  const summaryList = useMemo(() => {
    const phrases = view.awaiting.map((n) =>
      n.kind === 'invoiceOverdue' ? T.summary.invoiceItem(n.invoiceNumber) : n.kind === 'contractEnding' || n.kind === 'noticeDeadline' ? T.summary.contractItem(n.party || n.title) : '',
    ).filter(Boolean);
    const shown = phrases.length > 3 ? [...phrases.slice(0, 2), T.summary.more(phrases.length - 2)] : phrases;
    return new Intl.ListFormat(lang === 'ar' ? 'ar' : 'en', { type: 'conjunction' }).format(shown);
  }, [view.awaiting, T.summary, lang]);

  const open = (n: AppNotification) => {
    onMarkRead([n.id]);
    if (n.kind === 'invoiceOverdue' || n.kind === 'paymentReceived') onOpenInvoice(n.invoiceId);
    else if (n.kind === 'contractEnding' || n.kind === 'noticeDeadline') onOpenContract(n.contractId);
    else if (n.kind === 'dailySummary' || n.kind === 'taskOverdue' || n.kind === 'taskDue' || n.kind === 'taskBacklog') onOpenTasks();
    // Dauob activity has no single record to open; opening it only marks it read.
  };

  const showApproval = () => {
    setFilter('approval');
    setUnreadOnly(false);
  };

  return (
    <div className="flex flex-col gap-[var(--space-4)] min-[600px]:gap-[var(--space-6)]">
      {/* Phone header (M16): back and a menu for the page actions. */}
      <div className="flex items-center justify-between min-[600px]:hidden">
        <button
          type="button"
          onClick={onBack}
          aria-label={T.back}
          title={T.back}
          className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface-raised text-ink"
        >
          <IconBack size={22} />
        </button>
        <MoreMenu
          T={T}
          unreadOnly={unreadOnly}
          canMarkRead={view.unreadCount > 0}
          onMarkAllRead={markAllRead}
          onToggleUnread={() => setUnreadOnly((v) => !v)}
          onOpenSettings={onOpenSettings}
        />
      </div>

      <header className="flex flex-col gap-[var(--space-4)] min-[600px]:flex-row min-[600px]:items-end min-[600px]:justify-between">
        <div className="flex min-w-0 flex-col gap-[var(--space-1)] min-[600px]:gap-[6px]">
          <h1 className="font-display text-[24px] font-bold leading-tight text-ink min-[600px]:text-[32px]">{T.title}</h1>
          <p className="font-body text-[14px] text-ink-muted min-[600px]:text-[15px]">{T.subtitle(view.unreadCount, view.awaitingCount)}</p>
        </div>
        <Button variant="secondary" onClick={markAllRead} disabled={view.unreadCount === 0} className="max-[599px]:hidden">
          {T.markAllRead}
        </Button>
      </header>

      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <div
          role="group"
          aria-label={T.filtersLabel}
          className="-mx-[var(--space-4)] flex min-w-0 gap-[var(--space-2)] overflow-x-auto px-[var(--space-4)] py-1 [scrollbar-width:none] min-[600px]:mx-0 min-[600px]:flex-wrap min-[600px]:overflow-visible min-[600px]:px-0"
        >
          {FILTERS.map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => setFilter(f)} className="shrink-0">
              {T.filters[f]}
            </Chip>
          ))}
        </div>
        <Chip selected={unreadOnly} onClick={() => setUnreadOnly((v) => !v)} className="shrink-0 max-[599px]:hidden">
          {T.unreadOnly}
        </Chip>
      </div>

      {/* Phone: Dauob's summary as a tint card above the list (M16). */}
      {view.awaitingCount > 0 && (
        <section className="daab-breathe flex flex-col gap-[6px] rounded-[20px] bg-tint p-[var(--space-4)] text-on-tint min-[600px]:hidden">
          <h2 className="font-display text-[15px] font-semibold">{T.summary.phoneTitle(view.awaitingCount)}</h2>
          <p className="font-body text-[13px] leading-relaxed">{T.summary.phoneBody(summaryList)}</p>
          {filter !== 'approval' && (
            <button type="button" onClick={showApproval} className="daab-focus-ring -my-2 min-h-[var(--size-control)] self-start rounded-field font-body text-[13px] font-medium underline">
              {T.summary.show}
            </button>
          )}
        </section>
      )}

      {brief}

      <div className="grid grid-cols-1 items-start gap-[var(--space-4)] xl:grid-cols-12">
        <section
          aria-label={T.title}
          className="flex min-w-0 flex-col rounded-[22px] bg-surface-raised px-[18px] pt-[18px] pb-1 min-[600px]:rounded-card min-[600px]:p-[var(--space-6)] xl:col-span-8"
        >
          {view.total === 0 ? (
            <div className="flex flex-col items-center gap-[var(--space-2)] py-[var(--space-10,40px)] text-center">
              <p className="font-display text-[16px] font-semibold text-ink">{T.empty.title}</p>
              <p className="max-w-[360px] font-body text-[14px] text-ink-muted">{T.empty.body}</p>
            </div>
          ) : view.groups.length === 0 ? (
            <div className="flex flex-col items-center gap-[var(--space-3)] py-[var(--space-8,32px)] text-center">
              <p className="font-body text-[14px] text-ink-muted">{T.emptyFiltered}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  setFilter('all');
                  setUnreadOnly(false);
                }}
              >
                {T.showAll}
              </Button>
            </div>
          ) : (
            view.groups.map(({ group, items }, gi) => (
              <div key={group} className={gi === 0 ? '' : 'pt-[20px] min-[600px]:pt-[var(--space-6)]'}>
                <h2 className="flex items-center gap-[var(--space-2)] pb-[2px] min-[600px]:pb-1">
                  <span className="font-display text-[16px] font-semibold text-ink">{T.groups[group]}</span>
                  <span
                    className={`rounded-pill px-[var(--space-2)] py-[2px] font-display text-[12px] font-semibold ${
                      group === 'today' ? 'bg-tint text-brand-text' : 'bg-line text-ink'
                    }`}
                  >
                    {items.length}
                  </span>
                </h2>
                <ul>
                  {items.map((item, i) => (
                    <NotificationRow
                      key={item.notification.id}
                      item={item}
                      last={i === items.length - 1 && gi === view.groups.length - 1}
                      lang={lang}
                      t={t}
                      now={now}
                      onOpen={() => open(item.notification)}
                      callsOnly={callsOnly}
                      onPrimary={() => {
                        const n = item.notification;
                        onMarkRead([n.id]);
                        // By calls only: nothing is drafted, the record opens.
                        if (callsOnly && n.kind === 'noticeDeadline') return open(n);
                        if (n.kind === 'invoiceOverdue') onReviewReminder(n.client, n.invoiceNumber); else if (n.kind === 'noticeDeadline') onPrepareOutreach(n);
                        else if (n.kind === 'contractEnding') onOpenContract(n.contractId);
                      }}
                      onSecondary={() => {
                        const n = item.notification;
                        if (n.kind === 'invoiceOverdue') onSnooze(n.id, today);
                        else onDismiss(n.id);
                      }}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>

        {/* Side column: beside the list at xl, below it on tablets, hidden on phones (M16). */}
        <aside className="flex flex-col gap-[var(--space-4)] max-[599px]:hidden xl:col-span-4">
          <section className={`flex flex-col items-start gap-[var(--space-3)] rounded-card border border-line bg-sidebar p-[var(--space-6)] ${view.awaitingCount > 0 ? 'daab-breathe' : ''}`}>
            <h2 className="flex items-center gap-[var(--space-2)] font-display text-[16px] font-semibold text-on-dark">
              <IconDauob className="text-on-dark" />
              {T.summary.title}
            </h2>
            <p className="font-body text-[14px] leading-relaxed text-on-dark">
              {view.awaitingCount > 0 ? T.summary.body(view.awaitingCount, summaryList) : T.summary.none}
            </p>
            {view.awaitingCount > 0 && filter !== 'approval' && <Button onClick={showApproval}>{T.summary.show}</Button>}
          </section>

          <section className="flex flex-col gap-1 rounded-card bg-surface-raised p-[var(--space-6)]">
            <h2 className="font-display text-[16px] font-semibold text-ink">{T.alerts.title}</h2>
            <ul>
              {ALERTS.map((category) => (
                <li key={category} className="border-b border-line">
                  <Checkbox
                    checked={state.alerts[category]}
                    onChange={(e) => onSetAlert(category, e.target.checked)}
                    className="w-full py-[var(--space-1)]"
                    label={<AlertText title={T.alerts[category].title} hint={T.alerts[category].hint} />}
                  />
                </li>
              ))}
              <li>
                <Checkbox
                  checked={false}
                  disabled
                  className="w-full cursor-not-allowed py-[var(--space-1)] opacity-60"
                  label={<AlertText title={T.alerts.dailyEmail.title} hint={`${T.alerts.dailyEmail.hint} · ${T.alerts.notAvailable}`} />}
                />
              </li>
            </ul>
            <button
              type="button"
              onClick={onOpenSettings}
              className="daab-focus-ring -mb-2 min-h-[var(--size-control)] self-start rounded-field text-start font-body text-[13px] font-medium text-brand-text hover:underline"
            >
              {T.alerts.manage}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}

function AlertText({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-[2px] py-[var(--space-2)]">
      <span className="font-body text-[14px] font-medium text-ink">{title}</span>
      <span className="font-body text-[12px] text-ink-muted">{hint}</span>
    </span>
  );
}

function iconFor(n: AppNotification): ReactNode {
  if (n.kind === 'dailySummary' || n.kind === 'invoiceOverdue' || n.kind === 'dauobActivity') return <IconDauob size={20} />;
  if (n.kind === 'contractEnding' || n.kind === 'noticeDeadline') return <IconContracts size={20} />;
  if (n.kind === 'paymentReceived') return <IconInvoices size={20} />;
  return <IconTasks size={20} />;
}

function texts(n: AppNotification, t: Translations, lang: AppLanguage): { title: string; body: string } {
  const I = t.notifications.items;
  switch (n.kind) {
    case 'dailySummary':
      return { title: I.dailyTitle, body: n.tasks + n.invoices + n.drafts ? I.dailyBody(n.tasks, n.invoices, n.drafts) : I.dailyNone };
    case 'invoiceOverdue':
      return n.reminder === 'ready'
        ? { title: I.invoiceOverdueTitle(n.invoiceNumber), body: I.invoiceOverdueBody(n.client, n.days) }
        : { title: I.invoiceLateTitle(n.invoiceNumber), body: I.invoiceLateBody(n.client, n.days, n.reminder) };
    case 'contractEnding':
      return { title: I.contractEndingTitle(n.party || n.title, n.days), body: I.contractEndingBody(formatFullDate(n.endDate, lang)) };
    case 'noticeDeadline':
      return { title: I.noticeTitle(n.party || n.title, n.days), body: I.noticeBody(formatFullDate(n.endDate, lang), formatFullDate(n.deadline, lang)) };
    case 'taskBacklog':
      return { title: I.backlogTitle(n.count), body: I.backlogBody };
    case 'taskOverdue':
      return { title: I.taskOverdueTitle(n.title), body: I.taskOverdueBody(n.days) };
    case 'taskDue': {
      const time = n.dueTime ? formatTime(new Date(`${n.at.slice(0, 10)}T${n.dueTime}:00`), lang) : null;
      return { title: I.taskDueTitle(n.title), body: time ? I.taskDueBodyAt(time) : I.taskDueBodyToday };
    }
    case 'paymentReceived':
      return {
        title: I.paymentTitle(n.client),
        body: I.paymentBody(n.invoiceNumber, `⁦${formatMoneyExact(n.amount, n.currency, lang, t.dashboard.currency)}⁩`, n.full),
      };
    case 'dauobActivity':
      return {
        title: n.activity.kind === 'contractDrafted' ? I.contractDraftedTitle : n.activity.kind === 'note' ? I.noteTitle : I.contractReadTitle,
        body: t.dauob.activity.entry[n.activity.kind](n.activity.subject ?? ''),
      };
  }
}

function NotificationRow({
  item,
  callsOnly,
  last,
  lang,
  t,
  now,
  onOpen,
  onPrimary,
  onSecondary,
}: {
  item: ViewItem;
  callsOnly: boolean;
  last: boolean;
  lang: AppLanguage;
  t: Translations;
  now: Date;
  onOpen: () => void;
  onPrimary: () => void;
  onSecondary: () => void;
}) {
  const T = t.notifications;
  const { notification: n, unread, awaiting } = item;
  const { title, body } = texts(n, t, lang);
  const group = groupOf(n.at, now);
  const recent = group === 'today' || group === 'yesterday';
  const isNew = !n.hasTime && group === 'today' && unread && n.needsApproval;
  const when = n.hasTime ? (recent ? formatTime(n.at, lang) : formatDayMonth(n.at, lang)) : isNew ? T.isNew : recent ? '' : formatDayMonth(n.at, lang);
  const actions =
    callsOnly && n.kind === 'noticeDeadline'
      ? { primary: T.actions.openRecord, secondary: T.actions.dismiss }
      : n.kind === 'invoiceOverdue'
      ? { primary: T.actions.reviewDraft, secondary: T.actions.later }
      : n.kind === 'contractEnding'
        ? { primary: T.actions.reviewRenewal, secondary: T.actions.dismiss }
        : n.kind === 'noticeDeadline'
          ? { primary: T.actions.prepareOutreach, secondary: T.actions.dismiss }
          : null;

  return (
    <li className={`relative flex items-start gap-[var(--space-3)] py-[var(--space-4)] min-[600px]:gap-[var(--space-4)] ${last ? '' : 'border-b border-line'}`}>
      <span
        aria-hidden="true"
        className={`relative flex size-10 shrink-0 items-center justify-center rounded-pill text-ink-muted ${n.kind === 'paymentReceived' ? 'bg-success-bg' : 'bg-tint'}`}
      >
        {iconFor(n)}
        {unread && <span className="absolute -top-[3px] -end-[3px] size-3 rounded-pill bg-brand ring-2 ring-surface-raised" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* The title button covers the row so the whole row opens the record; action buttons sit above it. */}
        <button
          type="button"
          onClick={onOpen}
          className="daab-focus-ring rounded-field text-start font-body text-[15px] font-medium leading-snug text-ink after:absolute after:inset-0 after:content-[''] hover:underline"
        >
          {unread && <span className="sr-only">{T.unread}: </span>}
          {title}
        </button>
        <p className="font-body text-[13px] leading-relaxed text-ink-muted">{body}</p>
        {actions && awaiting && (
          <div className="relative z-10 flex flex-wrap gap-[var(--space-2)] pt-[var(--space-2)]">
            <Button onClick={onPrimary}>
              <span className="max-[599px]:hidden">{actions.primary}</span>
              <span className="min-[600px]:hidden">{T.actions.review}</span>
            </Button>
            <Button variant="secondary" onClick={onSecondary}>
              {actions.secondary}
            </Button>
          </div>
        )}
      </div>
      {when && (
        <span className={`shrink-0 whitespace-nowrap font-body text-[13px] font-medium ${isNew ? 'text-brand-text' : 'text-ink-muted'}`}>{when}</span>
      )}
    </li>
  );
}

function MoreMenu({
  T,
  unreadOnly,
  canMarkRead,
  onMarkAllRead,
  onToggleUnread,
  onOpenSettings,
}: {
  T: N;
  unreadOnly: boolean;
  canMarkRead: boolean;
  onMarkAllRead: () => void;
  onToggleUnread: () => void;
  onOpenSettings: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const item = 'daab-focus-ring flex min-h-[var(--size-control)] w-full items-center rounded-field px-[var(--space-3)] text-start font-body text-[14px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] disabled:opacity-50';
  const run = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={T.more}
        title={T.more}
        aria-expanded={open}
        className="daab-focus-ring inline-flex size-[var(--size-control)] items-center justify-center rounded-pill bg-surface-raised text-ink"
      >
        <IconMore size={22} strokeWidth={1.65} />
      </button>
      {open && (
        <div className="absolute top-full end-0 z-30 mt-[var(--space-2)] flex w-[240px] flex-col rounded-[20px] bg-surface-raised p-[var(--space-2)] shadow-xl ring-1 ring-line">
          <button type="button" className={item} onClick={run(onMarkAllRead)} disabled={!canMarkRead}>
            {T.markAllRead}
          </button>
          <button type="button" className={item} aria-pressed={unreadOnly} onClick={run(onToggleUnread)}>
            {unreadOnly ? T.showAll : T.unreadOnly}
          </button>
          <button type="button" className={item} onClick={run(onOpenSettings)}>
            {T.alerts.manage}
          </button>
        </div>
      )}
    </div>
  );
}
