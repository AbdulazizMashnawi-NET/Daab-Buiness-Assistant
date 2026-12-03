// New / edit / renew contract — Figma «11a الأساسيات», «11b التفاصيل», «11c المراجعة والحفظ».
// Replaces the old 10-step modal. Saving goes through ContractsView's onSaveContract.
import { ArrowDown, ArrowUp, ChevronLeft, Plus, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useLanguage } from '../../context/LanguageContext';
import { useContractLibrary } from '../../hooks/useContractLibrary';
import type { ContractClause, ContractStatus, ContractType } from '../../types/business';
import { Button, Checkbox, Chip, IconCheck, IconDauob, TextField } from '../../ui';
import { contractTypeLabel } from '../../utils/businessLabels';
import { formatDayMonth, formatFullDate, formatMoney, moneyDir } from '../../utils/format';
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  coveredTemplates,
  CLAUSE_TEMPLATE_KEYS,
  openTerms,
  dauobChecks,
  durationMonths,
  followUpTasks,
  paymentsPercent,
  stepErrors,
  totals,
  type ContractFormState,
  type FieldError,
  type FieldKey,
  type PartyForm,
} from './contractFormModel';
import { SaveClauseButton, SaveTemplate, SavedClauses, SavedTemplates } from './ContractLibraryParts';
import { shortTermDays } from './contractsModel';

export type ContractFormMode = 'new' | 'edit' | 'renew';
export type ContractFormAction = 'activate' | 'approval' | 'paper' | 'draft';
type Step = 1 | 2 | 3;

const TYPES: ContractType[] = ['service', 'consulting', 'supply', 'nda', 'employment', 'partnership', 'other'];
const CURRENCIES = ['SAR', 'USD', 'EUR', 'AED'];
const VAT_RATES = [0, 5, 15];
const ACTION_STATUS: Record<ContractFormAction, ContractStatus> = { activate: 'active', approval: 'under_review', paper: 'under_review', draft: 'draft' };

export interface ContractFormProps {
  initial: ContractFormState;
  mode: ContractFormMode;
  startStep?: Step;
  /** Clients from existing contracts, for the «عميل موجود» picker. */
  existingClients: PartyForm[];
  /** Owner key for the on-device autosave of new contracts (guest or uid). */
  autosaveKey: string | null;
  todayIso: string;
  onSave: (form: ContractFormState, status: ContractStatus, addFollowUps: boolean, action: ContractFormAction) => void;
  onCancel: () => void;
  onUpload: () => void;
}

const inputClass =
  'daab-focus-ring min-h-[44px] w-full min-w-0 rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[15px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none';
const linkButton =
  'daab-focus-ring inline-flex min-h-[44px] items-center gap-[var(--space-2)] rounded-field font-body text-[14px] font-medium text-brand-text hover:underline';
const ghostButton =
  'daab-focus-ring inline-flex min-h-[44px] items-center rounded-pill px-[var(--space-4)] font-body text-[15px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]';

let uid = 0;
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(uid += 1)}`;

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  const id = `contract-form-section-${n}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-[var(--space-5)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <div className="flex items-start gap-[var(--space-3)]">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-tint font-display text-[14px] font-bold text-on-tint">{n}</span>
        <div className="flex flex-col gap-0.5">
          <h2 id={id} className="font-display text-[20px] font-semibold text-ink">{title}</h2>
          {hint && <p className="font-body text-[13px] text-ink-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function TextArea({ label, value, onChange, max, placeholder, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; max?: number; placeholder?: string; rows?: number }) {
  const { t } = useLanguage();
  const id = useMemo(() => newId('ta'), []);
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="flex items-baseline justify-between gap-[var(--space-3)]">
        <label htmlFor={id} className="font-body text-[14px] font-medium text-ink">{label}</label>
        {max && <span className="font-body text-[12px] text-ink-muted" aria-live="polite">{t.contractForm.counter(value.length, max)}</span>}
      </div>
      <textarea
        id={id}
        dir="auto"
        rows={rows}
        maxLength={max}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="daab-focus-ring w-full resize-y rounded-field border border-line bg-surface-raised px-[var(--space-4)] py-[var(--space-3)] font-body text-[15px] leading-[1.7] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
      />
    </div>
  );
}

function DarkCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside data-rise aria-label={title} className="flex flex-col gap-[var(--space-3)] rounded-card bg-sidebar p-[var(--space-6)] text-on-dark">
      <p className="flex items-center gap-[var(--space-2)] font-display text-[17px] font-semibold">
        <IconDauob className="text-brand" />
        {title}
      </p>
      {children}
    </aside>
  );
}

export function ContractForm({ initial, mode, startStep = 1, existingClients, autosaveKey, todayIso, onSave, onCancel, onUpload }: ContractFormProps) {
  const { t, lang } = useLanguage();
  const F = t.contractForm;
  const storageKey = mode === 'new' && autosaveKey ? `daab-contract-form:${autosaveKey}` : null;

  // Restore an unfinished new contract from this device.
  const [restored, setRestored] = useState(false);
  const [form, setForm] = useState<ContractFormState>(() => {
    if (!storageKey) return initial;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        setTimeout(() => setRestored(true), 0);
        return { ...initial, ...(JSON.parse(raw) as ContractFormState) };
      }
    } catch {
      // ignore
    }
    return initial;
  });
  const [step, setStep] = useState<Step>(startStep);
  const [showErrors, setShowErrors] = useState(false);
  const [action, setAction] = useState<ContractFormAction>(mode === 'edit' && initial.status === 'draft' ? 'draft' : 'activate');
  const [confirmed, setConfirmed] = useState(false);
  const [addFollowUps, setAddFollowUps] = useState(true);
  // Follow-ups are offered once, when a contract first becomes active (not when re-saving an active one).
  const offerFollowUps = initial.status !== 'active';
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [editingClause, setEditingClause] = useState<string | null>(null);
  const [newOb, setNewOb] = useState({ first: '', second: '' });
  const topRef = useRef<HTMLDivElement>(null);
  const saved = useContractLibrary(autosaveKey);
  const dirty = useRef(false);

  useEffect(() => {
    if (!storageKey || !dirty.current) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(form));
      } catch {
        // storage full or blocked: the form still works, it just isn't kept
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form, storageKey]);

  const update = (patch: Partial<ContractFormState>) => {
    dirty.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };
  const clearAutosave = () => {
    if (!storageKey) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const errors = { ...stepErrors(form, 1), ...stepErrors(form, 2) };
  const stepErrorCount = (s: 1 | 2) => Object.keys(stepErrors(form, s)).length;
  const visibleError = (key: FieldKey): FieldError | undefined => {
    const e = errors[key];
    if (!e) return undefined;
    return e === 'required' && !showErrors ? undefined : e;
  };
  const errorText = (e?: FieldError) =>
    e === 'required' ? F.required : e === 'taxId' ? F.taxIdError : e === 'email' ? F.emailError : e === 'dates' ? F.datesBad : undefined;

  const money = (n: number) => formatMoney(n, form.currency, lang, t.dashboard.currency);
  const sums = totals(form);
  const months = durationMonths(form.startDate, form.endDate);
  const shortDays = shortTermDays(form.startDate, form.endDate);
  const monthsText = shortDays ? t.contractsUi.days(shortDays) : months ? t.contractsUi.months(months) : '—';
  const checks = dauobChecks(form);
  const typeName = contractTypeLabel(form.contractType, lang === 'ar');
  const followUps = followUpTasks(form, todayIso, { first: F.followFirst, payment: F.followPayment, renewal: F.followRenewal });

  const goTo = (s: Step) => {
    setStep(s);
    setShowErrors(false);
    topRef.current?.scrollIntoView({ block: 'start' });
  };
  const next = () => {
    if (step < 3 && stepErrorCount(step as 1 | 2) > 0) {
      setShowErrors(true);
      return;
    }
    goTo((step + 1) as Step);
  };
  const save = (chosen: ContractFormAction) => {
    if (stepErrorCount(1) > 0) {
      goTo(1);
      setShowErrors(true);
      return;
    }
    if (chosen === 'activate' && !confirmed) return;
    clearAutosave();
    onSave(form, ACTION_STATUS[chosen], chosen === 'activate' && offerFollowUps && addFollowUps, chosen);
  };

  const setParty = (side: 'first' | 'second', patch: Partial<PartyForm>) => update({ [side]: { ...form[side], ...patch } } as Partial<ContractFormState>);
  const addClause = (clause: Omit<ContractClause, 'id'>) => update({ clauses: [...form.clauses, { ...clause, id: newId('cl') }] });
  const moveClause = (i: number, d: -1 | 1) => {
    const list = [...form.clauses];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    update({ clauses: list });
  };
  const covered = coveredTemplates(form.clauses);
  const templates = CLAUSE_TEMPLATE_KEYS.filter((k) => !covered.has(k));
  const gaps = openTerms(form);
  const needsEmail = action === 'approval' && !form.second.email.trim();

  const footerMessage =
    step === 3 ? F.footerReview : showErrors && stepErrorCount(step) > 0 ? F.footerFix(stepErrorCount(step)) : stepErrorCount(step as 1 | 2) === 0 ? F.footerOk : '';

  // ---------- pieces ----------
  const partyCard = (side: 'first' | 'second') => {
    const p = form[side];
    const k = side === 'first' ? { name: 'firstName', tax: 'firstTax', email: 'firstEmail' } : { name: 'secondName', tax: 'secondTax', email: 'secondEmail' };
    return (
      <fieldset className="flex min-w-0 flex-1 flex-col gap-[var(--space-3)] rounded-[20px] bg-surface p-[var(--space-5)]">
        <legend className="sr-only">{side === 'first' ? F.firstParty : F.secondParty}</legend>
        <div className="flex items-center justify-between gap-[var(--space-2)]">
          <p className="font-display text-[17px] font-semibold text-ink">{side === 'first' ? F.firstParty : F.secondParty}</p>
          <span className={`rounded-pill px-[var(--space-3)] py-0.5 font-body text-[12px] font-medium ${side === 'first' ? 'bg-line text-ink' : 'bg-tint text-on-tint'}`}>
            {side === 'first' ? F.youBadge : F.clientBadge}
          </span>
        </div>
        {side === 'second' && existingClients.length > 0 && (
          <select
            aria-label={F.existingClient}
            className={inputClass}
            value={existingClients.findIndex((c) => c.name === p.name)}
            onChange={(e) => {
              const c = existingClients[Number(e.target.value)];
              setParty('second', c ? { ...c } : { name: '', taxId: '', email: '', phone: '', address: '' });
            }}
          >
            <option value={-1}>{F.newClient}</option>
            {existingClients.map((c, i) => (
              <option key={`${c.name}-${i}`} value={i}>
                {c.name} · {F.existingClient}
              </option>
            ))}
          </select>
        )}
        <TextField label={F.name} value={p.name} onChange={(e) => setParty(side, { name: e.target.value })} error={errorText(visibleError(k.name as FieldKey))} autoComplete={side === 'first' ? 'organization' : 'off'} />
        <TextField label={F.taxId} value={p.taxId} onChange={(e) => setParty(side, { taxId: e.target.value.replace(/[^\d]/g, '').slice(0, 15) })} inputMode="numeric" ltrValue error={errorText(visibleError(k.tax as FieldKey))} />
        <TextField label={F.email} type="email" value={p.email} onChange={(e) => setParty(side, { email: e.target.value })} ltrValue error={errorText(visibleError(k.email as FieldKey))} />
        <TextField label={F.phone} type="tel" value={p.phone} onChange={(e) => setParty(side, { phone: e.target.value })} ltrValue />
        <TextField label={F.address} value={p.address} onChange={(e) => setParty(side, { address: e.target.value })} />
      </fieldset>
    );
  };

  const obligationsList = (side: 'first' | 'second') => {
    const key = side === 'first' ? 'firstObligations' : 'secondObligations';
    const list = form[key];
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-2)] rounded-[16px] bg-surface p-[var(--space-4)]">
        <p className="font-display text-[15px] font-semibold text-ink">{side === 'first' ? F.firstObligations : F.secondObligations}</p>
        <ul className="flex flex-col gap-[var(--space-2)]">
          {list.map((o) => (
            <li key={o.id} className="flex items-center gap-[var(--space-2)] rounded-field bg-surface-raised ps-[var(--space-3)]">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-pill bg-brand" />
              <span className="min-w-0 flex-1 py-[var(--space-2)] font-body text-[14px] text-ink" dir="auto">{o.description}</span>
              <button type="button" onClick={() => update({ [key]: list.filter((x) => x.id !== o.id) } as Partial<ContractFormState>)} aria-label={F.remove(o.description)} className="daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-field text-ink-muted hover:text-danger">
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-[var(--space-2)]"
          onSubmit={(e) => {
            e.preventDefault();
            const text = newOb[side].trim();
            if (!text) return;
            update({ [key]: [...list, { id: newId('ob'), description: text }] } as Partial<ContractFormState>);
            setNewOb((v) => ({ ...v, [side]: '' }));
          }}
        >
          <input aria-label={side === 'first' ? F.firstObligations : F.secondObligations} placeholder={F.obligationPlaceholder} value={newOb[side]} onChange={(e) => setNewOb((v) => ({ ...v, [side]: e.target.value }))} className={inputClass} />
          <button type="submit" className={`${linkButton} shrink-0`}>
            <Plus size={16} aria-hidden="true" />
            {F.addObligation}
          </button>
        </form>
      </div>
    );
  };

  const reviewCard = (title: string, s: Step, rows: [string, ReactNode][]) => (
    <section className="flex flex-col rounded-card bg-surface-raised p-[var(--space-6)]">
      <div className="flex items-center justify-between gap-[var(--space-3)] border-b border-line pb-[var(--space-3)]">
        <h3 className="font-display text-[17px] font-semibold text-ink">{title}</h3>
        <button type="button" onClick={() => goTo(s)} className={linkButton}>{F.edit}</button>
      </div>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-[var(--space-4)] border-b border-line py-[var(--space-3)] last:border-b-0">
            <dt className="shrink-0 font-body text-[13px] text-ink-muted">{k}</dt>
            <dd className="min-w-0 text-end font-body text-[14px] font-medium text-ink" dir="auto">{v || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  const heading = mode === 'edit' ? F.titleEdit : mode === 'renew' ? F.titleRenew : F.titleNew;

  return (
    <div ref={topRef} className="flex scroll-mt-6 flex-col gap-[var(--space-6)] pb-[var(--space-6)]">
      <nav aria-label={t.contractsUi.breadcrumb} className="flex items-center gap-[var(--space-1)] font-body text-[13px] text-ink-muted">
        <button type="button" onClick={() => setConfirmCancel(true)} className="daab-focus-ring -my-3 min-h-[44px] rounded-field hover:text-ink hover:underline">{t.contractsUi.breadcrumb}</button>
        <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
        <span aria-current="page">{heading}</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-[var(--space-4)]">
        <div className="flex flex-col gap-[6px]">
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink min-[600px]:text-[32px]">{heading}</h1>
          {storageKey && <p className="font-body text-[13px] text-ink-muted">{F.autosaved}</p>}
        </div>
        <div className="flex gap-[var(--space-2)]">
          <Button variant="secondary" onClick={() => save('draft')}>{F.saveDraft}</Button>
          <button type="button" onClick={() => setConfirmCancel(true)} className={ghostButton}>{F.cancel}</button>
        </div>
      </header>

      {restored && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-field bg-tint px-[var(--space-4)] py-[var(--space-2)]">
          <p className="font-body text-[14px] font-medium text-on-tint">{F.restored}</p>
          <button type="button" onClick={() => { clearAutosave(); setForm(initial); setRestored(false); goTo(1); }} className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-2)] font-body text-[14px] font-medium text-on-tint underline">
            {F.startOver}
          </button>
        </div>
      )}

      {/* Stepper */}
      <ol data-rise className="flex items-center gap-[var(--space-3)] rounded-card bg-surface-raised px-[var(--space-4)] py-[var(--space-4)] min-[600px]:px-[var(--space-6)]">
        {F.steps.map((s, i) => {
          const n = (i + 1) as Step;
          const doneStep = n < step;
          const current = n === step;
          return (
            <li key={s.title} className={`flex min-w-0 items-center gap-[var(--space-3)] ${current ? 'flex-1' : 'flex-none min-[600px]:flex-1'}`} aria-current={current ? 'step' : undefined}>
              <button type="button" onClick={() => (n < step ? goTo(n) : undefined)} disabled={n > step} className="daab-focus-ring flex min-w-0 items-center gap-[var(--space-3)] rounded-field text-start disabled:cursor-default">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-pill font-display text-[14px] font-bold ${doneStep ? 'bg-ink text-surface-raised' : current ? 'bg-brand text-on-brand' : 'bg-line text-ink'}`}>
                  {doneStep ? <IconCheck size={16} strokeWidth={2} /> : n}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={`font-display text-[15px] font-semibold ${current || doneStep ? 'text-ink' : 'text-ink-muted'} ${current ? '' : 'max-[599px]:sr-only'}`}>{s.title}</span>
                  <span className="hidden truncate font-body text-[12px] text-ink-muted min-[900px]:block">{s.hint}</span>
                </span>
              </button>
              {i < 2 && <span aria-hidden="true" className={`hidden h-0.5 flex-1 rounded-pill min-[600px]:block ${doneStep ? 'bg-ink' : 'bg-line'}`} />}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-col gap-[var(--space-4)] xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-4)]">
          {step === 1 && (
            <>
              {mode === 'new' && <SavedTemplates {...saved} form={form} newId={newId} onApply={update} />}
              <Section n={1} title={F.typeTitle} hint={F.typeHint}>
                <div role="radiogroup" aria-label={F.typeTitle} className="grid grid-cols-2 gap-[var(--space-3)] min-[900px]:grid-cols-4">
                  {TYPES.map((type) => {
                    const selected = form.contractType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => update({ contractType: type })}
                        className={`daab-focus-ring flex min-h-[72px] flex-col items-start gap-0.5 rounded-[16px] p-[var(--space-4)] text-start ${selected ? 'border-2 border-brand bg-tint text-on-tint' : 'border border-line bg-surface-raised text-ink hover:border-ink-muted'}`}
                      >
                        <span className="font-display text-[16px] font-semibold">{contractTypeLabel(type, lang === 'ar')}</span>
                        <span className={`font-body text-[12px] ${selected ? 'text-on-tint' : 'text-ink-muted'}`}>{F.typeHints[type]}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section n={2} title={F.titleSection}>
                <div className="flex flex-col gap-[var(--space-2)]">
                  <TextField label={F.titleLabel} placeholder={F.titlePlaceholder} value={form.title} maxLength={TITLE_MAX} onChange={(e) => update({ title: e.target.value })} error={errorText(visibleError('title'))} />
                  <p className="font-body text-[12px] text-ink-muted" aria-live="polite">{F.counter(form.title.length, TITLE_MAX)}</p>
                </div>
                <TextArea label={F.descriptionLabel} placeholder={F.descriptionPlaceholder} value={form.description} max={DESCRIPTION_MAX} onChange={(v) => update({ description: v })} />
              </Section>

              <Section n={3} title={F.partiesTitle} hint={F.partiesHint}>
                <div className="flex flex-col gap-[var(--space-4)] lg:flex-row lg:items-start">
                  {partyCard('first')}
                  {partyCard('second')}
                </div>
              </Section>
            </>
          )}

          {step === 2 && (
            <>
              <Section n={4} title={F.scopeTitle} hint={F.scopeHint}>
                <TextArea label={F.scopeLabel} value={form.scope} onChange={(v) => update({ scope: v })} rows={3} />
                <div className="flex flex-col gap-[var(--space-3)] lg:flex-row lg:items-start">
                  {obligationsList('first')}
                  {obligationsList('second')}
                </div>
              </Section>

              <Section n={5} title={F.financeTitle}>
                <div className="grid grid-cols-1 gap-[var(--space-3)] min-[600px]:grid-cols-3">
                  <TextField label={F.valueLabel} type="number" inputMode="decimal" min={0} value={form.value || ''} onChange={(e) => update({ value: Math.max(0, Number(e.target.value)) })} ltrValue />
                  <label className="flex flex-col gap-[var(--space-2)]">
                    <span className="font-body text-[14px] font-medium text-ink">{F.currencyLabel}</span>
                    <select className={inputClass} value={form.currency} onChange={(e) => update({ currency: e.target.value })}>
                      {CURRENCIES.map((c) => <option key={c} value={c}>{F.currencies[c]}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-[var(--space-2)]">
                    <span className="font-body text-[14px] font-medium text-ink">{F.vatLabel}</span>
                    <select className={inputClass} value={form.vatRate} onChange={(e) => update({ vatRate: Number(e.target.value) })}>
                      {VAT_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-[var(--space-4)] rounded-[16px] bg-surface p-[var(--space-4)]">
                  <div className="flex gap-[var(--space-6)]">
                    <p className="flex flex-col"><span className="font-body text-[12px] text-ink-muted">{F.subtotal}</span><span className="font-display text-[15px] font-semibold text-ink" dir={moneyDir(lang)}>{money(sums.value)}</span></p>
                    <p className="flex flex-col"><span className="font-body text-[12px] text-ink-muted">{F.tax}</span><span className="font-display text-[15px] font-semibold text-ink" dir={moneyDir(lang)}>{money(sums.tax)}</span></p>
                  </div>
                  <p className="flex flex-col items-end"><span className="font-body text-[12px] text-ink-muted">{F.totalWithTax}</span><span className="font-display text-[26px] font-bold text-ink" dir={moneyDir(lang)}>{money(sums.total)}</span></p>
                </div>

                <div className="flex items-center justify-between gap-[var(--space-3)]">
                  <h3 className="font-display text-[16px] font-semibold text-ink">{F.scheduleTitle}</h3>
                  {form.payments.length > 0 && (
                    <span className={`rounded-pill px-[var(--space-3)] py-0.5 font-body text-[12px] font-medium ${checks.paymentsOk ? 'bg-success-bg text-success' : 'bg-danger-bg text-danger'}`}>{F.scheduleTotal(paymentsPercent(form))}</span>
                  )}
                </div>
                {form.payments.length === 0 ? (
                  <p className="font-body text-[14px] text-ink-muted">{F.noPayments}</p>
                ) : (
                  <div className="flex flex-col rounded-[16px] border border-line">
                    {form.payments.map((p, i) => (
                      <div key={p.id} className="grid grid-cols-2 items-end gap-[var(--space-3)] border-b border-line p-[var(--space-3)] last:border-b-0 lg:grid-cols-[minmax(0,1.3fr)_90px_minmax(0,1fr)_minmax(0,1.2fr)_44px] lg:items-center">
                        <label className="flex flex-col gap-1">
                          <span className="font-body text-[12px] text-ink-muted lg:sr-only">{F.scheduleCols.name}</span>
                          <input className={inputClass} value={p.name} onChange={(e) => update({ payments: form.payments.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)) })} />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-body text-[12px] text-ink-muted lg:sr-only">{F.scheduleCols.percent}</span>
                          <input className={inputClass} type="number" min={0} max={100} inputMode="decimal" dir="ltr" value={p.percent} onChange={(e) => update({ payments: form.payments.map((x) => (x.id === p.id ? { ...x, percent: Math.min(100, Math.max(0, Number(e.target.value))) } : x)) })} />
                        </label>
                        <p className="flex flex-col gap-1">
                          <span className="font-body text-[12px] text-ink-muted lg:sr-only">{F.scheduleCols.amount}</span>
                          <span className="font-display text-[15px] font-semibold text-ink" dir={moneyDir(lang)}>{money((sums.total * (Number(p.percent) || 0)) / 100)}</span>
                        </p>
                        <label className="flex flex-col gap-1">
                          <span className="font-body text-[12px] text-ink-muted lg:sr-only">{F.scheduleCols.due}</span>
                          <input className={inputClass} type="date" value={p.dueDate} onChange={(e) => update({ payments: form.payments.map((x) => (x.id === p.id ? { ...x, dueDate: e.target.value } : x)) })} />
                        </label>
                        <button type="button" onClick={() => update({ payments: form.payments.filter((x) => x.id !== p.id) })} aria-label={F.remove(p.name || F.paymentName(i + 1))} className="daab-focus-ring flex size-[44px] items-center justify-center justify-self-end rounded-field text-ink-muted hover:text-danger">
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className={`${linkButton} self-start`}
                  onClick={() => {
                    const n = form.payments.length + 1;
                    const left = Math.max(0, 100 - paymentsPercent(form));
                    update({ payments: [...form.payments, { id: newId('p'), name: F.paymentName(n), percent: left || 0, dueDate: form.payments.length ? form.endDate || form.startDate : form.startDate }] });
                  }}
                >
                  <Plus size={16} aria-hidden="true" />
                  {F.addPayment}
                </button>
              </Section>

              <Section n={6} title={F.datesTitle}>
                <div className="grid grid-cols-1 gap-[var(--space-3)] min-[600px]:grid-cols-3">
                  <TextField label={F.startDate} type="date" value={form.startDate} onChange={(e) => update({ startDate: e.target.value })} error={errorText(visibleError('startDate'))} />
                  <TextField label={F.endDate} type="date" value={form.endDate} onChange={(e) => update({ endDate: e.target.value })} error={errorText(visibleError('endDate'))} />
                  <div className="flex flex-col gap-[var(--space-2)]">
                    <span className="font-body text-[14px] font-medium text-ink">{F.duration}</span>
                    <p className="flex min-h-[48px] items-center rounded-field bg-tint px-[var(--space-4)] font-body text-[15px] font-medium text-on-tint" aria-live="polite">{F.durationAuto(monthsText)}</p>
                  </div>
                </div>
                {form.endDate && (
                  <TextField label={F.noticeDays} type="number" inputMode="numeric" min={0} max={365} value={form.noticeDays || ''} onChange={(e) => update({ noticeDays: Math.min(365, Math.max(0, Math.round(Number(e.target.value)))) })} ltrValue />
                )}
                {form.endDate && (
                  <p role="status" className={`rounded-field px-[var(--space-4)] py-[var(--space-2)] font-body text-[13px] ${errors.endDate ? 'bg-danger-bg text-danger' : 'bg-success-bg text-success'}`}>
                    {errors.endDate ? F.datesBad : F.datesOk}
                  </p>
                )}
              </Section>

              <Section n={7} title={F.clausesTitle} hint={F.clausesHint}>
                <ul className="flex flex-col gap-[var(--space-3)]">
                  {form.clauses.map((c, i) => (
                    <li key={c.id} className="flex flex-col gap-[var(--space-2)] rounded-[16px] bg-surface p-[var(--space-4)]">
                      {editingClause === c.id ? (
                        <>
                          <input aria-label={F.clauseTitleLabel} className={inputClass} value={c.title} onChange={(e) => update({ clauses: form.clauses.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)) })} />
                          <textarea aria-label={F.clauseContentLabel} dir="auto" rows={3} className="daab-focus-ring w-full rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] leading-[1.7] text-ink focus:border-brand focus:outline-none" value={c.content} onChange={(e) => update({ clauses: form.clauses.map((x) => (x.id === c.id ? { ...x, content: e.target.value } : x)) })} />
                          <button type="button" onClick={() => setEditingClause(null)} className={`${linkButton} self-end`}>{F.done}</button>
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
                            <p className="flex items-center gap-[var(--space-2)] font-display text-[15px] font-semibold text-ink" dir="auto">
                              {c.title || F.newClauseTitle}
                              {c.clauseType === 'confidentiality' && <span className="rounded-pill bg-tint px-[var(--space-2)] py-0.5 font-body text-[11px] font-medium text-on-tint">{F.ready}</span>}
                            </p>
                            <div className="flex items-center">
                              <button type="button" onClick={() => moveClause(i, -1)} disabled={i === 0} aria-label={`${F.moveUp}: ${c.title}`} className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field text-ink-muted hover:text-ink disabled:opacity-30"><ArrowUp size={16} aria-hidden="true" /></button>
                              <button type="button" onClick={() => moveClause(i, 1)} disabled={i === form.clauses.length - 1} aria-label={`${F.moveDown}: ${c.title}`} className="daab-focus-ring flex size-[44px] items-center justify-center rounded-field text-ink-muted hover:text-ink disabled:opacity-30"><ArrowDown size={16} aria-hidden="true" /></button>
                              {autosaveKey && <SaveClauseButton {...saved} clause={c} />}
                              <button type="button" onClick={() => setEditingClause(c.id)} className={`${linkButton} px-[var(--space-2)]`}>{F.edit}</button>
                              <button type="button" onClick={() => update({ clauses: form.clauses.filter((x) => x.id !== c.id) })} className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-2)] font-body text-[14px] text-ink-muted hover:text-danger">{F.delete}</button>
                            </div>
                          </div>
                          {c.content && <p className="font-body text-[14px] leading-[1.7] text-ink-muted" dir="auto">{c.content}</p>}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                {templates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                    <span className="font-body text-[13px] text-ink-muted">{F.suggestions}</span>
                    {templates.map((k) => (
                      <Chip key={k} onClick={() => addClause({ ...F.clauseTemplates[k], clauseType: k === 'termination' ? 'termination' : k === 'confidentiality' ? 'confidentiality' : 'general' })}>+ {F.clauseTemplates[k].title}</Chip>
                    ))}
                  </div>
                )}
                <SavedClauses {...saved} onAdd={addClause} />
                <button
                  type="button"
                  className={`${linkButton} self-start`}
                  onClick={() => {
                    const id = newId('cl');
                    update({ clauses: [...form.clauses, { id, title: '', content: '', clauseType: 'general' }] });
                    setEditingClause(id);
                  }}
                >
                  <Plus size={16} aria-hidden="true" />
                  {F.addEmptyClause}
                </button>
              </Section>
            </>
          )}

          {step === 3 && (
            <>
              <section aria-labelledby="contract-review-title" className="flex flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)]">
                <span className="self-start rounded-pill bg-tint px-[var(--space-3)] py-0.5 font-body text-[12px] font-medium text-on-tint">{F.contractTypeBadge(typeName)}</span>
                <h2 id="contract-review-title" className="font-display text-[26px] font-bold leading-tight text-ink" dir="auto">{form.title}</h2>
                <div className="grid grid-cols-2 gap-[var(--space-3)] lg:grid-cols-4">
                  <p className="flex flex-col gap-1 rounded-[16px] bg-surface p-[var(--space-4)]"><span className="font-body text-[12px] text-ink-muted">{F.summaryParties}</span><span className="font-display text-[15px] font-semibold text-ink">{F.you} ⇄ {form.second.name}</span></p>
                  <p className="flex flex-col gap-1 rounded-[16px] bg-tint p-[var(--space-4)]"><span className="font-body text-[12px] text-on-tint">{F.summaryTotal}</span><span className="font-display text-[18px] font-bold text-on-tint" dir={moneyDir(lang)}>{money(sums.total)}</span></p>
                  <p className="flex flex-col gap-1 rounded-[16px] bg-surface p-[var(--space-4)]"><span className="font-body text-[12px] text-ink-muted">{F.summaryFromTo}</span><span className="font-display text-[15px] font-semibold text-ink">{form.endDate ? `${formatDayMonth(form.startDate, lang)} – ${form.endDate.slice(0, 4) === form.startDate.slice(0, 4) ? formatDayMonth(form.endDate, lang) : formatFullDate(form.endDate, lang)}` : formatFullDate(form.startDate, lang)}</span></p>
                  <p className="flex flex-col gap-1 rounded-[16px] bg-surface p-[var(--space-4)]"><span className="font-body text-[12px] text-ink-muted">{F.summaryDuration}</span><span className="font-display text-[15px] font-semibold text-ink">{monthsText}</span></p>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-[var(--space-4)] lg:grid-cols-2">
                {reviewCard(F.sectionBasics, 1, [[F.rows.type, typeName], [F.rows.title, form.title], [F.rows.description, form.description]])}
                {reviewCard(F.sectionParties, 1, [[F.rows.first, form.first.name], [F.rows.second, form.second.name], [F.rows.clientTax, form.second.taxId ? <span dir="ltr">{form.second.taxId}</span> : '']])}
                {reviewCard(F.sectionScope, 2, [[F.rows.scope, form.scope], [F.rows.yourObligations, F.obligationsCount(form.firstObligations.length)], [F.rows.clientObligations, F.obligationsCount(form.secondObligations.length)]])}
                {reviewCard(F.sectionFinance, 2, [
                  [F.rows.value, <span dir={moneyDir(lang)}>{money(sums.value)}</span>],
                  [F.rows.tax(form.vatRate), <span dir={moneyDir(lang)}>{money(sums.tax)}</span>],
                  [F.rows.payments, form.payments.length ? F.paymentsSummary(form.payments.length, form.payments.map((p) => money((sums.total * p.percent) / 100)).join('، ')) : ''],
                ])}
                {reviewCard(F.sectionDates, 2, [[F.rows.start, formatFullDate(form.startDate, lang)], [F.rows.end, form.endDate ? formatFullDate(form.endDate, lang) : ''], [F.rows.duration, monthsText]])}
                {reviewCard(F.sectionClauses, 2, [[F.rows.clauseCount, F.clausesCount(form.clauses.length)], [F.rows.clauses, form.clauses.map((c) => c.title).filter(Boolean).join('، ')]])}
              </div>

              {autosaveKey && <SaveTemplate {...saved} form={form} />}

              <section aria-labelledby="contract-next-title" className="flex flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)]">
                <h2 id="contract-next-title" className="font-display text-[20px] font-semibold text-ink">{F.whatNext}</h2>
                <div role="radiogroup" aria-labelledby="contract-next-title" className="grid grid-cols-1 gap-[var(--space-3)] lg:grid-cols-2">
                  {(['activate', 'approval', 'paper', 'draft'] as ContractFormAction[]).map((a) => {
                    const selected = action === a;
                    return (
                      <button key={a} type="button" role="radio" aria-checked={selected} onClick={() => setAction(a)} className={`daab-focus-ring flex flex-col items-start gap-[var(--space-1)] rounded-[16px] p-[var(--space-4)] text-start ${selected ? 'border-2 border-brand bg-tint text-on-tint' : 'border border-line bg-surface-raised text-ink hover:border-ink-muted'}`}>
                        <span className="flex items-center gap-[var(--space-2)] font-display text-[16px] font-semibold">
                          <span aria-hidden="true" className={`flex size-5 items-center justify-center rounded-pill border-2 ${selected ? 'border-brand' : 'border-ink-muted'}`}>{selected && <span className="size-2.5 rounded-pill bg-brand" />}</span>
                          {F.actions[a].title}
                        </span>
                        <span className={`font-body text-[13px] leading-[1.6] ${selected ? 'text-on-tint' : 'text-ink-muted'}`}>{F.actions[a].body}</span>
                      </button>
                    );
                  })}
                </div>
                {needsEmail && <p role="alert" className="font-body text-[13px] text-danger">{F.needEmail}</p>}
                {gaps > 0 && <p className="rounded-field bg-tint px-[var(--space-4)] py-[var(--space-3)] font-body text-[13px] text-on-tint">{F.openTerms(gaps)}</p>}
                {action === 'activate' && <Checkbox label={F.confirmCheck} checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />}
              </section>
            </>
          )}

          {/* Footer bar */}
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-card bg-surface-raised px-[var(--space-6)] py-[var(--space-4)]">
            <p role="status" className={`font-body text-[13px] ${showErrors && step < 3 && stepErrorCount(step as 1 | 2) > 0 ? 'text-danger' : step < 3 ? 'text-success' : 'text-ink-muted'}`}>{footerMessage}</p>
            <div className="flex gap-[var(--space-2)]">
              {step > 1 && <Button variant="secondary" onClick={() => goTo((step - 1) as Step)}>{F.back}</Button>}
              {step < 3 ? (
                <Button onClick={next}>{F.next(F.steps[step].title)}</Button>
              ) : (
                <Button onClick={() => save(action)} disabled={(action === 'activate' && !confirmed) || needsEmail}>{F.primary[action]}</Button>
              )}
            </div>
          </div>
        </div>

        {/* Dauob side column */}
        <div className="flex flex-col gap-[var(--space-4)] xl:sticky xl:top-[var(--space-6)] xl:w-[300px] xl:shrink-0">
          {step === 1 && (
            <DarkCard title={F.dauobHelpsTitle}>
              <p className="font-body text-[14px] leading-[1.7] text-on-dark">{F.dauobHelpsBody}</p>
              <button type="button" onClick={onUpload} className="daab-focus-ring flex min-h-[96px] flex-col items-center justify-center gap-[var(--space-2)] rounded-[16px] border-2 border-dashed border-on-dark-muted font-body text-[14px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--on-dark)_6%,transparent)]">
                <Upload size={20} aria-hidden="true" className="text-brand" />
                {F.uploadPdf}
              </button>
              <div className="flex flex-col gap-[var(--space-1)] rounded-[16px] bg-[color-mix(in_srgb,var(--on-dark)_8%,transparent)] p-[var(--space-4)]">
                <p className="font-body text-[12px] font-medium text-brand">{F.tipLabel}</p>
                <p className="font-body text-[13px] leading-[1.7] text-on-dark-muted">{F.tipByType(typeName)}</p>
              </div>
            </DarkCard>
          )}
          {step === 2 && (
            <DarkCard title={F.checkTitle}>
              <ul className="flex flex-col gap-[var(--space-3)]">
                {[
                  { ok: checks.paymentsOk, title: form.payments.length ? F.checkPayments(checks.paymentsPct) : F.checkNoPayments, hint: form.payments.length ? F.checkPaymentsHint(form.payments.length) : '' },
                  { ok: checks.datesOk, title: checks.datesOk ? F.checkDates : F.checkDatesBad, hint: months ? F.checkDatesHint(monthsText) : '' },
                  { ok: checks.termination, title: checks.termination ? F.checkTerminationOk : F.checkTermination, hint: checks.termination ? '' : F.checkTerminationHint },
                ].map((c) => (
                  <li key={c.title} className="flex items-start gap-[var(--space-3)]">
                    <span aria-hidden="true" className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-pill font-display text-[12px] font-bold ${c.ok ? 'bg-success-bg text-success' : 'bg-brand text-on-brand'}`}>{c.ok ? <IconCheck size={12} strokeWidth={2} /> : '!'}</span>
                    <span className="flex flex-col">
                      <span className="font-body text-[14px] font-medium text-on-dark">{c.title}</span>
                      {c.hint && <span className="font-body text-[12px] leading-[1.6] text-on-dark-muted">{c.hint}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {!checks.termination && (
                <button type="button" onClick={() => addClause({ ...F.clauseTemplates.termination, clauseType: 'termination' })} className="daab-focus-ring inline-flex min-h-[44px] items-center justify-center rounded-pill border border-on-dark-muted px-[var(--space-5)] font-body text-[15px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--on-dark)_8%,transparent)]">
                  {F.addTermination}
                </button>
              )}
            </DarkCard>
          )}
          {step === 3 && action === 'activate' && offerFollowUps && followUps.length > 0 && (
            <DarkCard title={F.readyTitle}>
              <p className="font-body text-[14px] leading-[1.7] text-on-dark-muted">{F.readyBody}</p>
              <ul className="flex flex-col gap-[var(--space-2)]">
                {followUps.map((task) => (
                  <li key={task.title} className="flex items-start gap-[var(--space-2)] font-body text-[14px] text-on-dark">
                    <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rotate-45 bg-brand" />
                    <span dir="auto">{task.title}</span>
                  </li>
                ))}
              </ul>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-[var(--space-3)] font-body text-[14px] text-on-dark">
                <input type="checkbox" checked={addFollowUps} onChange={(e) => setAddFollowUps(e.target.checked)} className="size-5 accent-[var(--brand)]" />
                {F.followAdd}
              </label>
            </DarkCard>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title={F.cancelConfirmTitle}
        body={F.cancelConfirmBody}
        confirmLabel={F.cancelConfirmAction}
        cancelLabel={F.keepEditing}
        closeAriaLabel={F.keepEditing}
        destructive
        onConfirm={() => {
          setConfirmCancel(false);
          clearAutosave();
          onCancel();
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}
