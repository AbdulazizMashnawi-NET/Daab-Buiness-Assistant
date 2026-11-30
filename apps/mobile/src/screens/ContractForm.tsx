// New / edit / renew contract in three steps (Figma M13a–M13c). The fields, checks and the saved
// record come from the web's contractFormModel. Printing for a paper signature comes later.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowDown, ArrowUp, Check, Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Linking, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CLAUSE_TEMPLATE_KEYS, DESCRIPTION_MAX, TITLE_MAX, contractFromForm, coveredTemplates, durationMonths, followUpTasks, hasTermination, openTerms,
  paymentsPercent, stepErrors, totals, type ContractFormState, type FieldKey, type ObligationRow, type PartyForm,
} from '../../../web/src/screens/contracts/contractFormModel';
import type { ContractStatus, ContractType } from '../../../web/src/types/business';
import { getTodayIsoDate } from '../../../web/src/types/task';
import { contractTypeLabel } from '../../../web/src/utils/businessLabels';
import { formatDayMonth, formatFullDate, formatMoney, plainMoneyText } from '../../../web/src/utils/format';
import { useLanguage } from '../i18n';
import { fontFamily, radius, useColors } from '../theme';
import { Button, Checkbox, Chip, TextField, Txt } from '../ui';
import { Calendar } from '../ui/Calendar';
import { Card, Confirm, InfoRow, LinkButton } from '../ui/kit';
import type { ContractsProps } from './Contracts';

export type FormMode = 'new' | 'edit' | 'renew';
type Action = 'activate' | 'approval' | 'draft';

const TYPES: ContractType[] = ['service', 'consulting', 'supply', 'nda', 'employment', 'partnership', 'other'];
const CURRENCIES = ['SAR', 'USD', 'EUR', 'AED'];
const STATUS: Record<Action, ContractStatus> = { activate: 'active', approval: 'under_review', draft: 'draft' };
const DRAFT_KEY = 'daab-contract-form:guest';
const digits = (v: string) => v.replace(/[^\d.]/g, '');

function Area({ label, value, onChange, max }: { label: string; value: string; onChange: (v: string) => void; max?: number }) {
  const colors = useColors();
  const { lang } = useLanguage();
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight="medium">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        multiline
        maxLength={max}
        style={{ minHeight: 84, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: colors.ink, backgroundColor: colors['surface-raised'], fontFamily: fontFamily(lang, 'body'), fontSize: 14, textAlignVertical: 'top', textAlign: lang === 'ar' ? 'right' : 'left' }}
      />
    </View>
  );
}

function DateField({ label, value, onChange, empty }: { label: string; value: string; onChange: (v: string) => void; empty: string }) {
  const colors = useColors();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight="medium">{label}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value || empty}`} aria-expanded={open} onPress={() => setOpen(!open)} style={{ height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, justifyContent: 'center' }}>
        <Txt color={value ? 'ink' : 'ink-muted'}>{value ? formatFullDate(value, lang) : empty}</Txt>
      </Pressable>
      {open && <Calendar value={value} onPick={(v) => { onChange(v); setOpen(false); }} />}
    </View>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

function IconAction({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
}

export function ContractForm({ records, saveContract, addTasks, toast, mode, initial, onCancel, onSaved }: ContractsProps & {
  mode: FormMode;
  initial: ContractFormState;
  onCancel: () => void;
  onSaved: (id: string) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const F = t.contractForm;
  const isAr = lang === 'ar';
  const today = getTodayIsoDate();
  const [form, setForm] = useState(initial);
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(false);
  const [action, setAction] = useState<Action>('draft');
  const [confirmed, setConfirmed] = useState(false);
  const [follow, setFollow] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [restored, setRestored] = useState(false);
  const dirty = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const update = (patch: Partial<ContractFormState>) => {
    dirty.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };

  // A new contract is autosaved on this device, like the web form.
  useEffect(() => {
    if (mode !== 'new') return;
    AsyncStorage.getItem(DRAFT_KEY).then((raw) => {
      if (raw && !dirty.current) {
        setForm({ ...initial, ...(JSON.parse(raw) as ContractFormState) });
        setRestored(true);
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (mode !== 'new' || !dirty.current) return;
    const timer = setTimeout(() => AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(form)).catch(() => {}), 400);
    return () => clearTimeout(timer);
  }, [form]);
  const clearDraft = () => {
    dirty.current = false;
    if (mode === 'new') AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
  };

  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [step]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1) setStep(step - 1);
      else setCancelling(true);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const errors = { ...stepErrors(form, 1), ...stepErrors(form, 2) };
  const errorText = (key: FieldKey) => {
    const e = errors[key];
    if (!tried || !e) return undefined;
    return e === 'taxId' ? F.taxIdError : e === 'email' ? F.emailError : e === 'dates' ? F.datesBad : F.required;
  };
  const stepProblems = (n: 1 | 2) => Object.keys(stepErrors(form, n)).length;
  const next = () => {
    if (step < 3 && stepProblems(step as 1 | 2)) {
      setTried(true);
      return;
    }
    setTried(false);
    setStep(step + 1);
  };

  const sum = totals(form);
  const money = (n: number) => formatMoney(n, form.currency, lang, t.dashboard.currency);
  const months = form.endDate ? durationMonths(form.startDate, form.endDate) : null;
  const followUps = action === 'activate' && initial.status !== 'active' ? followUpTasks(form, today, { first: F.followFirst, payment: F.followPayment, renewal: F.followRenewal }) : [];
  const gaps = openTerms(form);

  const save = async (chosen: Action) => {
    for (const n of [1, 2] as const) {
      if (stepProblems(n)) {
        setTried(true);
        setStep(n);
        return;
      }
    }
    if (chosen === 'activate' && !confirmed) return;
    const existing = form.id ? records.contracts.find((c) => c.id === form.id) : undefined;
    const saved = saveContract({
      ...contractFromForm(form, STATUS[chosen], F.scheduleSummary),
      id: form.id,
      attachments: existing?.attachments ?? [],
      relatedInvoiceIds: existing?.relatedInvoiceIds ?? [],
      ...(existing?.notes ? { notes: existing.notes } : {}),
    });
    clearDraft();
    if (chosen === 'activate' && follow && followUps.length) {
      addTasks(followUps.map((task) => ({ ...task, link: { type: 'contract', id: saved.id, label: saved.title.slice(0, 120) } })));
    }
    toast(F.saved[chosen]);
    onSaved(saved.id);
    if (chosen === 'approval' && saved.secondParty.email) {
      const M = t.contractsUi.sign;
      const body = M.body(saved.secondParty.name, saved.title, plainMoneyText(money(saved.financialTerms.totalValue)), formatFullDate(saved.startDate, lang), saved.firstParty.name);
      await Linking.openURL(`mailto:${encodeURIComponent(saved.secondParty.email)}?subject=${encodeURIComponent(M.subject(saved.title))}&body=${encodeURIComponent(body)}`).catch(() => {});
    }
  };

  const partyFields = (key: 'first' | 'second') => {
    const party = form[key];
    const set = (patch: Partial<PartyForm>) => update({ [key]: { ...party, ...patch } });
    return (
      <>
        <TextField label={F.name} value={party.name} onChangeText={(name) => set({ name })} error={errorText(`${key}Name` as FieldKey)} />
        <TextField label={F.taxId} value={party.taxId} onChangeText={(v) => set({ taxId: v.replace(/\D/g, '').slice(0, 15) })} keyboardType="number-pad" ltr error={errorText(`${key}TaxId` as FieldKey)} />
        <TextField label={F.email} value={party.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" ltr error={errorText(`${key}Email` as FieldKey)} />
        <TextField label={F.phone} value={party.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" ltr />
        <TextField label={F.address} value={party.address} onChangeText={(address) => set({ address })} />
      </>
    );
  };

  const obligationList = (key: 'firstObligations' | 'secondObligations', label: string) => {
    const rows = form[key];
    const set = (nextRows: ObligationRow[]) => update({ [key]: nextRows });
    return (
      <View style={{ gap: 8 }}>
        <Txt size={14} weight="medium">{label}</Txt>
        {rows.map((row, i) => (
          <View key={row.id} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
            <View style={{ flex: 1 }}>
              <TextField label={`${i + 1}`} placeholder={F.obligationPlaceholder} value={row.description} onChangeText={(description) => set(rows.map((r) => (r.id === row.id ? { ...r, description } : r)))} />
            </View>
            <IconAction label={F.remove(row.description || String(i + 1))} onPress={() => set(rows.filter((r) => r.id !== row.id))}>
              <Trash2 size={18} color={colors['ink-muted']} />
            </IconAction>
          </View>
        ))}
        <LinkButton label={`+ ${F.addObligation}`} onPress={() => set([...rows, { id: `ob_${Date.now()}`, description: '' }])} />
      </View>
    );
  };

  const move = (i: number, by: number) => {
    const clauses = [...form.clauses];
    const [item] = clauses.splice(i, 1);
    clauses.splice(i + by, 0, item);
    update({ clauses });
  };
  const addTemplate = (key: (typeof CLAUSE_TEMPLATE_KEYS)[number]) =>
    update({ clauses: [...form.clauses, { id: `cl_${Date.now()}`, ...F.clauseTemplates[key], clauseType: key === 'termination' ? 'termination' : key === 'confidentiality' ? 'confidentiality' : 'general' }] });
  const covered = coveredTemplates(form.clauses);
  const clients = [...new Map(records.contracts.map((c) => [c.secondParty.name, c.secondParty])).values()];

  const title = mode === 'new' ? F.titleNew : mode === 'renew' ? F.titleRenew : F.titleEdit;
  const problems = step < 3 && tried ? stepProblems(step as 1 | 2) : 0;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={F.cancel} onPress={() => setCancelling(true)} style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors['surface-raised'], alignItems: 'center', justifyContent: 'center' }}>
          <X size={18} color={colors.ink} />
        </Pressable>
        <Txt display weight="semibold" size={17}>{title}</Txt>
        <LinkButton label={F.saveDraft} onPress={() => save('draft')} />
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 8 }}>
          <Txt size={13} color="ink-muted">{F.stepOf(step)}</Txt>
          <Txt accessibilityRole="header" display weight="bold" size={24}>{F.steps[step - 1].title}</Txt>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3].map((i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: radius.pill, backgroundColor: i <= step ? colors.brand : colors.line }} />)}
          </View>
        </View>
        {restored && (
          <View style={{ backgroundColor: colors.tint, borderRadius: 14, padding: 12, gap: 4 }}>
            <Txt size={13} color="on-tint">{F.restored}</Txt>
            <LinkButton label={F.startOver} onPress={() => { clearDraft(); setForm(initial); setRestored(false); }} />
          </View>
        )}

        {step === 1 && (
          <>
            <Card title={F.typeTitle}>
              <Chips>
                {TYPES.map((type) => <Chip key={type} label={contractTypeLabel(type, isAr)} selected={form.contractType === type} onPress={() => update({ contractType: type })} />)}
              </Chips>
              <Txt size={12} color="ink-muted">{F.typeHints[form.contractType]}</Txt>
            </Card>
            <Card title={F.titleSection}>
              <TextField label={F.titleLabel} placeholder={F.titlePlaceholder} value={form.title} maxLength={TITLE_MAX} onChangeText={(v) => update({ title: v })} error={errorText('title' as FieldKey)} />
              <Area label={F.descriptionLabel} value={form.description} max={DESCRIPTION_MAX} onChange={(description) => update({ description })} />
            </Card>
            <Card title={`${F.firstParty} · ${F.youBadge}`}>{partyFields('first')}</Card>
            <Card title={F.secondParty}>
              {clients.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Txt size={14} weight="medium">{F.existingClient}</Txt>
                  <Chips>
                    {clients.map((client) => (
                      <Chip key={client.name} label={client.name} selected={form.second.name === client.name} onPress={() => update({ second: { name: client.name, taxId: client.taxId ?? '', email: client.email ?? '', phone: client.phone ?? '', address: client.address ?? '' } })} />
                    ))}
                  </Chips>
                </View>
              )}
              {partyFields('second')}
            </Card>
          </>
        )}

        {step === 2 && (
          <>
            <Card title={F.scopeTitle}>
              <Area label={F.scopeLabel} value={form.scope} onChange={(v) => update({ scope: v })} />
              {obligationList('firstObligations', F.firstObligations)}
              {obligationList('secondObligations', F.secondObligations)}
            </Card>
            <Card title={F.financeTitle}>
              <TextField label={F.valueLabel} value={form.value ? String(form.value) : ''} placeholder="0" keyboardType="decimal-pad" ltr onChangeText={(v) => update({ value: Number(digits(v)) || 0 })} />
              <Txt size={14} weight="medium">{F.currencyLabel}</Txt>
              <Chips>{CURRENCIES.map((code) => <Chip key={code} label={F.currencies[code]} selected={form.currency === code} onPress={() => update({ currency: code })} />)}</Chips>
              <Txt size={14} weight="medium">{F.vatLabel}</Txt>
              <Chips>{[0, 5, 15].map((rate) => <Chip key={rate} label={`⁦${rate}%⁩`} selected={form.vatRate === rate} onPress={() => update({ vatRate: rate })} />)}</Chips>
              <View style={{ backgroundColor: colors.tint, borderRadius: 14, padding: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt size={13} weight="medium" color="on-tint">{F.totalWithTax}</Txt>
                <Txt display weight="bold" size={18} color="on-tint">{money(sum.total)}</Txt>
              </View>
              <Txt size={14} weight="medium">{`${F.scheduleTitle} · ${F.scheduleTotal(paymentsPercent(form))}`}</Txt>
              {form.payments.length === 0 && <Txt size={12} color="ink-muted">{F.noPayments}</Txt>}
              {form.payments.map((p) => {
                const set = (patch: Partial<typeof p>) => update({ payments: form.payments.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) });
                return (
                  <View key={p.id} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 10 }}>
                    <TextField label={F.scheduleCols.name} value={p.name} onChangeText={(name) => set({ name })} />
                    <TextField label={F.scheduleCols.percent} value={String(p.percent)} keyboardType="decimal-pad" ltr onChangeText={(v) => set({ percent: Math.min(100, Number(digits(v)) || 0) })} />
                    <DateField label={F.scheduleCols.due} value={p.dueDate} empty={t.composer.noDate} onChange={(dueDate) => set({ dueDate })} />
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Txt display weight="semibold" size={14}>{money((sum.total * p.percent) / 100)}</Txt>
                      <IconAction label={F.remove(p.name)} onPress={() => update({ payments: form.payments.filter((x) => x.id !== p.id) })}>
                        <Trash2 size={18} color={colors['ink-muted']} />
                      </IconAction>
                    </View>
                  </View>
                );
              })}
              <LinkButton
                label={`+ ${F.addPayment}`}
                onPress={() => update({ payments: [...form.payments, { id: `pm_${Date.now()}`, name: F.paymentName(form.payments.length + 1), percent: Math.max(0, 100 - paymentsPercent(form)), dueDate: form.endDate || form.startDate }] })}
              />
            </Card>
            <Card title={F.datesTitle}>
              <DateField label={F.startDate} value={form.startDate} empty={t.composer.noDate} onChange={(startDate) => update({ startDate })} />
              <DateField label={F.endDate} value={form.endDate} empty={t.composer.noDate} onChange={(endDate) => update({ endDate })} />
              {form.endDate !== '' && (
                <>
                  <LinkButton label={t.composer.noDate} onPress={() => update({ endDate: '', noticeDays: 0 })} />
                  <TextField label={F.noticeDays} value={form.noticeDays ? String(form.noticeDays) : ''} placeholder="0" keyboardType="number-pad" ltr onChangeText={(v) => update({ noticeDays: Math.min(365, Number(v.replace(/\D/g, '')) || 0) })} />
                </>
              )}
              {form.endDate !== '' && (
                <Txt size={12} weight="medium" color={form.endDate > form.startDate ? 'success' : 'danger'}>
                  {form.endDate > form.startDate ? `${F.datesOk}${months !== null ? ` · ${F.durationAuto(String(months))}` : ''}` : F.datesBad}
                </Txt>
              )}
            </Card>
            <Card title={F.clausesTitle}>
              <Txt size={12} color="ink-muted">{F.clausesHint}</Txt>
              {form.clauses.map((clause, i) => {
                const set = (patch: Partial<typeof clause>) => update({ clauses: form.clauses.map((x) => (x.id === clause.id ? { ...x, ...patch } : x)) });
                return (
                  <View key={clause.id} style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 8 }}>
                    <TextField label={F.clauseTitleLabel} value={clause.title} onChangeText={(v) => set({ title: v })} />
                    <Area label={F.clauseContentLabel} value={clause.content} onChange={(content) => set({ content })} />
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                      {i > 0 && <IconAction label={F.moveUp} onPress={() => move(i, -1)}><ArrowUp size={18} color={colors.ink} /></IconAction>}
                      {i < form.clauses.length - 1 && <IconAction label={F.moveDown} onPress={() => move(i, 1)}><ArrowDown size={18} color={colors.ink} /></IconAction>}
                      <IconAction label={F.delete} onPress={() => update({ clauses: form.clauses.filter((x) => x.id !== clause.id) })}><Trash2 size={18} color={colors['ink-muted']} /></IconAction>
                    </View>
                  </View>
                );
              })}
              <Txt size={13} color="ink-muted">{F.suggestions}</Txt>
              <Chips>
                {CLAUSE_TEMPLATE_KEYS.filter((key) => !covered.has(key)).map((key) => <Chip key={key} label={`+ ${F.clauseTemplates[key].title}`} selected={false} onPress={() => addTemplate(key)} />)}
              </Chips>
              <LinkButton label={`+ ${F.addEmptyClause}`} onPress={() => update({ clauses: [...form.clauses, { id: `cl_${Date.now()}`, title: '', content: '', clauseType: 'general' }] })} />
              {!hasTermination(form) && (
                <View style={{ backgroundColor: colors.sidebar, borderRadius: 14, padding: 14, gap: 4 }}>
                  <Txt size={13} weight="medium" color="on-dark">{F.checkTermination}</Txt>
                  <Txt size={12} color="on-dark-muted">{F.checkTerminationHint}</Txt>
                  <Pressable accessibilityRole="button" onPress={() => addTemplate('termination')} style={{ minHeight: 36, justifyContent: 'center' }}>
                    <Txt size={13} weight="semibold" color="brand">{F.addTermination}</Txt>
                  </Pressable>
                </View>
              )}
            </Card>
          </>
        )}

        {step === 3 && (
          <>
            <Card>
              <Txt size={12} weight="medium" color="brand-text">{F.contractTypeBadge(contractTypeLabel(form.contractType, isAr))}</Txt>
              <Txt display weight="bold" size={20}>{form.title}</Txt>
              <Txt size={13} color="ink-muted">{`${F.you} ⇄ ${form.second.name}`}</Txt>
              <View style={{ paddingTop: 4 }}>
                <InfoRow label={F.summaryTotal} value={money(sum.total)} />
                <InfoRow label={F.summaryDuration} value={months !== null ? t.contractsUi.months(months) : t.contractsUi.noEnd} />
                <InfoRow label={F.summaryFromTo} value={`${formatDayMonth(form.startDate, lang)} – ${form.endDate ? formatDayMonth(form.endDate, lang) : t.contractsUi.noEnd}`} last />
              </View>
            </Card>
            <Card style={{ paddingVertical: 4, gap: 0 }}>
              {[
                { name: F.sectionBasics, sub: `${contractTypeLabel(form.contractType, isAr)} · ${form.title}`, step: 1 },
                { name: F.sectionParties, sub: `${form.first.name} ⇄ ${form.second.name}`, step: 1 },
                { name: F.sectionScope, sub: F.obligationsCount(form.firstObligations.length + form.secondObligations.length), step: 2 },
                { name: F.sectionFinance, sub: `${money(Number(form.value) || 0)} · ${form.vatRate}%`, step: 2 },
                { name: F.sectionDates, sub: `${formatFullDate(form.startDate, lang)}${form.endDate ? ` – ${formatFullDate(form.endDate, lang)}` : ''}`, step: 2 },
                { name: F.sectionClauses, sub: F.clausesCount(form.clauses.length), step: 2 },
              ].map((row, i) => (
                <View key={row.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                  <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: colors['success-bg'], alignItems: 'center', justifyContent: 'center' }}>
                    <Check size={12} color={colors.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt size={14} weight="medium">{row.name}</Txt>
                    <Txt size={12} color="ink-muted" numberOfLines={1}>{row.sub}</Txt>
                  </View>
                  <LinkButton label={F.edit} onPress={() => setStep(row.step)} />
                </View>
              ))}
            </Card>
            {gaps > 0 && <Txt size={13} color="danger">{F.openTerms(gaps)}</Txt>}
            <Txt display weight="semibold" size={16}>{F.whatNext}</Txt>
            {(['activate', 'approval', 'draft'] as Action[]).map((key) => {
              const disabled = key === 'approval' && !form.second.email.trim();
              const on = action === key;
              return (
                <Pressable key={key} accessibilityRole="radio" aria-checked={on} aria-disabled={disabled} disabled={disabled} onPress={() => setAction(key)} style={{ borderRadius: 16, padding: 14, borderWidth: on ? 2 : 1, borderColor: on ? colors.brand : colors.line, backgroundColor: on ? colors.tint : colors['surface-raised'], opacity: disabled ? 0.5 : 1 }}>
                  <Txt display weight="semibold" size={14} color={on ? 'on-tint' : 'ink'}>{F.actions[key].title}</Txt>
                  <Txt size={12} color={on ? 'on-tint' : 'ink-muted'}>{disabled ? F.needEmail : F.actions[key].body}</Txt>
                </Pressable>
              );
            })}
            {action === 'activate' && <Checkbox label={F.confirmCheck} checked={confirmed} onChange={setConfirmed} />}
            {followUps.length > 0 && (
              <Card>
                <Checkbox label={F.followAdd} checked={follow} onChange={setFollow} />
                {followUps.map((task) => <Txt key={task.title} size={12} color="ink-muted">{`• ${task.title}`}</Txt>)}
              </Card>
            )}
          </>
        )}
      </ScrollView>

      <View style={{ backgroundColor: colors['surface-raised'], borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 20, gap: 8 }}>
        {problems > 0 && <Txt size={12} weight="medium" color="danger" center>{F.footerFix(problems)}</Txt>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {step > 1 && <Button variant="ghost" label={F.back} onPress={() => setStep(step - 1)} />}
          {step < 3 ? (
            <Button label={F.next(F.steps[step].title)} onPress={next} style={{ flex: 1 }} />
          ) : (
            <Button label={F.primary[action]} onPress={() => save(action)} style={{ flex: 1, opacity: action === 'activate' && !confirmed ? 0.5 : 1 }} />
          )}
        </View>
      </View>

      <Confirm
        open={cancelling}
        title={F.cancelConfirmTitle}
        body={F.cancelConfirmBody}
        confirmLabel={F.cancelConfirmAction}
        cancelLabel={F.keepEditing}
        onClose={() => setCancelling(false)}
        onConfirm={() => {
          setCancelling(false);
          clearDraft();
          onCancel();
        }}
      />
    </View>
  );
}
