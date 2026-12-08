// Contracts list (Figma «03 — العقود») and contract details (Figma «04 — تفاصيل العقد»).
// ContractsView keeps the data, dialogs, wizard and Dauob builder; these components are the new layout.
import { safeFileUrl } from '../../services/fileSafety';
import { ContractDocument } from './ContractDocument';
import { Plus, ChevronLeft, FileText, MoreHorizontal, Paperclip, Upload } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';
import { justFiledByDauob } from '../../utils/justFiled';
import { useLanguage } from '../../context/LanguageContext';
import type { Contract, ContractStatus, Invoice } from '../../types/business';
import { Button, Checkbox, Chip, IconDauob } from '../../ui';
import { contractActivityLabel, contractStatusLabel, contractTypeLabel, invoiceStatusLabel } from '../../utils/businessLabels';
import { formatDayMonth, formatMoney, moneyDir } from '../../utils/format';
import { netTotal } from '../../utils/invoiceAdjustments';
import {
  buildTimeline,
  daysToEnd,
  durationMonths,
  shortTermDays,
  filterCounts,
  flaggedClauseIds,
  initialOf,
  isEnded,
  isEndingSoon,
  matchesFilter,
  sortContracts,
  type ContractFilter,
} from './contractsModel';

const PAGE = 8;

function fullDate(iso: string, lang: 'ar' | 'en') {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
}

/** Status pill for contracts; «تنتهي قريبًا» overrides «سارية» when the end is near. */
export function ContractStatusBadge({ contract, todayIso }: { contract: Contract; todayIso: string }) {
  const { t, lang } = useLanguage();
  const ending = isEndingSoon(contract, todayIso);
  const ended = isEnded(contract, todayIso);
  const tone: Record<ContractStatus, string> = {
    active: 'bg-success-bg text-success',
    draft: 'bg-line text-ink',
    under_review: 'bg-tint text-on-tint',
    completed: 'bg-line text-ink-muted',
    terminated: 'bg-danger-bg text-danger',
  };
  return (
    <span className={`inline-flex items-center rounded-pill px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] font-medium whitespace-nowrap ${ending ? 'bg-tint text-on-tint' : ended ? 'bg-danger-bg text-danger' : tone[contract.status]}`}>
      {ending ? t.contractsUi.statusExpiring : contractStatusLabel(ended ? 'ended' : contract.status, lang === 'ar')}
    </span>
  );
}

// ---------------------------------------------------------------- List

export interface ContractsListProps {
  contracts: Contract[];
  todayIso: string;
  loading?: boolean;
  error?: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDauob: () => void;
  onUpload: () => void;
}

export function ContractsList({ contracts, todayIso, loading, error, onOpen, onNew, onDauob, onUpload }: ContractsListProps) {
  const { t, lang } = useLanguage();
  const C = t.contractsUi;
  const [filter, setFilter] = useState<ContractFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [dragging, setDragging] = useState(false);
  const counts = filterCounts(contracts, todayIso);
  const rows = sortContracts(contracts.filter((c) => matchesFilter(c, filter, todayIso)), todayIso);
  const shown = rows.slice(0, limit);
  const filters: ContractFilter[] = ['all', 'active', 'expiring', 'draft', 'under_review', 'completed', 'terminated'];

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    onUpload();
  };

  return (
    <div className="flex flex-col gap-[var(--space-6)]">
      <header className="relative flex flex-wrap items-end justify-between gap-[var(--space-4)]">
        <div className="flex flex-col gap-[6px] max-[599px]:pe-14">
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]">{t.ui.nav.contracts}</h1>
          <p className="font-body text-[15px] text-ink-muted">{C.summary(counts.all, counts.expiring)}</p>
        </div>
        <div className="flex flex-wrap gap-[var(--space-2)]">
          <Button variant="secondary" icon={<IconDauob size={20} />} onClick={onDauob}>
            {C.createWithDauob}
          </Button>
          <span className="hidden min-[600px]:block">
            <Button onClick={onNew}>{C.newContract}</Button>
          </span>
        </div>
        <button type="button" onClick={onNew} aria-label={C.newContract} className="daab-focus-ring absolute end-0 top-0 flex size-[44px] shrink-0 items-center justify-center rounded-pill bg-brand text-on-brand min-[600px]:hidden">
          <Plus size={22} aria-hidden="true" />
        </button>
      </header>

      {/* Drop zone: dropping or choosing a file opens the document import flow (Dauob extracts the fields). */}
      <section
        aria-label={C.dropTitle}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`relative flex items-center gap-[var(--space-3)] rounded-card border-2 border-dashed p-[var(--space-4)] transition-colors motion-reduce:transition-none min-[600px]:gap-[var(--space-4)] min-[600px]:p-[var(--space-6)] ${
          dragging ? 'border-brand bg-tint' : 'border-ink-muted/50 bg-surface'
        }`}
      >
        <span aria-hidden="true" className="flex size-[52px] shrink-0 items-center justify-center rounded-[16px] bg-tint text-on-tint">
          <Upload size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-1)]">
          <p className="font-display text-[17px] font-semibold text-ink">
            <span className="min-[600px]:hidden">{C.dropTitlePhone}</span>
            <span className="max-[599px]:hidden">{C.dropTitle}</span>
          </p>
          <p className="font-body text-[13px] text-ink-muted">
            <span className="min-[600px]:hidden">{C.dropHintPhone}</span>
            <span className="max-[599px]:hidden">{C.dropHint}</span>
          </p>
        </div>
        <button type="button" onClick={onUpload} aria-label={C.chooseFile} className="daab-focus-ring absolute inset-0 rounded-card min-[600px]:hidden" />
        <span className="max-[599px]:hidden">
          <Button variant="secondary" onClick={onUpload}>
            {C.chooseFile}
          </Button>
        </span>
      </section>

      <div role="group" aria-label={C.columns.status} className="flex flex-wrap gap-[var(--space-2)]">
        {filters
          .filter((f) => f === 'all' || counts[f] > 0 || f === 'active' || f === 'expiring' || f === 'draft')
          .map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => { setFilter(f); setLimit(PAGE); }}>
              {C.filters[f]} · {counts[f]}
            </Chip>
          ))}
      </div>

      {error && <p role="alert" className="rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-danger">{error}</p>}

      <section aria-label={t.business.contracts.title} className="rounded-card min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-6)]">
        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_44px] gap-[var(--space-4)] border-b border-line pb-[var(--space-3)] font-body text-[13px] text-ink-muted lg:grid">
          <span>{C.columns.client}</span>
          <span>{C.columns.type}</span>
          <span>{C.columns.value}</span>
          <span>{C.columns.ends}</span>
          <span>{C.columns.status}</span>
          <span />
        </div>
        {loading && contracts.length === 0 ? null : rows.length === 0 ? (
          <p className="py-[var(--space-6)] font-body text-[15px] text-ink-muted max-[599px]:px-[var(--space-4)]">{contracts.length ? C.emptyFiltered : C.empty}</p>
        ) : (
          <ul className="max-[599px]:flex max-[599px]:flex-col max-[599px]:gap-[var(--space-3)]">
            {shown.map((c) => {
              const d = daysToEnd(c, todayIso);
              const ending = isEndingSoon(c, todayIso);
              return (
                <li key={c.id} className="border-line max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:px-[18px] max-[599px]:py-[var(--space-1)] min-[600px]:border-b min-[600px]:last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onOpen(c.id)}
                    aria-label={C.openContract(c.title)}
                    className="daab-focus-ring grid w-full grid-cols-[1fr_auto] items-center gap-x-[var(--space-4)] gap-y-[var(--space-2)] rounded-field py-[14px] text-start hover:bg-[color-mix(in_srgb,var(--ink)_3%,transparent)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_44px]"
                  >
                    <span className="flex min-w-0 items-center gap-[var(--space-3)]">
                      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-tint font-display text-[15px] font-semibold text-on-tint">
                        {initialOf(c.secondParty.name)}
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-body text-[15px] font-medium text-ink" dir="auto">{c.secondParty.name}</span>
                        <span className="truncate font-body text-[12px] text-ink-muted min-[600px]:hidden" dir="auto">{c.title}</span>
                        <span className="truncate font-body text-[12px] text-ink-muted max-[599px]:hidden">{c.contractType ? contractTypeLabel(c.contractType, lang === 'ar') : ''}</span>
                      </span>
                    </span>
                    <span className="col-span-2 row-start-2 truncate font-body text-[14px] text-ink max-[599px]:hidden lg:col-span-1 lg:row-start-auto" dir="auto">{c.title}</span>
                    <span className="hidden font-display text-[15px] font-semibold text-ink lg:block">
                      <span dir={moneyDir(lang)}>{formatMoney(c.financialTerms.totalValue, c.financialTerms.currency, lang, t.dashboard.currency)}</span>
                    </span>
                    <span className={`hidden font-body text-[14px] lg:block ${ending ? 'text-brand-text' : 'text-ink'}`}>
                      {c.endDate ? fullDate(c.endDate, lang) : C.noEnd}
                    </span>
                    <span className="col-start-2 row-start-1 justify-self-end lg:col-start-auto lg:row-start-auto lg:justify-self-start">
                      <ContractStatusBadge contract={c} todayIso={todayIso} />
                    </span>
                    <span aria-hidden="true" className="hidden size-[44px] items-center justify-center text-ink-muted lg:flex">
                      <MoreHorizontal size={20} />
                    </span>
                    {/* Phone: value and end date on one line */}
                    <span className="col-span-2 flex flex-wrap items-center justify-between gap-x-[var(--space-3)] font-body text-[13px] text-ink-muted max-[599px]:border-t max-[599px]:border-line max-[599px]:pt-[var(--space-3)] min-[600px]:justify-start lg:hidden">
                      <span className="font-display font-semibold text-ink" dir={moneyDir(lang)}>{formatMoney(c.financialTerms.totalValue, c.financialTerms.currency, lang, t.dashboard.currency)}</span>
                      {c.endDate && <span className={ending ? 'text-brand-text' : ''}>{d !== null && d >= 0 ? C.endsIn(d) : fullDate(c.endDate, lang)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {rows.length > 0 && (
        <div className="flex items-center justify-between gap-[var(--space-3)]">
          <p className="font-body text-[13px] text-ink-muted">{C.showing(shown.length, rows.length)}</p>
          {shown.length < rows.length && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-2)] font-body text-[13px] font-medium text-brand-text hover:underline">
              {C.showMore}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Details

export interface ContractDetailProps {
  contract: Contract;
  invoices: Invoice[];
  todayIso: string;
  onBack: () => void;
  onEdit: () => void;
  onRenew: () => void;
  onDelete: () => void;
  onStatus: (next: ContractStatus) => void;
  onToggleObligation: (id: string) => void;
  onAddObligation: (text: string) => void;
  onAddClause: (title: string, content: string) => void;
  onAttach: (file: File) => void;
  onSendForSignature: () => void;
  onPrintForSignature: () => void;
  onOpenInvoice?: (id: string) => void;
  onAskDauob?: (prompt: string) => void;
}

function SideCard({ title, labelledBy, children, action }: { title: ReactNode; labelledBy: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <h2 id={labelledBy} className="font-display text-[18px] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const fieldClass =
  'daab-focus-ring min-h-[44px] min-w-0 flex-1 rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none';
const smallButton =
  'daab-focus-ring inline-flex min-h-[44px] shrink-0 items-center rounded-pill border border-line bg-surface-raised px-[var(--space-4)] font-body text-[14px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)]';

export function ContractDetail(props: ContractDetailProps) {
  const { contract: c, invoices, todayIso, onBack, onEdit, onRenew, onDelete, onStatus, onToggleObligation, onAddObligation, onAddClause, onAttach, onOpenInvoice, onAskDauob, onSendForSignature, onPrintForSignature } = props;
  const { t, lang } = useLanguage();
  const C = t.contractsUi;
  const isAr = lang === 'ar';
  const [newObligation, setNewObligation] = useState('');
  const [clauseTitle, setClauseTitle] = useState('');
  const [clauseContent, setClauseContent] = useState('');

  const money = (n: number) => formatMoney(n, c.financialTerms.currency, lang, t.dashboard.currency);
  const d = daysToEnd(c, todayIso);
  const ending = isEndingSoon(c, todayIso);
  const flagged = flaggedClauseIds(c.clauses);
  const months = durationMonths(c);
  const shortDays = shortTermDays(c.startDate, c.endDate);
  const timeline = buildTimeline(c, todayIso, { start: C.contractStart, end: C.contractEnd });
  const linkedInvoices = invoices.filter((inv) => inv.relatedContractId === c.id || c.relatedInvoiceIds.includes(inv.id));
  const pdf = c.attachments.find((a) => safeFileUrl(a.dataUrl) && /pdf/i.test(a.mimeType));

  return (
    <div className="flex flex-col gap-[var(--space-6)]">
      <ContractDocument contract={c} />
      <nav aria-label={C.breadcrumb} className="flex items-center gap-[var(--space-1)] font-body text-[13px] text-ink-muted">
        <button type="button" onClick={onBack} className="daab-focus-ring -my-3 min-h-[44px] rounded-field hover:text-ink hover:underline">
          {C.breadcrumb}
        </button>
        <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
        <span aria-current="page" dir="auto">{c.secondParty.name}</span>
      </nav>

      <header className={`flex flex-wrap items-end justify-between gap-[var(--space-4)] ${justFiledByDauob(c) ? 'daab-dauob-pulse rounded-card' : ''}`}>
        <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]" dir="auto">{c.title}</h1>
            {ending && d !== null ? (
              <span className="rounded-pill bg-tint px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] font-medium text-on-tint">{d === 0 ? C.endsToday : C.endsIn(d)}</span>
            ) : (
              <ContractStatusBadge contract={c} todayIso={todayIso} />
            )}
          </div>
          <p className="font-body text-[15px] text-ink-muted">{C.valueLine(c.secondParty.name, money(c.financialTerms.totalValue))}</p>
        </div>
        <div className="flex flex-wrap gap-[var(--space-2)]">
          {pdf && (
            <a href={safeFileUrl(pdf.dataUrl)} download={pdf.name} className={smallButton}>
              {C.downloadPdf}
            </a>
          )}
          <button type="button" onClick={() => window.print()} className={smallButton}>
            {C.print}
          </button>
          {(c.status === 'active' || c.status === 'completed') && <Button onClick={onRenew}>{C.renew}</Button>}
        </div>
      </header>

      <div className="flex flex-col gap-[var(--space-4)] xl:flex-row xl:items-start">
        {/* Contract text */}
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-4)]">
          <section aria-labelledby="contract-text-title" className="flex flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)]">
            <h2 id="contract-text-title" className="font-display text-[18px] font-semibold text-ink">{C.textTitle}</h2>
            <div className="flex flex-col gap-[var(--space-4)] rounded-[16px] bg-surface p-[var(--space-6)]">
              {c.scopeOfWork && (
                <div className="flex flex-col gap-[var(--space-1)]">
                  <h3 className="font-display text-[15px] font-semibold text-ink">{C.scope}</h3>
                  <p className="font-body text-[14px] leading-[1.8] text-ink" dir="auto">{c.scopeOfWork}</p>
                </div>
              )}
              {c.clauses.length === 0 && <p className="font-body text-[14px] text-ink-muted">{C.noClauses}</p>}
              {c.clauses.map((cl) => {
                const isFlagged = flagged.has(cl.id);
                return (
                  <div key={cl.id} className={`flex flex-col gap-[var(--space-1)] ${isFlagged ? 'rounded-[12px] border border-brand bg-tint p-[var(--space-4)]' : ''}`}>
                    <h3 className={`flex flex-wrap items-center gap-[var(--space-2)] font-display text-[15px] font-semibold ${isFlagged ? 'text-on-tint' : 'text-ink'}`} dir="auto">
                      {cl.title}
                      {isFlagged && <span className="rounded-pill bg-brand px-[var(--space-2)] py-0.5 font-body text-[11px] font-medium text-on-brand">{C.flagged}</span>}
                    </h3>
                    <p className={`font-body text-[14px] leading-[1.8] ${isFlagged ? 'text-on-tint' : 'text-ink'}`} dir="auto">{cl.content}</p>
                  </div>
                );
              })}
            </div>
            <form
              className="flex flex-col gap-[var(--space-2)]"
              onSubmit={(e) => {
                e.preventDefault();
                if (!clauseTitle.trim() || !clauseContent.trim()) return;
                onAddClause(clauseTitle.trim(), clauseContent.trim());
                setClauseTitle('');
                setClauseContent('');
              }}
            >
              <input aria-label={C.addClauseTitle} placeholder={C.addClauseTitle} value={clauseTitle} onChange={(e) => setClauseTitle(e.target.value)} className={fieldClass} />
              <div className="flex gap-[var(--space-2)]">
                <input aria-label={C.addClauseContent} placeholder={C.addClauseContent} value={clauseContent} onChange={(e) => setClauseContent(e.target.value)} className={fieldClass} />
                <button type="submit" className={smallButton}>{C.addClause}</button>
              </div>
            </form>
          </section>

          <SideCard title={C.attachmentsTitle(c.attachments.length)} labelledBy="contract-attachments-title"
            action={
              <label className={`${smallButton} cursor-pointer`}>
                <Paperclip size={16} aria-hidden="true" className="me-[var(--space-2)]" />
                {C.attach}
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) onAttach(file); e.target.value = ''; }} />
              </label>
            }>
            {c.attachments.map((att) => (
              <div key={att.id} className="flex items-center justify-between gap-[var(--space-3)] border-b border-line py-[var(--space-2)] last:border-b-0">
                <span className="flex min-w-0 items-center gap-[var(--space-2)] font-body text-[14px] text-ink">
                  <FileText size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <span className="truncate" dir="auto">{att.name}</span>
                </span>
                {safeFileUrl(att.dataUrl) && (
                  <a href={safeFileUrl(att.dataUrl)} download={att.name} className="daab-focus-ring min-h-[44px] content-center rounded-field font-body text-[13px] font-medium text-brand-text hover:underline">
                    {C.download}
                  </a>
                )}
              </div>
            ))}
          </SideCard>
        </div>

        {/* Side column */}
        <div className="flex flex-col gap-[var(--space-4)] xl:w-[380px] xl:shrink-0">
          <SideCard title={<span className="flex items-center gap-[var(--space-2)]"><IconDauob className="text-brand-text" />{C.summaryTitle}</span>} labelledBy="contract-summary-title">
            {(ending || flagged.size > 0) && c.endDate && (
              <div className="flex flex-col gap-[var(--space-1)] rounded-[16px] bg-tint p-[var(--space-4)] text-on-tint">
                <p className="font-display text-[15px] font-semibold">{flagged.size > 0 ? C.alertAutoRenew : C.alertEnding(d ?? 0)}</p>
                <p className="font-body text-[13px] leading-[1.7]">{C.alertBody(formatDayMonth(c.endDate, lang))}</p>
              </div>
            )}
            <dl className="flex flex-col">
              {[
                [C.secondParty, c.secondParty.name],
                [C.value, c.financialTerms.paymentSchedule ? C.valueWithSchedule(money(c.financialTerms.totalValue), c.financialTerms.paymentSchedule) : money(c.financialTerms.totalValue)],
                ...(months ? [[C.duration, shortDays ? C.days(shortDays) : C.months(months)]] : []),
                [C.fromTo, c.endDate ? `${formatDayMonth(c.startDate, lang)} – ${fullDate(c.endDate, lang)}` : fullDate(c.startDate, lang)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-[var(--space-4)] border-b border-line py-[var(--space-3)] last:border-b-0">
                  <dt className="font-body text-[13px] text-ink-muted">{k}</dt>
                  <dd className="text-end font-body text-[14px] font-medium text-ink" dir="auto">{v}</dd>
                </div>
              ))}
            </dl>

            <h3 className="pt-[var(--space-2)] font-display text-[16px] font-semibold text-ink">{C.datesTitle}</h3>
            <ol className="flex flex-col gap-[var(--space-3)]">
              {timeline.map((item) => (
                <li key={item.id} className="flex items-start gap-[var(--space-3)]">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-3 shrink-0 rounded-pill ${
                      item.state === 'done' ? 'bg-line' : item.state === 'next' ? 'bg-brand' : item.state === 'end' ? 'border-2 border-brand' : 'border-2 border-ink-muted'
                    }`}
                  />
                  <span className="flex flex-col">
                    <span className={`font-body text-[14px] ${item.state === 'done' ? 'text-ink-muted' : 'font-medium text-ink'}`} dir="auto">{item.label}</span>
                    <span className={`font-body text-[13px] ${item.state === 'next' ? 'font-medium text-brand-text' : 'text-ink-muted'}`}>{formatDayMonth(item.date, lang)}</span>
                  </span>
                </li>
              ))}
            </ol>

            {onAskDauob && (
              <Button variant="dark" onClick={() => onAskDauob(C.draftMessagePrompt(c.title, c.secondParty.name))} className="self-start">
                {C.draftMessage}
              </Button>
            )}
          </SideCard>

          <SideCard title={C.obligationsTitle} labelledBy="contract-obligations-title">
            <div className="flex flex-col">
              {c.obligations.map((ob) => (
                <Checkbox
                  key={ob.id}
                  checked={Boolean(ob.completed)}
                  onChange={() => onToggleObligation(ob.id)}
                  label={
                    <span className="flex flex-col py-[var(--space-1)]">
                      <span className={`font-body text-[14px] ${ob.completed ? 'text-ink-muted line-through' : 'text-ink'}`} dir="auto">{ob.description}</span>
                      <span className="font-body text-[12px] text-ink-muted" dir="auto">
                        {ob.responsibleParty}
                        {ob.dueDate ? ` · ${formatDayMonth(ob.dueDate, lang)}` : ''}
                      </span>
                    </span>
                  }
                />
              ))}
            </div>
            <form
              className="flex gap-[var(--space-2)]"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newObligation.trim()) return;
                onAddObligation(newObligation.trim());
                setNewObligation('');
              }}
            >
              <input aria-label={C.addObligation} placeholder={C.addObligationPlaceholder} value={newObligation} onChange={(e) => setNewObligation(e.target.value)} className={fieldClass} />
              <button type="submit" className={smallButton}>{C.add}</button>
            </form>
          </SideCard>

          <SideCard title={C.invoicesTitle(linkedInvoices.length)} labelledBy="contract-invoices-title">
            {linkedInvoices.length === 0 ? (
              <p className="font-body text-[14px] text-ink-muted">{C.noInvoices}</p>
            ) : (
              linkedInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onOpenInvoice?.(inv.id)}
                  className="daab-focus-ring flex items-center justify-between gap-[var(--space-3)] rounded-field border-b border-line py-[var(--space-3)] text-start last:border-b-0 hover:bg-[color-mix(in_srgb,var(--ink)_3%,transparent)]"
                >
                  <span className="flex flex-col">
                    <span className="font-body text-[14px] font-medium text-ink">{inv.invoiceNumber}</span>
                    <span className="font-body text-[12px] text-ink-muted">{formatDayMonth(inv.dueDate, lang)} · {invoiceStatusLabel(inv.status, isAr)}</span>
                  </span>
                  <span className="font-display text-[14px] font-semibold text-ink" dir={moneyDir(lang)}>{formatMoney(netTotal(inv), inv.currency, lang, t.dashboard.currency)}</span>
                </button>
              ))
            )}
          </SideCard>

          <SideCard title={C.manageTitle} labelledBy="contract-manage-title">
            <div className="flex flex-wrap gap-[var(--space-2)]">
              <button type="button" onClick={onEdit} className={smallButton}>{C.edit}</button>
              {(c.status === 'draft' || c.status === 'under_review') && (
                <>
                  <button type="button" onClick={onSendForSignature} className={smallButton}>{C.sign.send}</button>
                  <button type="button" onClick={onPrintForSignature} className={smallButton}>{C.sign.print}</button>
                </>
              )}
              {(c.status === 'draft' || c.status === 'under_review') && <button type="button" onClick={() => onStatus('active')} className={smallButton}>{C.approve}</button>}
              {c.status === 'active' && <button type="button" onClick={() => onStatus('completed')} className={smallButton}>{C.complete}</button>}
              {c.status !== 'terminated' && (
                <button type="button" onClick={() => onStatus('terminated')} className={`${smallButton} text-danger`}>{C.terminate}</button>
              )}
              <button type="button" onClick={onDelete} className={`${smallButton} text-danger`}>{C.delete}</button>
            </div>
          </SideCard>

          {c.activityHistory && c.activityHistory.length > 0 && (
            <SideCard title={C.activityTitle} labelledBy="contract-activity-title">
              <ul className="flex flex-col">
                {c.activityHistory.map((act) => (
                  <li key={act.id} className="flex items-start justify-between gap-[var(--space-3)] border-b border-line py-[var(--space-2)] last:border-b-0">
                    <span className="flex flex-col">
                      <span className="font-body text-[14px] text-ink" dir="auto">{contractActivityLabel(act.action, lang === 'ar')}</span>
                      <span className="font-body text-[12px] text-ink-muted" dir="auto">{act.actor}</span>
                    </span>
                    <span className="shrink-0 font-body text-[12px] text-ink-muted">{formatDayMonth(act.timestamp.slice(0, 10), lang)}</span>
                  </li>
                ))}
              </ul>
            </SideCard>
          )}

          <button type="button" onClick={onBack} className={`${smallButton} self-start`}>{C.back}</button>
        </div>
      </div>
    </div>
  );
}
