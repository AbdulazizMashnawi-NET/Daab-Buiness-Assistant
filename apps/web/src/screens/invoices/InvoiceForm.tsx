// New / edit invoice — Figma «13a — فاتورة جديدة», «13b — تعديل فاتورة» (desktop) and M15a / M15b (phone).
// Maths lives in invoiceFormModel.ts. Nothing is emailed by Daab itself: issuing opens the message in
// the user's own mail app (there is no mailbox connection).
import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { useLanguage } from '../../context/LanguageContext';
import type { ActivityHistoryItem, Contract, Invoice, InvoiceStatus } from '../../types/business';
import { Button, Checkbox, Chip, IconDauob, TextField } from '../../ui';
import { formatDecimal, formatFullDate, formatMoneyExact, moneyDir } from '../../utils/format';
import { InvoiceStatusBadge } from './InvoicesScreens';
import { InvoiceDocument } from './InvoiceDetail';
import {
  ACTIVITY,
  addDays,
  amendmentDiff,
  applyContractSuggestion,
  contractSuggestion,
  formErrors,
  formTotals,
  invoiceFromForm,
  knownClients,
  lineTotal,
  newRowId,
  PAYMENT_TERMS,
  termOf,
  wasSent,
  type InvoiceFormState,
  type ItemRow,
} from './invoiceFormModel';

export type InvoicePayload = ReturnType<typeof invoiceFromForm>;
export interface OutgoingMail {
  to?: string;
  subject: string;
  body: string;
}

export interface InvoiceFormProps {
  initial: InvoiceFormState;
  /** The saved invoice when editing. */
  original?: Invoice;
  invoices: Invoice[];
  contracts: Contract[];
  todayIso: string;
  /** Owner key for the on-device autosave of a new invoice. */
  autosaveKey?: string | null;
  remindEnabled: boolean;
  onToggleRemind: (next: boolean) => void;
  onSave: (payload: InvoicePayload, kind: 'draft' | 'issue' | 'amend' | 'save', mail?: OutgoingMail) => void;
  onCancel: () => void;
}

const selectClass =
  'daab-focus-ring min-h-[var(--size-field)] w-full rounded-field border border-line bg-surface-raised px-[var(--space-4)] font-body text-[15px] text-ink focus:border-brand focus:outline-none';
const cellInput =
  'daab-focus-ring h-[var(--size-field)] w-full min-w-0 rounded-field border border-line bg-surface-raised px-[14px] font-body text-[14px] text-ink focus:border-brand focus:outline-none';

function Section({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  const id = `invoice-form-section-${n}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-[var(--space-5)] rounded-card bg-surface-raised p-[var(--space-5)] min-[600px]:p-[var(--space-6)]">
      <div className="flex items-start gap-[var(--space-3)]">
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-tint font-body text-[13px] font-semibold text-on-tint max-[599px]:hidden">{n}</span>
        <div className="flex flex-col gap-[var(--space-1)]">
          <h2 id={id} className="font-display text-[20px] font-semibold text-ink min-[600px]:text-[18px]">{title}</h2>
          <p className="font-body text-[12px] text-ink-muted max-[599px]:hidden">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function DauobCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside data-rise aria-label={title} className="flex flex-col gap-[var(--space-3)] rounded-card bg-sidebar p-[var(--space-5)] text-on-dark min-[600px]:p-[var(--space-6)]">
      <p className="flex items-center gap-[10px] font-display text-[17px] font-semibold">
        <IconDauob size={20} className="text-on-dark-muted" />
        {title}
      </p>
      {children}
    </aside>
  );
}

export function InvoiceForm({ initial, original, invoices, contracts, todayIso, autosaveKey, remindEnabled, onToggleRemind, onSave, onCancel }: InvoiceFormProps) {
  const { t, lang } = useLanguage();
  const F = t.invoiceForm;
  const isNew = !original;
  const sent = original ? wasSent(original) : false;
  const storageKey = isNew && autosaveKey ? `daab-invoice-form:${autosaveKey}` : null;

  // Restore an unfinished new invoice from this device.
  const [restored, setRestored] = useState(false);
  const [form, setForm] = useState<InvoiceFormState>(() => {
    if (!storageKey) return initial;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as { form: InvoiceFormState };
        setTimeout(() => setRestored(true), 0);
        return { ...initial, ...saved.form, invoiceNumber: initial.invoiceNumber, vendor: initial.vendor };
      }
    } catch {
      // ignore
    }
    return initial;
  });
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showErrors, setShowErrors] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [filledFromContract, setFilledFromContract] = useState(false);
  const dirty = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!storageKey || !dirty.current) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify({ form }));
        setSavedAt(Date.now());
        setNow(Date.now());
      } catch {
        // storage full or blocked: the form still works, it just isn't kept
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form, storageKey]);

  const clearAutosave = () => {
    if (!storageKey) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const update = (patch: Partial<InvoiceFormState>) => {
    dirty.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };
  const setItem = (id: string, patch: Partial<ItemRow>) => update({ items: form.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

  const money = (n: number) => formatMoneyExact(n, form.currency, lang, t.dashboard.currency);
  const totals = formTotals(form);
  const errors = formErrors(form);
  const err = (k: keyof typeof errors) => (showErrors && errors[k] ? true : false);
  const clients = useMemo(() => knownClients(invoices, contracts), [invoices, contracts]);
  const known = clients.find((c) => c.name === form.client.name.trim());
  const term = termOf(form.issueDate, form.dueDate);
  const suggestion = isNew && !filledFromContract ? contractSuggestion(contracts, invoices, todayIso) : null;
  const diff = original ? amendmentDiff(original, form) : null;
  const changedRows = new Map((diff?.changes ?? []).map((c) => [c.id, c]));
  const email = form.client.email.trim() || null;

  const autosaveText = savedAt ? F.autosaved(Math.round((now - savedAt) / 60000) < 1 ? F.justNow : F.minutesAgo(Math.round((now - savedAt) / 60000))) : null;

  // ---------- saving ----------
  const itemsText = () =>
    form.items
      .filter((i) => i.description.trim())
      .map((i) => `• ${i.description.trim()}${Number(i.quantity) !== 1 ? ` × ${i.quantity}` : ''}: ${formatDecimal(lineTotal(form, i))}`)
      .join('\n');
  const changesText = () => {
    if (!diff) return '';
    const parts = diff.changes.map((c) => F.change(c.description, c.field, c.field === 'unitPrice' ? formatDecimal(Number(c.from)) : String(c.from), c.field === 'unitPrice' ? formatDecimal(Number(c.to)) : String(c.to)));
    if (diff.added.length) parts.push(F.addedItems(diff.added.length));
    if (diff.removed.length) parts.push(F.removedItems(diff.removed.length));
    return parts.join('، ');
  };
  const amendMail = (): OutgoingMail => ({
    to: email ?? undefined,
    subject: F.amendSubject(form.invoiceNumber),
    body: F.amendBody(form.invoiceNumber, money(diff?.previousTotal ?? 0), money(totals.total), changesText() || '—'),
  });

  const finish = (status: InvoiceStatus, kind: 'draft' | 'issue' | 'amend' | 'save', mail?: OutgoingMail, extra: ActivityHistoryItem[] = []) => {
    clearAutosave();
    onSave(invoiceFromForm(form, status, original, extra), kind, mail);
  };
  const requireValid = () => {
    if (Object.keys(errors).length === 0) return true;
    setShowErrors(true);
    topRef.current?.scrollIntoView({ block: 'start' });
    return false;
  };
  const saveDraft = () => {
    if (!form.client.name.trim()) {
      setShowErrors(true);
      topRef.current?.scrollIntoView({ block: 'start' });
      return;
    }
    finish('draft', 'draft');
  };
  const issue = () => {
    if (!requireValid()) return;
    finish('pending', 'issue', {
      to: email ?? undefined,
      subject: F.issueSubject(form.invoiceNumber),
      body: F.issueBody(form.invoiceNumber, money(totals.total), formatFullDate(form.dueDate, lang), itemsText()),
    });
  };
  const saveAmended = () => {
    if (!original || !requireValid()) return;
    if (!diff?.any) return onCancel();
    // An overdue invoice given a later due date is due again.
    const status: InvoiceStatus = original.status === 'overdue' && form.dueDate >= todayIso ? 'pending' : original.status;
    const note: ActivityHistoryItem = { id: `iact_amend_${Date.now()}`, action: ACTIVITY.amended, actor: 'user', timestamp: new Date().toISOString(), note: String(original.total) };
    finish(status, 'amend', amendMail(), [note]);
  };
  const leave = () => (dirty.current ? setConfirmLeave(true) : onCancel());

  const previewInvoice: Invoice = useMemo(
    () => ({ ...invoiceFromForm(form, form.status ?? 'pending', original), id: form.id ?? 'preview', ownerId: '', createdAt: '', updatedAt: '' }) as Invoice,
    [form, original],
  );

  // ---------- pieces ----------
  const title = isNew ? F.titleNew : F.titleEdit(form.invoiceNumber);
  const crumb = (
    <nav aria-label={t.invoiceDetail.breadcrumb} className="flex flex-wrap items-center gap-[var(--space-1)] font-body text-[13px] text-ink-muted max-[599px]:hidden">
      <button type="button" onClick={leave} className="daab-focus-ring -my-3 min-h-[44px] rounded-field hover:text-ink hover:underline">{t.invoiceDetail.breadcrumb}</button>
      <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
      {isNew ? (
        <span aria-current="page">{F.titleNew}</span>
      ) : (
        <>
          <span dir="ltr">{form.invoiceNumber}</span>
          <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
          <span aria-current="page">{F.editCrumb}</span>
        </>
      )}
    </nav>
  );

  const sentLine = original && sent ? F.sentLine(original.client.name, formatFullDate(original.issueDate, lang)) : null;
  const subline = [sentLine, autosaveText].filter(Boolean).join(' · ');

  const dauob = (
    <DauobCard title={F.dauobTitle}>
      {original && sent ? (
        <>
          <p className="font-body text-[13px] leading-[1.7] text-on-dark-muted">
            {diff?.any && changesText() ? `${F.amendIntro} ${changesText()}. ${F.amendTail(form.client.name.trim())}` : diff?.any ? F.amendTail(form.client.name.trim()) : F.amendNone}
          </p>
          {diff?.any && (
            <Button onClick={() => setMessageOpen(true)} className="self-start">{F.previewMessage}</Button>
          )}
        </>
      ) : suggestion ? (
        <>
          <p className="font-body text-[13px] leading-[1.7] text-on-dark-muted">
            <span className="min-[600px]:hidden">{F.fromContractShort(suggestion.description, suggestion.contractTitle)}</span>
            <span className="max-[599px]:hidden">{F.fromContract(suggestion.description, suggestion.contractTitle)}</span>
          </p>
          <Button
            onClick={() => {
              dirty.current = true;
              setForm((f) => applyContractSuggestion(f, suggestion, todayIso));
              setFilledFromContract(true);
            }}
            className="self-start"
          >
            {F.fillFromContract}
          </Button>
        </>
      ) : (
        <p role="status" className="font-body text-[13px] leading-[1.7] text-on-dark-muted">{filledFromContract ? F.filled : F.dauobIdle}</p>
      )}
    </DauobCard>
  );

  const summary = (
    <section aria-labelledby="invoice-summary" className="flex flex-col gap-[var(--space-1)] rounded-card bg-surface-raised p-[var(--space-6)] max-[599px]:hidden">
      <h2 id="invoice-summary" className="font-display text-[17px] font-semibold text-ink">{F.summaryTitle}</h2>
      <dl className="flex flex-col">
        <div className="flex items-center justify-between py-[10px]">
          <dt className="font-body text-[13px] text-ink-muted">{F.subtotal}</dt>
          <dd className="font-body text-[14px] font-medium text-ink" dir={moneyDir(lang)}>{money(totals.subtotal)}</dd>
        </div>
        {totals.rate > 0 && (
          <div className="flex items-center justify-between py-[10px]">
            <dt className="font-body text-[13px] text-ink-muted">{F.vat(totals.rate)}</dt>
            <dd className="font-body text-[14px] font-medium text-ink" dir={moneyDir(lang)}>{money(totals.tax)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line pb-[10px] pt-[var(--space-4)]">
          <dt className="font-body text-[15px] font-semibold text-ink">{F.total}</dt>
          <dd className="font-display text-[20px] font-bold text-ink" dir={moneyDir(lang)} aria-live="polite">{money(totals.total)}</dd>
        </div>
      </dl>
      {diff?.totalChanged ? (
        <p className="font-body text-[12px] text-ink-muted">{F.was(money(diff.previousTotal))}</p>
      ) : (
        email && <p className="font-body text-[12px] text-ink-muted">{F.sendTo(email)}</p>
      )}
    </section>
  );

  const primary = sent
    ? { label: F.saveAmended, short: F.saveAmendedShort, onClick: saveAmended }
    : { label: F.issue, short: F.issue, onClick: issue };
  const secondary = sent
    ? { label: F.discard, short: F.discardShort, onClick: leave }
    : { label: F.preview, short: F.preview, onClick: () => setPreviewing(true) };

  return (
    <div ref={topRef} className="flex scroll-mt-[var(--space-6)] flex-col gap-[var(--space-4)] pb-[150px] min-[600px]:gap-[var(--space-6)] min-[600px]:pb-0">
      {/* Phone header (M15a / M15b) */}
      <div className="flex items-center justify-between gap-[var(--space-3)] min-[600px]:hidden">
        <button type="button" onClick={leave} aria-label={F.close} title={F.close} className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface-raised text-ink">
          <X size={20} aria-hidden="true" />
        </button>
        <h1 className="min-w-0 truncate font-display text-[20px] font-bold text-ink">{isNew ? F.titleNew : F.titleEditShort(form.invoiceNumber)}</h1>
        {sent ? (
          <button type="button" onClick={leave} className="daab-focus-ring min-h-[44px] rounded-field font-body text-[13px] font-medium text-brand-text">{F.history}</button>
        ) : (
          <button type="button" onClick={saveDraft} className="daab-focus-ring min-h-[44px] rounded-field font-body text-[13px] font-medium text-brand-text">{F.draftShort}</button>
        )}
      </div>

      {crumb}

      <header className="flex flex-wrap items-end justify-between gap-[var(--space-4)] max-[599px]:hidden">
        <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <h1 className="font-display text-[30px] font-bold leading-tight text-ink">{title}</h1>
            {original && <InvoiceStatusBadge invoice={original} todayIso={todayIso} />}
          </div>
          {subline && <p className="font-body text-[15px] text-ink-muted" aria-live="polite">{subline}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-4)]">
          <button type="button" onClick={leave} className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-1)] font-body text-[15px] font-medium text-ink hover:underline">{F.cancel}</button>
          {!sent && <Button variant="secondary" onClick={saveDraft}>{F.saveDraft}</Button>}
        </div>
      </header>

      {restored && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-field bg-tint px-[var(--space-4)] py-[var(--space-2)]">
          <p className="font-body text-[14px] font-medium text-on-tint">{F.restored}</p>
          <button
            type="button"
            onClick={() => {
              clearAutosave();
              dirty.current = false;
              setForm(initial);
              setRestored(false);
              setSavedAt(null);
            }}
            className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-2)] font-body text-[14px] font-medium text-on-tint underline"
          >
            {F.startOver}
          </button>
        </div>
      )}

      {sent && (
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-[20px] bg-tint px-[var(--space-5)] py-[var(--space-4)] text-on-tint">
          <div className="flex flex-col gap-[var(--space-1)]">
            <p className="font-display text-[17px] font-semibold">{F.sentBannerTitle}</p>
            <p className="font-body text-[13px] leading-[1.7]">
              <span className="min-[600px]:hidden">{F.sentBannerShort}</span>
              <span className="max-[599px]:hidden">{F.sentBannerBody}</span>
            </p>
          </div>
          <button type="button" onClick={leave} className="daab-focus-ring min-h-[44px] rounded-field font-body text-[13px] font-medium underline max-[599px]:hidden">{F.viewHistory}</button>
        </div>
      )}

      {showErrors && Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] font-medium text-danger">{F.errors.summary}</p>
      )}

      <div className="flex flex-col gap-[var(--space-4)] xl:flex-row-reverse xl:items-start">
        <div className="flex flex-col gap-[var(--space-4)] xl:sticky xl:top-[var(--space-6)] xl:w-[340px] xl:shrink-0">
          {dauob}
          {summary}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-4)]">
          <Section n={1} title={F.sections.client.title} hint={F.sections.client.hint}>
            <datalist id="invoice-known-clients">
              {clients.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
            <div className="grid grid-cols-1 gap-[var(--space-4)] min-[600px]:grid-cols-2">
              <TextField
                label={F.client}
                list="invoice-known-clients"
                autoComplete="off"
                value={form.client.name}
                onChange={(e) => {
                  const name = e.target.value;
                  const match = clients.find((c) => c.name === name.trim());
                  update({ client: match ? { ...match } : { ...form.client, name } });
                }}
                trailing={known ? <span className="shrink-0 rounded-pill bg-surface px-[var(--space-2)] py-0.5 font-body text-[12px] text-ink-muted">{F.existingClient}</span> : undefined}
                error={err('client') ? F.errors.required : undefined}
              />
              <TextField
                label={F.taxId}
                inputMode="numeric"
                ltrValue
                value={form.client.taxId}
                onChange={(e) => update({ client: { ...form.client, taxId: e.target.value.replace(/[^\d]/g, '').slice(0, 15) } })}
                error={err('taxId') ? F.errors.taxId : undefined}
              />
            </div>
            <TextField
              label={F.email}
              type="email"
              ltrValue
              value={form.client.email}
              onChange={(e) => update({ client: { ...form.client, email: e.target.value } })}
              error={err('email') ? F.errors.email : undefined}
            />
            {form.client.phone !== undefined && (
              <TextField
                label={F.phone}
                type="tel"
                ltrValue
                value={form.client.phone}
                onChange={(e) => update({ client: { ...form.client, phone: e.target.value } })}
              />
            )}
          </Section>

          <Section n={2} title={F.sections.dates.title} hint={F.sections.dates.hint}>
            <div className="grid grid-cols-1 gap-[var(--space-4)] min-[600px]:grid-cols-2">
              <TextField
                label={F.issueDate}
                type="date"
                value={form.issueDate}
                onChange={(e) => {
                  const issueDate = e.target.value;
                  if (!issueDate) return;
                  update({ issueDate, ...(term !== null ? { dueDate: addDays(issueDate, term) } : {}) });
                }}
              />
              <TextField label={F.dueDate} type="date" min={form.issueDate} value={form.dueDate} onChange={(e) => e.target.value && update({ dueDate: e.target.value })} error={err('dates') ? F.errors.dates : undefined} />
            </div>
            <div role="group" aria-labelledby="invoice-terms-label" className="flex flex-col gap-[10px]">
              <p id="invoice-terms-label" className="font-body text-[14px] font-medium text-ink">{F.terms}</p>
              <div className="flex flex-wrap gap-[var(--space-2)]">
                {PAYMENT_TERMS.map((days) => (
                  <Chip key={days} selected={term === days} onClick={() => update({ dueDate: addDays(form.issueDate, days) })}>
                    {F.term(days)}
                  </Chip>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
              {F.contract}
              <select value={form.relatedContractId} onChange={(e) => update({ relatedContractId: e.target.value })} className={selectClass}>
                <option value="">{F.noContract}</option>
                {contracts.map((c) => (
                  <option key={c.id} value={c.id}>{c.title} · {c.secondParty.name}</option>
                ))}
              </select>
            </label>
          </Section>

          <Section n={3} title={F.sections.items.title} hint={F.sections.items.hint}>
            <div className="flex flex-col gap-[10px]">
              <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_80px_120px_110px_40px] gap-[10px] font-body text-[12px] text-ink-muted min-[600px]:grid">
                <span>{F.cols.description}</span>
                <span>{F.cols.qty}</span>
                <span>{F.cols.price}</span>
                <span>{F.cols.total}</span>
                <span />
              </div>
              {form.items.map((row, idx) => {
                const change = changedRows.get(row.id);
                const n = idx + 1;
                return (
                  <div key={row.id} className="flex flex-col gap-[var(--space-1)]">
                    <div
                      className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px] gap-[10px] rounded-[16px] max-[599px]:border max-[599px]:border-line max-[599px]:p-[var(--space-3)] min-[600px]:grid-cols-[minmax(0,1fr)_80px_120px_110px_40px] min-[600px]:items-center ${change ? 'bg-tint min-[600px]:-mx-[var(--space-2)] min-[600px]:p-[var(--space-2)]' : ''}`}
                    >
                      <input
                        aria-label={`${F.cols.description} ${n}`}
                        placeholder={F.cols.description}
                        dir="auto"
                        value={row.description}
                        onChange={(e) => setItem(row.id, { description: e.target.value })}
                        aria-invalid={err('items') && !row.description.trim() ? true : undefined}
                        className={`${cellInput} col-span-3 min-[600px]:col-span-1`}
                      />
                      <label className="flex min-w-0 flex-col gap-[var(--space-1)]">
                      <span aria-hidden="true" className="font-body text-[12px] text-ink-muted min-[600px]:hidden">{F.cols.qty}</span>
                      <input
                        aria-label={`${F.cols.qty} ${n}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        dir="ltr"
                        value={row.quantity}
                        onChange={(e) => setItem(row.id, { quantity: Number(e.target.value) })}
                        className={`${cellInput} rtl:text-right ${change?.field === 'quantity' ? 'border-brand shadow-[inset_0_0_0_1px_var(--brand)]' : ''}`}
                      />
                      </label>
                      <label className="flex min-w-0 flex-col gap-[var(--space-1)]">
                      <span aria-hidden="true" className="font-body text-[12px] text-ink-muted min-[600px]:hidden">{F.cols.price}</span>
                      <input
                        aria-label={`${F.cols.price} ${n}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        dir="ltr"
                        value={row.unitPrice}
                        onChange={(e) => setItem(row.id, { unitPrice: Number(e.target.value) })}
                        className={`${cellInput} rtl:text-right ${change?.field === 'unitPrice' ? 'border-brand shadow-[inset_0_0_0_1px_var(--brand)]' : ''}`}
                      />
                      </label>
                      <p className="flex items-center font-body text-[14px] font-semibold text-ink max-[599px]:col-span-2 max-[599px]:row-start-3" aria-label={`${F.cols.total} ${n}`}>
                        <span className="font-normal text-ink-muted min-[600px]:hidden">{F.cols.total}:&nbsp;</span>
                        {formatDecimal(lineTotal(form, row))}
                      </p>
                      <button
                        type="button"
                        onClick={() => update({ items: form.items.filter((i) => i.id !== row.id) })}
                        aria-label={F.removeItem(n)}
                        title={F.removeItem(n)}
                        disabled={form.items.length === 1}
                        className="daab-focus-ring flex size-[var(--size-control)] items-center justify-center justify-self-end rounded-pill font-body text-[18px] text-ink-muted hover:text-danger disabled:opacity-40 max-[599px]:row-start-3"
                      >
                        ×
                      </button>
                    </div>
                    {change && <p className="font-body text-[12px] font-medium text-brand-text">{F.rowChanged(change.field, change.field === 'unitPrice' ? formatDecimal(Number(change.from)) : String(change.from))}</p>}
                  </div>
                );
              })}
              {err('items') && <p className="font-body text-[13px] text-danger">{F.errors.items}</p>}
              <button
                type="button"
                onClick={() => update({ items: [...form.items, { id: newRowId(), description: '', quantity: 1, unitPrice: 0 }] })}
                className="daab-focus-ring self-start whitespace-pre rounded-field py-[var(--space-2)] font-body text-[14px] font-medium text-brand-text hover:underline"
              >
                {F.addItem}
              </button>
            </div>
          </Section>

          <Section n={4} title={F.sections.tax.title} hint={F.sections.tax.hint}>
            <Checkbox
              checked={form.vat}
              onChange={(e) => update({ vat: e.target.checked, ...(e.target.checked ? {} : { pricesIncludeVat: false }) })}
              label={
                <span className="flex flex-col gap-0.5">
                  <span className="font-body text-[14px] font-medium text-ink">{F.applyVat}</span>
                  <span className="font-body text-[12px] text-ink-muted">{F.applyVatHint}</span>
                </span>
              }
            />
            <Checkbox
              checked={form.pricesIncludeVat}
              disabled={!form.vat}
              onChange={(e) => update({ pricesIncludeVat: e.target.checked })}
              label={<span className="font-body text-[14px] font-medium text-ink">{F.inclusive}</span>}
            />
            <TextField label={F.notes} dir="auto" value={form.notes} placeholder={F.notesPlaceholder} maxLength={500} onChange={(e) => update({ notes: e.target.value })} />
          </Section>

          <Section n={5} title={F.sections.reminder.title} hint={F.sections.reminder.hint}>
            <Checkbox
              checked={remindEnabled}
              onChange={(e) => onToggleRemind(e.target.checked)}
              label={
                <span className="flex flex-col gap-0.5">
                  <span className="font-body text-[14px] font-medium text-ink">{F.reminderTitle}</span>
                  <span className="font-body text-[12px] text-ink-muted">{F.reminderHint}</span>
                </span>
              }
            />
          </Section>
        </div>
      </div>

      {/* Footer: a raised bar from 600px (13a / 13b), fixed at the bottom on phones (M15). */}
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-[20px] bg-surface-raised px-[var(--space-6)] py-[var(--space-4)] max-[599px]:fixed max-[599px]:inset-x-0 max-[599px]:bottom-0 max-[599px]:z-20 max-[599px]:flex-col max-[599px]:items-stretch max-[599px]:rounded-none max-[599px]:border-t max-[599px]:border-line max-[599px]:px-[var(--space-5)] max-[599px]:pb-[max(var(--space-5),env(safe-area-inset-bottom))]">
        <p className="flex items-baseline gap-[10px] max-[599px]:justify-center">
          <span className="font-body text-[14px] text-ink-muted max-[599px]:hidden">{F.total}</span>
          <span className="font-display text-[20px] font-bold text-ink max-[599px]:hidden" dir={moneyDir(lang)}>{money(totals.total)}</span>
          <span className="font-body text-[12px] text-ink-muted min-[600px]:hidden">
            {diff?.totalChanged ? F.totalWas(money(totals.total), money(diff.previousTotal)) : F.totalLine(money(totals.total), email)}
          </span>
        </p>
        <div className="flex flex-row-reverse gap-[var(--space-2)] max-[599px]:w-full min-[600px]:flex-row">
          <Button variant="secondary" onClick={secondary.onClick} className="max-[599px]:shrink-0">
            <span className="min-[600px]:hidden">{secondary.short}</span>
            <span className="max-[599px]:hidden">{secondary.label}</span>
          </Button>
          <Button onClick={primary.onClick} className="max-[599px]:flex-1">
            <span className="min-[600px]:hidden">{primary.short}</span>
            <span className="max-[599px]:hidden">{primary.label}</span>
          </Button>
        </div>
      </div>

      <ResponsiveModal open={previewing} onClose={() => setPreviewing(false)} titleId="invoice-preview-title" title={F.previewTitle} closeAriaLabel={F.close} maxWidthClass="max-w-3xl">
        <InvoiceDocument invoice={previewInvoice} todayIso={todayIso} />
      </ResponsiveModal>

      <ResponsiveModal open={messageOpen} onClose={() => setMessageOpen(false)} titleId="invoice-message-title" title={F.messageTitle} closeAriaLabel={F.close}>
        <div className="flex flex-col gap-[var(--space-3)]">
          {email && <p className="font-body text-[13px] text-ink-muted">{t.invoiceDetail.emailTo(email)}</p>}
          <p className="font-body text-[15px] font-semibold text-ink">{amendMail().subject}</p>
          <p className="whitespace-pre-line font-body text-[14px] leading-[1.75] text-ink">{amendMail().body}</p>
        </div>
      </ResponsiveModal>

      <ConfirmDialog
        open={confirmLeave}
        title={F.leaveTitle}
        body={F.leaveBody}
        confirmLabel={F.leave}
        cancelLabel={F.keepEditing}
        closeAriaLabel={F.keepEditing}
        destructive
        onConfirm={() => {
          setConfirmLeave(false);
          clearAutosave();
          onCancel();
        }}
        onCancel={() => setConfirmLeave(false)}
      />
    </div>
  );
}
