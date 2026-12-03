// New / edit invoice (Figma M15a / M15b). Fields, totals, checks and the saved record come from the
// web's invoiceFormModel. Issuing opens the message in the user's own mail app.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ACTIVITY, PAYMENT_TERMS, VAT_RATE, addDays, amendmentDiff, applyContractSuggestion, contractSuggestion, formErrors, formTotals, invoiceFromForm,
  knownClients, lineTotal, newRowId, termOf, wasSent, type InvoiceFormState, type ItemRow,
} from '../../../web/src/screens/invoices/invoiceFormModel';
import type { ActivityHistoryItem, Invoice, InvoiceStatus } from '../../../web/src/types/business';
import { getTodayIsoDate } from '../../../web/src/types/task';
import { formatDecimal, formatFullDate, formatMoneyExact } from '../../../web/src/utils/format';
import { useLanguage } from '../i18n';
import { loadProfile, saveProfile } from '../profile';
import { openMail } from '../reminder';
import { radius, useColors } from '../theme';
import { Button, Checkbox, Chip, TextField, Txt } from '../ui';
import { Calendar } from '../ui/Calendar';
import { IconDauob } from '../ui/icons';
import { Card, Confirm, InfoRow, LinkButton } from '../ui/kit';
import type { InvoicesProps } from './Invoices';

const DRAFT_KEY = 'daab-invoice-form:guest';
const digits = (v: string) => v.replace(/[^\d.]/g, '');

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const colors = useColors();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight="medium">{label}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} aria-expanded={open} onPress={() => setOpen(!open)} style={{ height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, justifyContent: 'center' }}>
        <Txt>{formatFullDate(value, lang)}</Txt>
      </Pressable>
      {open && <Calendar value={value} onPick={(v) => { onChange(v); setOpen(false); }} />}
    </View>
  );
}

export function InvoiceForm({ records, saveInvoice, toast, offerUndo, initial, original, onCancel, onSaved }: InvoicesProps & {
  initial: InvoiceFormState;
  original?: Invoice;
  onCancel: () => void;
  onSaved: (id: string) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const F = t.invoiceForm;
  const today = getTodayIsoDate();
  const isNew = !original;
  const [form, setForm] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [restored, setRestored] = useState(false);
  const [remind, setRemind] = useState(true);
  const dirty = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const update = (patch: Partial<InvoiceFormState>) => {
    dirty.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };
  const setClient = (patch: Partial<InvoiceFormState['client']>) => update({ client: { ...form.client, ...patch } });
  const setItem = (id: string, patch: Partial<ItemRow>) => update({ items: form.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

  useEffect(() => {
    loadProfile().then((p) => p && setRemind(p.rules?.remindInvoices ?? true));
    if (!isNew) return;
    AsyncStorage.getItem(DRAFT_KEY).then((raw) => {
      if (raw && !dirty.current) {
        setForm({ ...(JSON.parse(raw) as { form: InvoiceFormState }).form, invoiceNumber: initial.invoiceNumber });
        setRestored(true);
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!isNew || !dirty.current) return;
    const timer = setTimeout(() => AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ form })).catch(() => {}), 400);
    return () => clearTimeout(timer);
  }, [form]);
  const clearDraft = () => {
    dirty.current = false;
    if (isNew) AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
  };

  const leave = () => (dirty.current ? setLeaving(true) : onCancel());
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
  });

  const errors = formErrors(form);
  const has = (key: keyof typeof errors) => showErrors && errors[key];
  const totals = formTotals(form);
  const money = (n: number) => formatMoneyExact(n, form.currency, lang, t.dashboard.currency);
  const sent = original ? wasSent(original) : false;
  const diff = original && sent ? amendmentDiff(original, form) : null;
  const clients = knownClients(records.invoices, records.contracts);
  const suggestion = isNew ? contractSuggestion(records.contracts, records.invoices, today, form.client.name) : null;
  const term = termOf(form.issueDate, form.dueDate);

  const fail = () => {
    setShowErrors(true);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const finish = async (status: InvoiceStatus, message: string, mail?: { subject: string; body: string }, extra: ActivityHistoryItem[] = []) => {
    clearDraft();
    const saved = saveInvoice(invoiceFromForm(form, status, original, extra));
    toast(message);
    onSaved(saved.id);
    if (mail && form.client.email.trim() && (await openMail(form.client.email.trim(), mail.subject, mail.body))) {
      offerUndo(isNew || !sent ? t.workspace.issueOpened : t.workspace.amendOpened, () => {
        saveInvoice(original ? { ...original } : { ...saved, status: 'draft' });
      });
    }
  };
  const saveDraft = () => (form.client.name.trim() ? void finish('draft', F.draftSaved) : fail());
  const lines = () => form.items.filter((i) => i.description.trim()).map((i) => `• ${i.description} — ${money(lineTotal(form, i))}`).join('\n');
  const issue = () => (Object.keys(errors).length ? fail() : setIssuing(true));
  const confirmIssue = () => {
    setIssuing(false);
    void finish('pending', F.issued, { subject: F.issueSubject(form.invoiceNumber), body: F.issueBody(form.invoiceNumber, money(totals.total), formatFullDate(form.dueDate, lang), lines()) });
  };
  const saveAmended = () => {
    if (!original) return;
    if (Object.keys(errors).length) return fail();
    if (!diff?.any) return onCancel();
    // An overdue invoice given a later due date is due again.
    const status: InvoiceStatus = original.status === 'overdue' && form.dueDate >= today ? 'pending' : original.status;
    const note: ActivityHistoryItem = { id: `iact_amend_${Date.now()}`, action: ACTIVITY.amended, actor: 'user', timestamp: new Date().toISOString(), note: String(original.total) };
    const changes = diff.changes.map((c) => F.change(c.description, c.field, String(c.from), String(c.to))).join('\n');
    void finish(status, F.amended, { subject: F.amendSubject(form.invoiceNumber), body: F.amendBody(form.invoiceNumber, money(original.total), money(totals.total), changes) }, [note]);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={F.close} onPress={leave} style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors['surface-raised'], alignItems: 'center', justifyContent: 'center' }}>
          <X size={18} color={colors.ink} />
        </Pressable>
        <Txt display weight="semibold" size={17}>{isNew ? F.titleNew : F.titleEditShort(form.invoiceNumber)}</Txt>
        {sent ? <View style={{ width: 40 }} /> : <LinkButton label={F.draftShort} onPress={saveDraft} />}
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        {showErrors && Object.keys(errors).length > 0 && (
          <View style={{ backgroundColor: colors['danger-bg'], borderRadius: 14, padding: 12 }}>
            <Txt size={13} color="danger">{F.errors.summary}</Txt>
          </View>
        )}
        {restored && (
          <View style={{ backgroundColor: colors.tint, borderRadius: 14, padding: 12, gap: 4 }}>
            <Txt size={13} color="on-tint">{F.restored}</Txt>
            <LinkButton label={F.startOver} onPress={() => { clearDraft(); setForm(initial); setRestored(false); }} />
          </View>
        )}
        {sent && (
          <View style={{ backgroundColor: colors.tint, borderRadius: 20, padding: 16, gap: 4 }}>
            <Txt display weight="semibold" color="on-tint">{F.sentBannerTitle}</Txt>
            <Txt size={13} color="on-tint">{F.sentBannerShort}</Txt>
          </View>
        )}
        {suggestion && form.relatedContractId !== suggestion.contractId && (
          <View style={{ backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconDauob size={18} color={colors.brand} />
              <Txt display weight="semibold" color="on-dark">{F.dauobTitle}</Txt>
            </View>
            <Txt size={13} color="on-dark-muted" line={1.65}>{F.fromContractShort(suggestion.description, suggestion.contractTitle)}</Txt>
            <Button label={F.fillFromContract} onPress={() => { dirty.current = true; setForm((f) => applyContractSuggestion(f, suggestion, today)); }} style={{ alignSelf: 'flex-start' }} />
          </View>
        )}

        <Card title={F.sections.client.title}>
          {clients.length > 0 && (
            <View style={{ gap: 8 }}>
              <Txt size={14} weight="medium">{F.existingClient}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {clients.map((c) => <Chip key={c.name} label={c.name} selected={form.client.name === c.name} onPress={() => update({ client: c })} />)}
              </View>
            </View>
          )}
          <TextField label={F.client} value={form.client.name} onChangeText={(name) => setClient({ name })} error={has('client') ? F.errors.required : undefined} />
          <TextField label={F.taxId} value={form.client.taxId} onChangeText={(v) => setClient({ taxId: v.replace(/\D/g, '').slice(0, 15) })} keyboardType="number-pad" ltr error={has('taxId') ? F.errors.taxId : undefined} />
          <TextField label={F.email} value={form.client.email} onChangeText={(email) => setClient({ email })} keyboardType="email-address" autoCapitalize="none" ltr error={has('email') ? F.errors.email : undefined} />
        </Card>

        <Card title={F.sections.dates.title}>
          <TextField label={F.invoiceNumber} value={form.invoiceNumber} onChangeText={(invoiceNumber) => update({ invoiceNumber })} ltr error={has('number') ? F.errors.required : undefined} />
          <DateField label={F.issueDate} value={form.issueDate} onChange={(issueDate) => update({ issueDate, ...(term !== null ? { dueDate: addDays(issueDate, term) } : {}) })} />
          <Txt size={14} weight="medium">{F.terms}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PAYMENT_TERMS.map((days) => <Chip key={days} label={F.term(days)} selected={term === days} onPress={() => update({ dueDate: addDays(form.issueDate, days) })} />)}
          </View>
          <DateField label={F.dueDate} value={form.dueDate} onChange={(dueDate) => update({ dueDate })} />
          {has('dates') && <Txt size={13} color="danger">{F.errors.dates}</Txt>}
          {records.contracts.length > 0 && (
            <View style={{ gap: 8 }}>
              <Txt size={14} weight="medium">{F.contract}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label={F.noContract} selected={!form.relatedContractId} onPress={() => update({ relatedContractId: '' })} />
                {records.contracts.map((c) => <Chip key={c.id} label={c.title} selected={form.relatedContractId === c.id} onPress={() => update({ relatedContractId: c.id })} />)}
              </View>
            </View>
          )}
        </Card>

        <Card title={F.sections.items.title}>
          {form.items.map((item, i) => {
            const changed = diff?.changes.some((c) => c.id === item.id);
            return (
              <View key={item.id} style={{ backgroundColor: changed ? colors.tint : colors.surface, borderRadius: 14, padding: 12, gap: 8 }}>
                <TextField label={F.cols.description} value={item.description} onChangeText={(description) => setItem(item.id, { description })} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 2 }}>
                    <TextField label={F.cols.price} value={item.unitPrice ? String(item.unitPrice) : ''} placeholder="0" keyboardType="decimal-pad" ltr onChangeText={(v) => setItem(item.id, { unitPrice: Number(digits(v)) || 0 })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField label={F.cols.qty} value={item.quantity ? String(item.quantity) : ''} placeholder="0" keyboardType="decimal-pad" ltr onChangeText={(v) => setItem(item.id, { quantity: Number(digits(v)) || 0 })} />
                  </View>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Txt weight="semibold">{formatDecimal(lineTotal(form, item))}</Txt>
                  {form.items.length > 1 && (
                    <Pressable accessibilityRole="button" accessibilityLabel={F.removeItem(i + 1)} onPress={() => update({ items: form.items.filter((x) => x.id !== item.id) })} hitSlop={8}>
                      <Trash2 size={18} color={colors['ink-muted']} />
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
          {has('items') && <Txt size={13} color="danger">{F.errors.items}</Txt>}
          <LinkButton label={`+ ${F.addItem}`} onPress={() => update({ items: [...form.items, { id: newRowId(), description: '', quantity: 1, unitPrice: 0 }] })} />
        </Card>

        <Card title={F.sections.tax.title}>
          <Checkbox label={F.applyVat} checked={form.vat} onChange={(vat) => update({ vat })} />
          <Txt size={12} color="ink-muted">{F.applyVatHint}</Txt>
          <Checkbox label={F.inclusive} checked={form.pricesIncludeVat} onChange={(pricesIncludeVat) => update({ pricesIncludeVat })} />
          <TextField label={F.notes} placeholder={F.notesPlaceholder} value={form.notes} maxLength={500} onChangeText={(notes) => update({ notes })} />
          <Checkbox
            label={F.reminderTitle}
            checked={remind}
            onChange={(next) => {
              setRemind(next);
              loadProfile().then((p) => p && saveProfile({ ...p, rules: { ...p.rules, remindInvoices: next } }));
            }}
          />
          <Txt size={12} color="ink-muted">{F.reminderHint}</Txt>
        </Card>

        <Card style={{ paddingVertical: 6, gap: 0 }}>
          <InfoRow label={F.subtotal} value={money(totals.subtotal)} />
          <InfoRow label={F.vat(form.vat ? VAT_RATE : 0)} value={money(totals.tax)} />
          <InfoRow label={F.total} value={money(totals.total)} last />
        </Card>
      </ScrollView>

      <View style={{ backgroundColor: colors['surface-raised'], borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 20, gap: 8 }}>
        <Txt size={12} weight="medium" color="ink-muted" center>
          {sent && original ? F.totalWas(money(totals.total), money(original.total)) : F.totalLine(money(totals.total), form.client.email.trim() || null)}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {sent ? (
            <>
              <Button variant="ghost" label={F.discardShort} onPress={leave} />
              <Button label={F.saveAmendedShort} onPress={saveAmended} style={{ flex: 1 }} />
            </>
          ) : (
            <Button label={F.issue} onPress={issue} style={{ flex: 1 }} />
          )}
        </View>
      </View>

      <Confirm
        open={issuing}
        title={F.issueConfirm.title}
        body={F.issueConfirm.body}
        confirmLabel={F.issueConfirm.confirm}
        cancelLabel={F.issueConfirm.cancel}
        onClose={() => setIssuing(false)}
        onConfirm={confirmIssue}
      />

      <Confirm
        open={leaving}
        title={F.leaveTitle}
        body={F.leaveBody}
        confirmLabel={F.leave}
        cancelLabel={F.keepEditing}
        onClose={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          clearDraft();
          onCancel();
        }}
      />
    </View>
  );
}
