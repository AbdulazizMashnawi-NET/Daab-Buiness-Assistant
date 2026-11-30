// Invoice page (Figma M14): reminder, facts, items, e-invoice QR, history, payments and actions.
import { ArrowLeft, ArrowRight, MoreHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { daysBetween, invoiceRemaining } from '../../../web/src/screens/home/homeModel';
import { invoiceTimeline, needsReminder, nextInvoiceNumber, reminderCount } from '../../../web/src/screens/invoices/invoiceFormModel';
import { reminderFor } from '../../../web/src/screens/dauob/dauobModel';
import type { Invoice } from '../../../web/src/types/business';
import { getTodayIsoDate } from '../../../web/src/types/task';
import { formatDayMonth, formatDecimal, formatFullDate, formatMoneyExact } from '../../../web/src/utils/format';
import { round2 } from '../../../web/src/utils/invoiceCalculations';
import { invoiceQrPayload } from '../../../web/src/utils/zatcaQr';
import { useLanguage } from '../i18n';
import { approveReminder } from '../reminder';
import { radius, useColors } from '../theme';
import { Button, Chip, TextField, Txt } from '../ui';
import { IconDauob } from '../ui/icons';
import { Card, Confirm, InfoRow, LinkButton } from '../ui/kit';
import { Qr } from '../ui/Qr';
import { Sheet } from '../ui/Sheet';
import { InvoiceBadge, type InvoicesProps } from './Invoices';

const METHODS = ['bank_transfer', 'cash', 'card', 'other'] as const;

export function InvoiceDetail({ invoice: inv, records, saveInvoice, deleteInvoice, addTasks, toast, offerUndo, onOpenContract, onBack, onEdit, onOpen }: InvoicesProps & {
  invoice: Invoice;
  onBack: () => void;
  onEdit: () => void;
  onOpen: (id: string) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const D = t.invoiceDetail;
  const P = D.payment;
  const today = getTodayIsoDate();
  const money = (n: number) => formatMoneyExact(n, inv.currency, lang, t.dashboard.currency);
  const remaining = invoiceRemaining(inv);
  const open = inv.status === 'pending' || inv.status === 'partially_paid' || inv.status === 'overdue';
  const daysLeft = daysBetween(today, inv.dueDate) ?? 0;
  const reminding = needsReminder(inv, today);
  const [dismissed, setDismissed] = useState(false);
  const [menu, setMenu] = useState(false);
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]>('bank_transfer');
  const qr = invoiceQrPayload(inv);
  const contract = records.contracts.find((c) => c.id === inv.relatedContractId);

  const sent = reminderCount(inv);
  const reminder = reminderFor(inv, today, inv.currency);
  const subject = D.reminderSubject(inv.invoiceNumber, sent + 1);
  const body = D.reminderBody(inv.invoiceNumber, money(remaining), formatDayMonth(inv.dueDate, lang), formatDayMonth(reminder.deadline, lang));

  const status = inv.status === 'paid' ? D.paidTitle : inv.status === 'draft' ? D.draftTitle : inv.status === 'cancelled' ? D.cancelledTitle : daysLeft < 0 ? D.overdueTitle(-daysLeft) : daysLeft === 0 ? D.dueToday : D.dueTitle(daysLeft);
  const lastPayment = inv.paymentHistory.length ? inv.paymentHistory[inv.paymentHistory.length - 1].date : null;
  const statusBody = inv.status === 'paid' ? (lastPayment ? D.paidBody(formatDayMonth(lastPayment, lang)) : '') : inv.status === 'draft' ? D.draftBody : '';

  const startPayment = () => {
    setAmount(String(round2(remaining)));
    setMethod('bank_transfer');
    setPaying(true);
  };
  const value = Number(amount) || 0;
  const tooMuch = value > remaining + 0.005;
  const record = () => {
    if (value <= 0 || tooMuch) return;
    const left = round2(Math.max(0, remaining - value));
    saveInvoice({
      ...inv,
      status: left === 0 ? 'paid' : 'partially_paid',
      amountPaid: round2((inv.amountPaid ?? 0) + value),
      remainingBalance: left,
      paymentHistory: [...inv.paymentHistory, { id: `pay_${Date.now()}`, amount: value, date: today, method }],
    });
    setPaying(false);
    toast(left === 0 ? P.paidInFull : P.done);
  };

  const duplicate = () => {
    const { id, createdAt, updatedAt, ownerId, ...rest } = inv;
    const copy = saveInvoice({ ...rest, invoiceNumber: nextInvoiceNumber(records.invoices), status: 'draft', issueDate: today, amountPaid: 0, remainingBalance: inv.total, paymentHistory: [], activityHistory: [] });
    onOpen(copy.id);
    toast(D.duplicated);
  };

  const timeline = invoiceTimeline(inv, today, reminding && !dismissed);
  const eventLabel = (kind: (typeof timeline)[number]['kind'], paid?: number) => (kind === 'payment' ? D.timeline.payment(money(paid ?? 0)) : D.timeline[kind]);
  const Back = lang === 'ar' ? ArrowRight : ArrowLeft;
  const round = { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors['surface-raised'], alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={D.back} onPress={onBack} style={round}>
            <Back size={22} strokeWidth={1.6} color={colors.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={D.more} onPress={() => setMenu(true)} style={round}>
            <MoreHorizontal size={22} color={colors.ink} />
          </Pressable>
        </View>
        <InvoiceBadge inv={inv} />
        <Txt accessibilityRole="header" display weight="bold" size={24}>{t.invoicesUi.invoiceNo(inv.invoiceNumber)}</Txt>
        <Txt size={14} color="ink-muted">{`${inv.client.name} · ${money(inv.total)}`}</Txt>

        {reminding && !dismissed ? (
          <View style={{ backgroundColor: colors.tint, borderRadius: 20, padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconDauob size={18} color={colors['on-tint']} />
              <Txt display weight="semibold" color="on-tint" style={{ flex: 1 }}>{D.overdueTitleShort(sent > 0)}</Txt>
            </View>
            <Txt size={13} color="on-tint" line={1.65}>{D.overdueBodyShort(Math.max(1, -daysLeft), inv.client.email ?? null)}</Txt>
            <Txt size={13} color="on-tint" line={1.65}>{body}</Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {inv.client.email ? (
                <Button label={t.dauob.card.approve} onPress={() => void approveReminder(inv, { subject, body }, { t, saveInvoice, addTasks, offerUndo })} />
              ) : (
                <Txt size={13} color="on-tint">{t.dauob.card.noEmail}</Txt>
              )}
              <Button variant="ghost" label={t.dauob.card.dismiss} onPress={() => setDismissed(true)} />
            </View>
          </View>
        ) : (
          <Card title={status}>{statusBody ? <Txt size={13} color="ink-muted">{statusBody}</Txt> : null}</Card>
        )}

        <Card style={{ paddingVertical: 4, gap: 0 }}>
          <InfoRow label={D.facts.total} value={money(inv.total)} />
          <InfoRow label={D.facts.paid} value={money(inv.amountPaid ?? 0)} />
          <InfoRow label={D.facts.remaining} value={money(remaining)} />
          <InfoRow label={D.facts.due} value={formatFullDate(inv.dueDate, lang)} last={!contract} />
          {contract && (
            <View style={{ paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <Txt size={13} color="ink-muted">{D.facts.contract}</Txt>
              <LinkButton label={contract.title} onPress={() => onOpenContract(contract.id)} />
            </View>
          )}
        </Card>

        <Card title={D.itemsTitle}>
          {inv.items.map((item) => (
            <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="medium">{item.description}</Txt>
                <Txt size={12} color="ink-muted">{`⁦${item.quantity} × ${formatDecimal(item.unitPrice)}⁩`}</Txt>
              </View>
              <Txt size={14} weight="semibold">{formatDecimal(item.amount)}</Txt>
            </View>
          ))}
          <View>
            <InfoRow label={D.doc.subtotal} value={money(inv.subtotal)} />
            <InfoRow label={D.doc.vat(inv.taxRate)} value={money(inv.taxAmount)} />
            <InfoRow label={D.doc.total} value={money(inv.total)} last />
          </View>
        </Card>

        {qr && (
          <Card title={D.doc.qr} style={{ alignItems: 'center', gap: 10 }}>
            <Qr payload={qr} label={D.doc.qr} />
            <Txt size={13} color="ink-muted" center>{D.doc.qrHint}</Txt>
          </Card>
        )}

        <Card title={D.historyTitle}>
          {timeline.map((event, i) => (
            <View key={`${event.kind}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: event.kind === 'overdue' ? colors.danger : event.kind === 'reminder' || event.kind === 'pending' ? colors.brand : colors['ink-muted'] }} />
              <Txt size={14} style={{ flex: 1 }}>{eventLabel(event.kind, event.amount)}</Txt>
              <Txt size={12} color="ink-muted">{event.date ? formatDayMonth(event.date, lang) : D.timeline.now}</Txt>
            </View>
          ))}
        </Card>
      </ScrollView>

      <View style={{ backgroundColor: colors['surface-raised'], borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 20, flexDirection: 'row', gap: 10 }}>
        <Button variant="ghost" label={D.edit} onPress={onEdit} style={{ flex: 1 }} />
        {open && <Button label={D.recordPayment} onPress={startPayment} style={{ flex: 1 }} />}
      </View>

      <Sheet open={menu} onClose={() => setMenu(false)}>
        <Button variant="ghost" label={D.duplicate} onPress={() => { setMenu(false); duplicate(); }} />
        <Pressable accessibilityRole="button" onPress={() => { setMenu(false); setDeleting(true); }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Txt weight="medium" color="danger">{D.delete}</Txt>
        </Pressable>
      </Sheet>

      <Sheet open={paying} onClose={() => setPaying(false)}>
        <Txt accessibilityRole="header" display weight="bold" size={20}>{P.title}</Txt>
        <Txt size={13} color="ink-muted">{P.remaining(money(remaining))}</Txt>
        <TextField label={P.amount} value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" ltr error={tooMuch ? P.tooMuch : undefined} />
        <Txt size={13}>{P.method}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {METHODS.map((m) => <Chip key={m} label={P.methods[m]} selected={method === m} onPress={() => setMethod(m)} />)}
        </View>
        <InfoRow label={P.date} value={formatFullDate(today, lang)} last />
        <Button tall label={P.confirm} onPress={record} />
        <Button variant="ghost" label={P.cancel} onPress={() => setPaying(false)} />
      </Sheet>

      <Confirm
        open={deleting}
        title={D.deleteTitle}
        body={D.deleteBody(inv.invoiceNumber)}
        confirmLabel={D.deleteConfirm}
        cancelLabel={D.keep}
        onClose={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false);
          deleteInvoice(inv.id);
          onBack();
          toast(D.deleted);
        }}
      />
    </View>
  );
}
