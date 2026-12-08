// Invoice details — Figma «12 — تفاصيل الفاتورة» (desktop) and «M14 — تفاصيل الفاتورة» (phone).
// Maths lives in invoiceFormModel.ts; this file lays it out. «تنزيل PDF» prints InvoicePaper.
import { safeFileUrl } from '../../services/fileSafety';
import { ChevronLeft, MoreHorizontal, Paperclip } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { justFiledByDauob } from '../../utils/justFiled';
import { useLanguage } from '../../context/LanguageContext';
import type { Contract, Invoice } from '../../types/business';
import { Button, IconBack, IconDauob, Seal } from '../../ui';
import { canAdjust, netTotal, overpaidOf, type AdjustmentKind } from '../../utils/invoiceAdjustments';
import { formatDayMonth, formatDecimal, formatFullDate, formatMoneyExact, formatTime, moneyDir } from '../../utils/format';
import { invoiceQrPayload } from '../../utils/zatcaQr';
import { daysBetween, invoiceRemaining } from '../home/homeModel';
import { REMINDER_GRACE_DAYS } from '../dauob/dauobModel';
import { AdjustmentLines, AdjustmentList, NoteDialog } from './InvoiceNotes';
import { InvoicePaper } from './InvoicePaper';
import { InvoiceQr } from './InvoiceQr';
import { InvoiceStatusBadge } from './InvoicesScreens';
import { addDays, ACTIVITY, invoiceTimeline, needsReminder, reminderCount, termOf, type TimelineEvent } from './invoiceFormModel';

export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'other';

export interface InvoiceDetailProps {
  invoice: Invoice;
  contracts: Contract[];
  todayIso: string;
  /** Dauob's «remind about invoices» rule (onboarding / Dauob limits). */
  remindEnabled: boolean;
  onBack: () => void;
  /** Drafts only: an approved invoice is corrected with a note. */
  onEdit: () => void;
  onAdjust: (input: { kind: AdjustmentKind; amount: number; reason: string }) => void;
  onRecordPayment: (amount: number, date: string, method: PaymentMethod) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAttach: (file: File) => void;
  onOpenContract?: (id: string) => void;
  /** Approve a reminder: the parent opens it in the mail app and records it. */
  /** `reset` puts the draft back to waiting if the user undoes the send. */
  onApproveReminder: (subject: string, body: string, deadline: string, reset: () => void) => void;
}

const outlineButton =
  'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center rounded-pill border border-line bg-surface-raised px-[var(--space-5)] font-body text-[length:var(--text-size-body)] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface-raised))]';

export function InvoiceDetail(props: InvoiceDetailProps) {
  const { invoice: inv, contracts, todayIso, remindEnabled, onBack, onEdit, onAdjust, onRecordPayment, onDuplicate, onDelete, onAttach, onOpenContract, onApproveReminder } = props;
  const { t, lang } = useLanguage();
  const D = t.invoiceDetail;
  const I = t.invoicesUi;
  const money = (n: number) => formatMoneyExact(n, inv.currency, lang, t.dashboard.currency);
  const qrPayload = invoiceQrPayload(inv);

  const overdue = needsReminder(inv, todayIso);
  const daysLate = Math.max(1, -(daysBetween(todayIso, inv.dueDate) ?? 0));
  const daysLeft = daysBetween(todayIso, inv.dueDate) ?? 0;
  const remaining = invoiceRemaining(inv);
  const open = inv.status === 'pending' || inv.status === 'partially_paid' || inv.status === 'overdue';
  const contract = inv.relatedContractId ? contracts.find((c) => c.id === inv.relatedContractId) : undefined;
  const lastPayment = inv.paymentHistory[inv.paymentHistory.length - 1]?.date;

  // Reminder draft (overdue only). Its state resets when another invoice opens.
  const sent = reminderCount(inv);
  const lastReminder = [...(inv.activityHistory ?? [])].filter((a) => a.action === ACTIVITY.reminder).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
  const deadline = addDays(todayIso, REMINDER_GRACE_DAYS);
  const subject = D.reminderSubject(inv.invoiceNumber, sent + 1);
  const defaultBody = D.reminderBody(inv.invoiceNumber, money(remaining), formatDayMonth(inv.dueDate, lang), formatDayMonth(deadline, lang));
  const [draft, setDraft] = useState<{ status: 'pending' | 'editing' | 'approved' | 'dismissed'; body: string }>({ status: 'pending', body: defaultBody });
  useEffect(() => setDraft({ status: 'pending', body: defaultBody }), [inv.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A payment or a note changes what is owed: a waiting draft must not keep asking for the old amount.
  useEffect(() => setDraft((d) => (d.status === 'pending' ? { ...d, body: defaultBody } : d)), [remaining]); // eslint-disable-line react-hooks/exhaustive-deps
  const reminderPending = overdue && (draft.status === 'pending' || draft.status === 'editing');
  const approve = () => {
    onApproveReminder(subject.replace(/[⁦⁩]/g, ''), draft.body.replace(/[⁦⁩]/g, ''), deadline, () => setDraft((d) => ({ ...d, status: 'pending' })));
    setDraft((d) => ({ ...d, status: 'approved' }));
  };

  const [paying, setPaying] = useState(false);
  const [noting, setNoting] = useState(false);
  const isDraft = inv.status === 'draft';
  const net = netTotal(inv);
  const overpaid = overpaidOf(inv);
  // The one change an invoice takes: editing while it is a draft, a note once it is approved.
  const change = isDraft ? { label: D.edit, run: onEdit } : canAdjust(inv) ? { label: D.notes.button, run: () => setNoting(true) } : null;
  const fileRef = useRef<HTMLInputElement>(null);

  const dueText = inv.status === 'paid' && lastPayment ? I.paidOn(formatFullDate(lastPayment, lang)) : overdue ? I.dueWas(formatFullDate(inv.dueDate, lang)) : I.dueOn(formatFullDate(inv.dueDate, lang));
  const subline = D.subline(inv.client.name, money(net), dueText);

  const menu = (
    <ActionsMenu
      label={D.more}
      items={[
        ...(canAdjust(inv) ? [{ label: D.notes.button, onSelect: () => setNoting(true) }] : []),
        { label: D.duplicate, onSelect: onDuplicate },
        { label: D.attach, onSelect: () => fileRef.current?.click() },
        ...(isDraft ? [{ label: D.delete, onSelect: onDelete, destructive: true }] : []),
      ]}
    />
  );

  return (
    <div className="flex flex-col gap-[var(--space-4)] pb-[96px] min-[600px]:gap-[var(--space-6)] min-[600px]:pb-0">
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onAttach(file);
          e.target.value = '';
        }}
      />

      {/* Phone: back + more (M14). From 600px: breadcrumb (12). */}
      <div className="flex items-center justify-between min-[600px]:hidden">
        <button type="button" onClick={onBack} aria-label={D.back} title={D.back} className="daab-focus-ring inline-flex size-[var(--size-control)] items-center justify-center rounded-pill bg-surface-raised text-ink">
          <IconBack size={22} />
        </button>
        {menu}
      </div>
      <nav aria-label={D.breadcrumb} className="flex items-center gap-[var(--space-1)] font-body text-[13px] text-ink-muted max-[599px]:hidden">
        <button type="button" onClick={onBack} className="daab-focus-ring -my-3 min-h-[44px] rounded-field hover:text-ink hover:underline">
          {D.breadcrumb}
        </button>
        <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
        <span aria-current="page" dir="auto">{inv.client.name}</span>
      </nav>

      <header className={`flex flex-wrap items-end justify-between gap-[var(--space-4)] ${justFiledByDauob(inv) ? 'daab-dauob-pulse rounded-card' : ''}`}>
        <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
          <div className="flex flex-col-reverse items-start gap-[var(--space-3)] min-[600px]:flex-row min-[600px]:flex-wrap min-[600px]:items-center">
            <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[30px]">{I.invoiceNo(inv.invoiceNumber)}</h1>
            <InvoiceStatusBadge invoice={inv} todayIso={todayIso} />
          </div>
          <p className="font-body text-[14px] text-ink-muted min-[600px]:text-[15px]">
            <span className="min-[600px]:hidden">{[inv.client.name, money(net)].join(' · ')}</span>
            <span className="max-[599px]:hidden">{subline}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-2)] max-[599px]:hidden">
          <button type="button" onClick={() => window.print()} className={outlineButton}>{D.downloadPdf}</button>
          {change && <button type="button" onClick={change.run} className={outlineButton}>{change.label}</button>}
          {open && <Button onClick={() => setPaying(true)}>{D.recordPayment}</Button>}
          {menu}
        </div>
      </header>

      {/* Side by side only from 1360px: below that the document is too narrow for its item table. */}
      <div className="flex flex-col gap-[var(--space-4)] min-[1360px]:flex-row-reverse min-[1360px]:items-start">
        {/* Dauob panel: alert + reminder draft, facts, history. First on phones and tablets. */}
        <section aria-labelledby="inv-dauob" className="flex flex-col gap-[var(--space-4)] min-[600px]:gap-[var(--space-5)] min-[600px]:rounded-card min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-6)] min-[1360px]:w-[420px] min-[1360px]:shrink-0">
          <h2 id="inv-dauob" className="flex items-center gap-[10px] font-display text-[18px] font-semibold text-ink max-[599px]:sr-only">
            <IconDauob size={20} className="text-ink-muted" />
            {D.dauobTitle}
          </h2>

          {overdue && draft.status !== 'dismissed' ? (
            <ReminderPanel
              days={daysLate}
              second={sent > 0}
              lastReminder={lastReminder ? formatDayMonth(lastReminder.timestamp, lang) : null}
              email={inv.client.email ?? null}
              subject={subject}
              draft={draft}
              onEdit={() => setDraft((d) => ({ ...d, status: d.status === 'editing' ? 'pending' : 'editing' }))}
              onChange={(body) => setDraft((d) => ({ ...d, body }))}
              onApprove={approve}
              onDismiss={() => setDraft((d) => ({ ...d, status: 'dismissed' }))}
            />
          ) : (
            <StateAlert
              tone={inv.status === 'paid' ? 'success' : open ? 'neutral' : 'muted'}
              title={
                inv.status === 'paid'
                  ? D.paidTitle
                  : inv.status === 'draft'
                    ? D.draftTitle
                    : inv.status === 'cancelled'
                      ? D.cancelledTitle
                      : overdue
                        ? D.overdueTitle(daysLate)
                        : daysLeft === 0
                          ? D.dueToday
                          : D.dueTitle(daysLeft)
              }
              body={inv.status === 'paid' ? (lastPayment ? D.paidBody(formatDayMonth(lastPayment, lang)) : '') : inv.status === 'draft' ? D.draftBody : open && !overdue ? D.dueBody(remindEnabled) : ''}
            />
          )}

          <dl className="flex flex-col max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:px-[18px] max-[599px]:py-[var(--space-1)]">
            <Fact label={D.facts.client} className="max-[599px]:hidden">{inv.client.name}</Fact>
            <Fact label={D.facts.total}><span dir={moneyDir(lang)}>{money(inv.total)}</span></Fact>
            {net !== inv.total && <Fact label={D.notes.net}><span dir={moneyDir(lang)}>{money(net)}</span></Fact>}
            <Fact label={D.facts.paid}><span dir={moneyDir(lang)}>{money(inv.amountPaid ?? 0)}</span></Fact>
            <Fact label={D.facts.remaining}>
              <span dir={moneyDir(lang)} className={overdue ? 'font-semibold text-danger' : ''}>{money(remaining)}</span>
            </Fact>
            {overpaid > 0 && <Fact label={D.notes.owedBack}><span dir={moneyDir(lang)} className="font-semibold">{money(overpaid)}</span></Fact>}
            <Fact label={D.facts.due} className="min-[600px]:hidden" last={!contract}>{formatFullDate(inv.dueDate, lang)}</Fact>
            {contract && (
              <Fact label={D.facts.contract} last>
                {onOpenContract ? (
                  <button type="button" onClick={() => onOpenContract(contract.id)} className="daab-focus-ring -my-3 min-h-[44px] rounded-field text-end font-medium text-brand-text hover:underline">
                    {contract.title}
                  </button>
                ) : (
                  contract.title
                )}
              </Fact>
            )}
          </dl>

          <AdjustmentList invoice={inv} />

          {/* No payment provider is connected: the place is shown, and it does nothing. */}
          {open && (
            <section aria-labelledby="inv-pay-link" className="flex flex-col items-start gap-[var(--space-2)] max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:p-[18px]">
              <h3 id="inv-pay-link" className="font-display text-[15px] font-semibold text-ink">{D.payLink.title}</h3>
              <p id="inv-pay-link-why" className="font-body text-[13px] text-ink-muted">{D.payLink.notAvailable}</p>
              <button type="button" disabled aria-describedby="inv-pay-link-why" className="inline-flex min-h-[var(--size-control)] items-center rounded-pill border border-line px-[var(--space-5)] font-body text-[14px] font-medium text-ink-muted">
                {D.payLink.create}
              </button>
            </section>
          )}

          {/* Phone: the items as a list (M14); the full document is in the PDF. */}
          <section aria-labelledby="inv-items-phone" className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[18px] min-[600px]:hidden">
            <div className="flex items-center justify-between gap-[var(--space-3)]">
              <h2 id="inv-items-phone" className="font-display text-[20px] font-semibold text-ink">{D.itemsTitle}</h2>
              <button type="button" onClick={() => window.print()} className="daab-focus-ring -my-3 min-h-[44px] rounded-field font-body text-[13px] font-medium text-brand-text">
                {D.viewPdf}
              </button>
            </div>
            <ul className="flex flex-col">
              {inv.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-[var(--space-3)] border-b border-line py-[10px] last:border-b-0">
                  <span className="min-w-0 font-body text-[14px] text-ink" dir="auto">
                    {item.description}
                    {item.quantity !== 1 && <span className="text-ink-muted"> × {item.quantity}</span>}
                  </span>
                  <span className="shrink-0 font-body text-[14px] font-semibold text-ink">{formatDecimal(item.amount)}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Phone: the e-invoice QR, big enough to scan off the screen (M14). */}
          {qrPayload && (
            <section aria-labelledby="inv-qr-phone" className="flex flex-col items-center gap-[10px] rounded-card bg-surface-raised p-[18px] text-center min-[600px]:hidden">
              <h2 id="inv-qr-phone" className="font-display text-[15px] font-semibold text-ink">{D.doc.qr}</h2>
              <InvoiceQr payload={qrPayload} label={D.doc.qr} className="size-[176px]" />
              <p className="font-body text-[13px] text-ink-muted">{D.doc.qrHint}</p>
            </section>
          )}

          <div className="flex flex-col gap-[14px] max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:p-[18px]">
            <h3 className="font-display text-[15px] font-semibold text-ink">{D.historyTitle}</h3>
            <Timeline events={invoiceTimeline(inv, todayIso, reminderPending)} money={money} />
          </div>

          {inv.attachments.length > 0 && (
            <div className="flex flex-col gap-[var(--space-2)] max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:p-[18px]">
              <h3 className="font-display text-[15px] font-semibold text-ink">{D.attachmentsTitle(inv.attachments.length)}</h3>
              <ul className="flex flex-col gap-[var(--space-1)]">
                {inv.attachments.map((a) => (
                  <li key={a.id}>
                    {safeFileUrl(a.dataUrl) ? (
                      <a href={safeFileUrl(a.dataUrl)} download={a.name} className="daab-focus-ring inline-flex min-h-[44px] items-center gap-[var(--space-2)] rounded-field font-body text-[14px] text-brand-text hover:underline">
                        <Paperclip size={16} aria-hidden="true" />
                        <span dir="auto">{a.name}</span>
                      </a>
                    ) : (
                      <span className="inline-flex min-h-[44px] items-center gap-[var(--space-2)] font-body text-[14px] text-ink" dir="auto">
                        <Paperclip size={16} aria-hidden="true" />
                        {a.name}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* The invoice document (hidden on phones, where it opens as the PDF). */}
        <section aria-labelledby="inv-doc" className="flex min-w-0 flex-1 flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)] max-[599px]:hidden">
          <div className="flex items-center justify-between gap-[var(--space-3)]">
            <h2 id="inv-doc" className="font-display text-[18px] font-semibold text-ink">{D.doc.title}</h2>
            <p className="font-body text-[13px] text-ink-muted">{D.doc.page}</p>
          </div>
          <InvoiceDocument invoice={inv} todayIso={todayIso} />
        </section>
      </div>

      {/* Phone: sticky actions (M14). */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-[var(--space-3)] border-t border-line bg-surface-raised px-[var(--space-5)] pb-[max(var(--space-5),env(safe-area-inset-bottom))] pt-[var(--space-4)] min-[600px]:hidden">
        {open ? (
          <>
            <Button onClick={() => setPaying(true)} className="flex-1">{D.recordPayment}</Button>
            <button type="button" onClick={() => window.print()} className={`${outlineButton} flex-1`}>{D.downloadPdf}</button>
          </>
        ) : (
          <>
            {change && <button type="button" onClick={change.run} className={`${outlineButton} flex-1`}>{change.label}</button>}
            <button type="button" onClick={() => window.print()} className={`${outlineButton} flex-1`}>{D.downloadPdf}</button>
          </>
        )}
      </div>

      <InvoicePaper invoice={inv} />

      <NoteDialog open={noting} invoice={inv} onClose={() => setNoting(false)} onIssue={(input) => {
        onAdjust(input);
        setNoting(false);
      }} />

      <PaymentDialog open={paying} invoice={inv} todayIso={todayIso} onClose={() => setPaying(false)} onConfirm={(amount, date, method) => {
        onRecordPayment(amount, date, method);
        setPaying(false);
      }} />
    </div>
  );
}

function Fact({ label, children, className = '', last = false }: { label: string; children: ReactNode; className?: string; last?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-[var(--space-3)] py-[14px] ${last ? '' : 'border-b border-line'} ${className}`}>
      <dt className="font-body text-[13px] text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-end font-body text-[14px] font-medium text-ink" dir="auto">{children}</dd>
    </div>
  );
}

function StateAlert({ tone, title, body }: { tone: 'success' | 'neutral' | 'muted'; title: string; body: string }) {
  const cls = tone === 'success' ? 'bg-success-bg text-success' : tone === 'neutral' ? 'bg-surface text-ink max-[599px]:bg-surface-raised' : 'bg-line text-ink';
  return (
    <div className={`flex flex-col gap-[6px] rounded-[16px] p-[var(--space-4)] max-[599px]:rounded-card max-[599px]:p-[18px] ${cls}`}>
      {tone === 'success' && <Seal />}
      <p className="font-display text-[15px] font-semibold">{title}</p>
      {body && <p className="font-body text-[13px] leading-[1.7]">{body}</p>}
    </div>
  );
}

interface ReminderPanelProps {
  days: number;
  second: boolean;
  lastReminder: string | null;
  email: string | null;
  subject: string;
  draft: { status: 'pending' | 'editing' | 'approved' | 'dismissed'; body: string };
  onEdit: () => void;
  onChange: (body: string) => void;
  onApprove: () => void;
  onDismiss: () => void;
}

/** Figma 12 «Alert» + «Draft»; on phones they merge into one tinted card (M14). */
function ReminderPanel({ days, second, lastReminder, email, subject, draft, onEdit, onChange, onApprove, onDismiss }: ReminderPanelProps) {
  const { t, lang } = useLanguage();
  const D = t.invoiceDetail;
  const C = t.dauob.card;
  const bodyId = useId();
  const approved = draft.status === 'approved';
  const actions = !approved && (
    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
      <Button onClick={onApprove} className="max-[599px]:flex-1">{C.approve}</Button>
      <Button variant="secondary" onClick={onEdit} aria-pressed={draft.status === 'editing'} aria-controls={bodyId}>
        {draft.status === 'editing' ? t.dauob.card.saveEdit : C.edit}
      </Button>
      <button type="button" onClick={onDismiss} className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill px-[var(--space-3)] font-body text-[14px] font-medium text-ink-muted hover:text-ink max-[599px]:hidden">
        {C.dismiss}
      </button>
    </div>
  );
  const editor = draft.status === 'editing' && (
    <label className="flex flex-col gap-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted">
      {C.message}
      <textarea
        id={bodyId}
        value={draft.body.replace(/[⁦⁩]/g, '')}
        rows={5}
        onChange={(e) => onChange(e.target.value)}
        className="daab-focus-ring rounded-field border border-line bg-surface-raised p-[var(--space-3)] font-body text-[14px] leading-[1.75] text-ink"
      />
    </label>
  );
  return (
    <>
      {/* Phone (M14) */}
      <div className={`flex flex-col gap-[var(--space-3)] rounded-card bg-tint p-[var(--space-5)] text-on-tint min-[600px]:hidden ${approved ? 'daab-dauob-pulse' : 'daab-breathe'}`}>
        {approved && <Seal />}
        <p className="font-display text-[17px] font-semibold">{approved ? C.approvedAt(formatTime(new Date(), lang)) : D.overdueTitleShort(second)}</p>
        <p className="font-body text-[13px] leading-[1.7]">{approved ? D.reminderSent : D.overdueBodyShort(days, email)}</p>
        {!email && !approved && <p className="font-body text-[12px]">{C.noEmail}</p>}
        {editor}
        {actions}
      </div>

      {/* From 600px (12) */}
      <div className={`flex flex-col gap-[6px] rounded-[16px] bg-tint p-[var(--space-4)] text-on-tint max-[599px]:hidden ${approved ? 'daab-dauob-pulse' : ''}`}>
        {approved && <Seal />}
        <p className="font-display text-[15px] font-semibold">{D.overdueTitle(days)}</p>
        <p className="font-body text-[13px] leading-[1.7]">{approved ? D.reminderSent : D.overdueBody(lastReminder)}</p>
      </div>
      {!approved && (
        <div className="daab-breathe flex flex-col gap-[10px] rounded-[16px] border border-line bg-surface-raised p-[var(--space-4)] max-[599px]:hidden">
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <span className="rounded-pill bg-tint px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] font-medium text-on-tint">{C.awaiting}</span>
            {email && <span className="font-body text-[12px] text-ink-muted">{D.emailTo(email)}</span>}
          </div>
          <p className="font-body text-[15px] font-semibold text-ink">{subject}</p>
          {draft.status === 'editing' ? editor : <p id={bodyId} className="font-body text-[13px] leading-[1.7] text-ink">{draft.body}</p>}
          {!email && <p className="font-body text-[12px] text-ink-muted">{C.noEmail}</p>}
          {actions}
        </div>
      )}
    </>
  );
}

const DOT: Record<TimelineEvent['kind'], string> = {
  created: 'bg-line',
  drafted: 'bg-line',
  payment: 'bg-success',
  overdue: 'bg-danger',
  reminder: 'bg-brand',
  amended: 'bg-line',
  pending: 'bg-brand',
};

function Timeline({ events, money }: { events: TimelineEvent[]; money: (n: number) => string }) {
  const { t, lang } = useLanguage();
  const T = t.invoiceDetail.timeline;
  const label = (e: TimelineEvent) =>
    e.kind === 'payment' ? T.payment(money(e.amount ?? 0)) : e.kind === 'created' ? T.created : e.kind === 'drafted' ? T.drafted : e.kind === 'overdue' ? T.overdue : e.kind === 'reminder' ? T.reminder : e.kind === 'amended' ? T.amended : T.pending;
  return (
    <ol className="flex flex-col gap-[14px]">
      {events.map((e, i) => {
        const strong = e.kind === 'overdue' || e.kind === 'pending';
        return (
          <li key={`${e.kind}-${e.date}-${i}`} className="flex items-start gap-[var(--space-3)]">
            <span aria-hidden="true" className={`mt-[5px] size-[10px] shrink-0 rounded-pill ${DOT[e.kind]}`} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className={`font-body text-[14px] ${strong ? 'font-medium text-ink' : 'text-ink-muted'}`}>{label(e)}</p>
              <p className={`font-body text-[12px] font-medium ${e.kind === 'overdue' ? 'text-danger' : e.kind === 'reminder' || e.kind === 'pending' ? 'text-brand-text' : 'text-ink-muted'}`}>
                {e.date ? <time dateTime={e.date}>{formatDayMonth(e.date, lang)}</time> : T.now}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The invoice as the client sees it (Figma 12 «Paper»). Also used by the form's preview. */
export function InvoiceDocument({ invoice: inv, todayIso }: { invoice: Invoice; todayIso: string }) {
  const { t, lang } = useLanguage();
  const Doc = t.invoiceDetail.doc;
  const money = (n: number) => formatMoneyExact(n, inv.currency, lang, t.dashboard.currency);
  const late = needsReminder(inv, todayIso);
  const terms = termOf(inv.issueDate, inv.dueDate);
  const paid = inv.amountPaid ?? 0;
  const qrPayload = invoiceQrPayload(inv);
  return (
    <article className={`flex flex-col gap-[var(--space-6)] rounded-[16px] bg-surface px-[var(--space-6)] py-[var(--space-8)] text-ink lg:px-[var(--space-10)] lg:py-[36px]`}>
      {/* Seller at the start, e-invoice QR at the end (Figma 12 «seller»). */}
      <header className="flex items-start justify-between gap-[var(--space-4)]">
        <div className="flex min-w-0 flex-col items-start gap-[var(--space-1)]">
          <p className="font-display text-[22px] font-bold">{inv.taxRate > 0 ? Doc.taxInvoice : Doc.invoice}</p>
          <p className="font-body text-[14px] font-semibold" dir="auto">{inv.vendor.name}</p>
          {inv.vendor.taxId && <p className="font-body text-[13px] text-ink-muted">{Doc.vatNo(inv.vendor.taxId)}</p>}
          {inv.vendor.address && <p className="font-body text-[13px] text-ink-muted" dir="auto">{inv.vendor.address}</p>}
        </div>
        {qrPayload && (
          <figure className="flex w-[112px] shrink-0 flex-col items-center gap-[6px]">
            <InvoiceQr payload={qrPayload} label={Doc.qr} className="size-[112px]" />
            <figcaption className="text-center font-body text-[11px] text-ink-muted">{Doc.qr}</figcaption>
          </figure>
        )}
      </header>

      <div className="flex flex-wrap items-start justify-between gap-[var(--space-5)] border-t border-line pt-[var(--space-5)]">
        <div className="flex flex-col gap-[var(--space-1)]">
          <p className="font-body text-[12px] text-ink-muted">{Doc.billTo}</p>
          <p className="font-body text-[15px] font-semibold" dir="auto">{inv.client.name}</p>
          {inv.client.taxId && <p className="font-body text-[13px] text-ink-muted">{Doc.vatNo(inv.client.taxId)}</p>}
          {inv.client.email && <p className="font-body text-[13px] text-ink-muted" dir="ltr">{inv.client.email}</p>}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-[var(--space-3)] gap-y-[var(--space-1)] font-body text-[13px]">
          <dt className="font-medium">{Doc.number}</dt>
          <dd className="font-medium" dir="ltr">{inv.invoiceNumber}</dd>
          <dt className="text-ink-muted">{Doc.issued}</dt>
          <dd className="text-ink-muted">{formatFullDate(inv.issueDate, lang)}</dd>
          <dt className={late ? 'font-medium text-danger' : 'text-ink-muted'}>{Doc.due}</dt>
          <dd className={late ? 'font-medium text-danger' : 'text-ink-muted'}>{formatFullDate(inv.dueDate, lang)}</dd>
        </dl>
      </div>

      <table className="w-full border-collapse text-start">
        <thead>
          <tr className="border-b border-line font-body text-[12px] text-ink-muted">
            <th scope="col" className="py-[var(--space-3)] text-start font-normal">{Doc.cols.item}</th>
            <th scope="col" className="w-[60px] py-[var(--space-3)] text-start font-normal">{Doc.cols.qty}</th>
            <th scope="col" className="w-[110px] py-[var(--space-3)] text-start font-normal">{Doc.cols.price}</th>
            <th scope="col" className="w-[110px] py-[var(--space-3)] text-start font-normal">{Doc.cols.total}</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((item) => (
            <tr key={item.id} className="border-b border-line font-body text-[14px]">
              <td className="py-[var(--space-3)] pe-[var(--space-3)] text-start font-medium">
                <span dir="auto">{item.description}</span>
              </td>
              <td className="py-[var(--space-3)]">{item.quantity}</td>
              <td className="py-[var(--space-3)]">{formatDecimal(item.unitPrice)}</td>
              <td className="py-[var(--space-3)] font-semibold">{formatDecimal(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="flex w-full max-w-[300px] flex-col self-end font-body">
        <div className="flex items-center justify-between py-[var(--space-2)]">
          <dt className="text-[13px] text-ink-muted">{Doc.subtotal}</dt>
          <dd className="text-[14px] font-medium" dir={moneyDir(lang)}>{money(inv.subtotal)}</dd>
        </div>
        {inv.taxRate > 0 && (
          <div className="flex items-center justify-between py-[var(--space-2)]">
            <dt className="text-[13px] text-ink-muted">{Doc.vat(inv.taxRate)}</dt>
            <dd className="text-[14px] font-medium" dir={moneyDir(lang)}>{money(inv.taxAmount)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between py-[var(--space-2)]">
          <dt className="text-[15px] font-semibold">{Doc.total}</dt>
          <dd className="font-display text-[18px] font-bold" dir={moneyDir(lang)}>{money(inv.total)}</dd>
        </div>
        <AdjustmentLines invoice={inv} />
        {paid > 0 && inv.status !== 'paid' && (
          <>
            <div className="flex items-center justify-between py-[var(--space-1)]">
              <dt className="text-[13px] text-ink-muted">{Doc.paid}</dt>
              <dd className="text-[14px]" dir={moneyDir(lang)}>{money(paid)}</dd>
            </div>
            <div className="flex items-center justify-between py-[var(--space-1)]">
              <dt className="text-[13px] font-medium">{Doc.remaining}</dt>
              <dd className="text-[14px] font-semibold" dir={moneyDir(lang)}>{money(invoiceRemaining(inv))}</dd>
            </div>
          </>
        )}
      </dl>

      {(terms !== null || inv.notes) && (
        <footer className="flex flex-col gap-[var(--space-1)] font-body text-[12px] text-ink-muted">
          {inv.notes && <p dir="auto">{inv.notes}</p>}
          {terms !== null && <p>{Doc.terms(terms)}</p>}
        </footer>
      )}
    </article>
  );
}

const METHODS: Array<'bank_transfer' | 'cash' | 'card' | 'other'> = ['bank_transfer', 'cash', 'card', 'other'];

function PaymentDialog({ open, invoice: inv, todayIso, onClose, onConfirm }: { open: boolean; invoice: Invoice; todayIso: string; onClose: () => void; onConfirm: (amount: number, date: string, method: PaymentMethod) => void }) {
  const { t, lang } = useLanguage();
  const P = t.invoiceDetail.payment;
  const remaining = invoiceRemaining(inv);
  const [amount, setAmount] = useState(String(remaining));
  const [date, setDate] = useState(todayIso);
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  useEffect(() => {
    if (!open) return;
    setAmount(String(remaining));
    setDate(todayIso);
    setMethod('bank_transfer');
  }, [open, remaining, todayIso]);
  const value = Number(amount);
  const tooMuch = value > remaining + 0.005;
  const valid = value > 0 && !tooMuch && Boolean(date);
  const field = 'daab-focus-ring min-h-[var(--size-field)] w-full rounded-field border border-line bg-surface-raised px-[var(--space-4)] font-body text-[15px] text-ink focus:border-brand focus:outline-none';
  return (
    <ResponsiveModal open={open} onClose={onClose} titleId="inv-payment-title" title={P.title} closeAriaLabel={P.cancel}>
      <form
        className="flex flex-col gap-[var(--space-4)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onConfirm(Math.round(value * 100) / 100, date, method);
        }}
      >
        <p className="font-body text-[14px] text-ink-muted">{P.remaining(formatMoneyExact(remaining, inv.currency, lang, t.dashboard.currency))}</p>
        <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
          {P.amount}
          <input type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={tooMuch || undefined} className={`${field} rtl:text-right`} />
          {tooMuch && <span className="font-body text-[13px] font-normal text-danger">{P.tooMuch}</span>}
        </label>
        <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
          {P.date}
          <input type="date" value={date} max={todayIso} onChange={(e) => setDate(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
          {P.method}
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={field}>
            {METHODS.map((m) => (
              <option key={m} value={m}>{P.methods[m]}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap justify-end gap-[var(--space-2)] pt-[var(--space-2)]">
          <Button variant="secondary" onClick={onClose}>{P.cancel}</Button>
          <Button type="submit" disabled={!valid}>{P.confirm}</Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}

/** «…» menu for the less common actions (duplicate, attach, delete). */
function ActionsMenu({ label, items }: { label: string; items: { label: string; onSelect: () => void; destructive?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="daab-focus-ring inline-flex size-[var(--size-control)] items-center justify-center rounded-pill bg-surface-raised text-ink min-[600px]:border min-[600px]:border-line"
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {open && (
        <ul id={menuId} role="menu" className="absolute end-0 top-[calc(100%+var(--space-2))] z-30 flex min-w-[200px] flex-col rounded-[16px] border border-line bg-surface-raised p-[var(--space-1)] shadow-lg">
          {items.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={`daab-focus-ring flex min-h-[44px] w-full items-center rounded-field px-[var(--space-3)] text-start font-body text-[14px] font-medium hover:bg-surface ${item.destructive ? 'text-danger' : 'text-ink'}`}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
