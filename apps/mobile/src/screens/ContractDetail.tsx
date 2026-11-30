// Contract page (Figma M10); same sections and actions as the web ContractDetail, minus print,
// PDF and attachments. Signature requests open the user's own mail app; Daab sends nothing.
import { ArrowLeft, ArrowRight, Check } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isPlaceholderParty } from '../../../web/src/services/dauobDraftShape';
import { buildTimeline, daysToEnd, durationMonths, flaggedClauseIds, isEndingSoon, shortTermDays } from '../../../web/src/screens/contracts/contractsModel';
import type { Contract, ContractStatus } from '../../../web/src/types/business';
import { getTodayIsoDate } from '../../../web/src/types/task';
import { contractStatusLabel, invoiceStatusLabel } from '../../../web/src/utils/businessLabels';
import { formatDayMonth, formatFullDate, formatMoney, plainMoneyText } from '../../../web/src/utils/format';
import { useLanguage } from '../i18n';
import { radius, useColors } from '../theme';
import { Button, TextField, Txt } from '../ui';
import { IconDauob } from '../ui/icons';
import { Card, Confirm, InfoRow, LinkButton } from '../ui/kit';
import { statusBadge, type ContractsProps } from './Contracts';

const addDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function ContractDetail({ contract, records, saveContract, deleteContract, addTasks, toast, offerUndo, onOpenInvoice, onBack, onEdit, onRenew }: ContractsProps & {
  contract: Contract;
  onBack: () => void;
  onEdit: () => void;
  onRenew: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const U = t.contractsUi;
  const isAr = lang === 'ar';
  const today = getTodayIsoDate();
  const c = contract;
  const money = formatMoney(c.financialTerms.totalValue, c.financialTerms.currency, lang, t.dashboard.currency);
  const days = daysToEnd(c, today);
  const ending = isEndingSoon(c, today);
  const flagged = flaggedClauseIds(c.clauses);
  const months = durationMonths(c);
  const short = shortTermDays(c.startDate, c.endDate);
  const timeline = buildTimeline(c, today, { start: U.contractStart, end: U.contractEnd });
  const invoices = records.invoices.filter((i) => i.relatedContractId === c.id || c.relatedInvoiceIds.includes(i.id));
  const [obligation, setObligation] = useState('');
  const [clauseTitle, setClauseTitle] = useState('');
  const [clauseContent, setClauseContent] = useState('');
  const [pending, setPending] = useState<ContractStatus | 'delete' | null>(null);

  const changeStatus = (status: ContractStatus) => {
    if ((status === 'active' || status === 'under_review') && isPlaceholderParty(c.secondParty.name)) {
      onEdit();
      toast(U.sign.needName);
      return;
    }
    saveContract({ ...c, status });
    toast(isAr ? `تم تحديث حالة العقد إلى «${contractStatusLabel(status, true)}»` : `Contract status updated to ${contractStatusLabel(status, false)}.`);
  };

  const sendForSignature = async () => {
    if (!c.secondParty.email) {
      onEdit();
      toast(U.sign.needEmail);
      return;
    }
    const M = U.sign;
    const body = M.body(c.secondParty.name, c.title, plainMoneyText(money), formatFullDate(c.startDate, lang), c.firstParty.name);
    const opened = await Linking.openURL(`mailto:${encodeURIComponent(c.secondParty.email)}?subject=${encodeURIComponent(M.subject(c.title))}&body=${encodeURIComponent(body)}`).then(() => true, () => false);
    if (!opened) return;
    const saved = saveContract({ ...c, status: 'under_review' });
    const remove = addTasks([
      { title: M.followUp(c.secondParty.name), priority: 'medium', category: 'work', dueDate: addDays(3), dueTime: null, link: { type: 'contract', id: c.id, label: c.title.slice(0, 120) } },
    ]);
    offerUndo(M.opened, () => {
      remove();
      saveContract({ ...saved, status: c.status });
    });
  };

  const addObligation = () => {
    const description = obligation.trim();
    if (!description) return;
    saveContract({ ...c, obligations: [...c.obligations, { id: `ob_${Date.now()}`, description, responsibleParty: c.secondParty.name, completed: false }] });
    setObligation('');
  };
  const addClause = () => {
    if (!clauseTitle.trim() || !clauseContent.trim()) return;
    saveContract({ ...c, clauses: [...c.clauses, { id: `cl_${Date.now()}`, title: clauseTitle.trim(), content: clauseContent.trim(), clauseType: 'general' }] });
    setClauseTitle('');
    setClauseContent('');
  };

  const Back = isAr ? ArrowRight : ArrowLeft;
  const canSign = c.status === 'draft' || c.status === 'under_review';

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" accessibilityLabel={U.back} onPress={onBack} style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors['surface-raised'], alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Back size={22} strokeWidth={1.6} color={colors.ink} />
        </Pressable>
        {ending && days !== null ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.tint, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Txt size={13} weight="medium" color="on-tint">{days === 0 ? U.endsToday : U.endsIn(days)}</Txt>
          </View>
        ) : (
          statusBadge(c, today, U.statusExpiring, isAr)
        )}
        <Txt accessibilityRole="header" display weight="bold" size={24}>{c.title}</Txt>
        <Txt size={14} color="ink-muted">{U.valueLine(c.secondParty.name, money)}</Txt>

        {c.endDate && (ending || flagged.size > 0) ? (
          <View style={{ backgroundColor: colors.tint, borderRadius: 18, padding: 16, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconDauob size={18} color={colors['on-tint']} />
              <Txt display weight="semibold" size={14} color="on-tint" style={{ flex: 1 }}>{flagged.size ? U.alertAutoRenew : U.alertEnding(days ?? 0)}</Txt>
            </View>
            <Txt size={13} color="on-tint" line={1.65}>{U.alertBody(formatDayMonth(c.endDate, lang))}</Txt>
          </View>
        ) : null}

        <Card style={{ paddingVertical: 4, gap: 0 }}>
          <InfoRow label={U.secondParty} value={c.secondParty.name} />
          <InfoRow label={U.value} value={c.financialTerms.paymentSchedule ? U.valueWithSchedule(money, c.financialTerms.paymentSchedule) : money} />
          <InfoRow label={U.duration} value={short !== null ? U.days(short) : months !== null ? U.months(months) : U.noEnd} />
          <InfoRow label={U.fromTo} value={`${formatFullDate(c.startDate, lang)} – ${c.endDate ? formatFullDate(c.endDate, lang) : U.noEnd}`} last />
        </Card>

        {timeline.length > 0 && (
          <Card title={U.datesTitle}>
            {timeline.map((item) => (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: item.state === 'next' ? colors.brand : item.state === 'done' ? colors['ink-muted'] : colors.line }} />
                <Txt size={14} weight="medium" color={item.state === 'done' ? 'ink-muted' : 'ink'} style={{ flex: 1 }}>{item.label}</Txt>
                <Txt size={12} color={item.state === 'next' ? 'brand-text' : 'ink-muted'}>{formatDayMonth(item.date, lang)}</Txt>
              </View>
            ))}
          </Card>
        )}

        <Card title={U.textTitle}>
          {c.scopeOfWork ? (
            <View style={{ gap: 4 }}>
              <Txt size={13} color="ink-muted">{U.scope}</Txt>
              <Txt size={13} line={1.8}>{c.scopeOfWork}</Txt>
            </View>
          ) : null}
          {c.clauses.length === 0 && <Txt size={13} color="ink-muted">{U.noClauses}</Txt>}
          {c.clauses.map((clause) => (
            <View key={clause.id} style={{ gap: 4, borderRadius: 14, padding: 12, backgroundColor: colors.surface, borderWidth: flagged.has(clause.id) ? 1 : 0, borderColor: colors.brand }}>
              <Txt display weight="semibold" size={14}>{clause.title}</Txt>
              {flagged.has(clause.id) && <Txt size={12} weight="medium" color="brand-text">{U.flagged}</Txt>}
              <Txt size={13} line={1.8}>{clause.content}</Txt>
            </View>
          ))}
          <TextField label={U.addClauseTitle} value={clauseTitle} onChangeText={setClauseTitle} />
          <TextField label={U.addClauseContent} value={clauseContent} onChangeText={setClauseContent} />
          <LinkButton label={U.addClause} onPress={addClause} />
        </Card>

        <Card title={U.obligationsTitle}>
          {c.obligations.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="checkbox"
              aria-checked={Boolean(o.completed)}
              onPress={() => saveContract({ ...c, obligations: c.obligations.map((x) => (x.id === o.id ? { ...x, completed: !x.completed } : x)) })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
            >
              <View style={{ width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: o.completed ? 0 : 1.5, borderColor: colors['ink-muted'], backgroundColor: o.completed ? colors.brand : 'transparent' }}>
                {o.completed && <Check size={14} color={colors['on-brand']} />}
              </View>
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="medium">{o.description}</Txt>
                <Txt size={12} color="ink-muted">{[o.responsibleParty, o.dueDate ? formatDayMonth(o.dueDate, lang) : ''].filter(Boolean).join(' · ')}</Txt>
              </View>
            </Pressable>
          ))}
          <TextField label={U.addObligation} placeholder={U.addObligationPlaceholder} value={obligation} onChangeText={setObligation} onSubmitEditing={addObligation} />
          <LinkButton label={U.add} onPress={addObligation} />
        </Card>

        <Card title={U.invoicesTitle(invoices.length)}>
          {invoices.length === 0 && <Txt size={13} color="ink-muted">{U.noInvoices}</Txt>}
          {invoices.map((i) => (
            <Pressable key={i.id} accessibilityRole="button" onPress={() => onOpenInvoice(i.id)} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 44, alignItems: 'center' }}>
              <View>
                <Txt size={14} weight="medium">{i.invoiceNumber}</Txt>
                <Txt size={12} color="ink-muted">{`${formatDayMonth(i.dueDate, lang)} · ${invoiceStatusLabel(i.status, isAr)}`}</Txt>
              </View>
              <Txt display weight="semibold" size={14}>{formatMoney(i.total, i.currency, lang, t.dashboard.currency)}</Txt>
            </Pressable>
          ))}
        </Card>

        <Card title={U.manageTitle}>
          <Button variant="ghost" label={U.edit} onPress={onEdit} />
          {canSign && <Button variant="ghost" label={U.approve} onPress={() => setPending('active')} />}
          {c.status === 'active' && <Button variant="ghost" label={U.complete} onPress={() => setPending('completed')} />}
          {c.status !== 'terminated' && <Button variant="ghost" label={U.terminate} onPress={() => setPending('terminated')} />}
          <Pressable accessibilityRole="button" onPress={() => setPending('delete')} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Txt weight="medium" color="danger">{U.delete}</Txt>
          </Pressable>
        </Card>

        {c.activityHistory?.length ? (
          <Card title={U.activityTitle}>
            {c.activityHistory.map((a) => (
              <View key={a.id}>
                <Txt size={13}>{a.action}</Txt>
                <Txt size={12} color="ink-muted">{`${a.actor} · ${formatDayMonth(a.timestamp, lang)}`}</Txt>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {(canSign || c.status === 'active' || c.status === 'completed') && (
        <View style={{ backgroundColor: colors['surface-raised'], borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 20, flexDirection: 'row', gap: 10 }}>
          {canSign && <Button label={U.sign.send} onPress={sendForSignature} style={{ flex: 1 }} />}
          {(c.status === 'active' || c.status === 'completed') && <Button label={U.renew} onPress={onRenew} style={{ flex: 1 }} />}
        </View>
      )}

      <Confirm
        open={pending !== null}
        title={pending === 'delete' ? (isAr ? 'تأكيد حذف العقد' : 'Confirm Contract Deletion') : isAr ? 'تأكيد تغيير حالة العقد' : 'Confirm Status Change'}
        body={
          pending === 'delete'
            ? isAr ? 'هل أنت متأكد من حذف هذا العقد نهائياً؟ لا يمكن التراجع عن هذا الإجراء.' : 'Are you sure you want to permanently delete this contract? This cannot be undone.'
            : pending
              ? isAr ? `هل تريد تغيير حالة العقد "${c.title}" إلى «${contractStatusLabel(pending, true)}»؟` : `Change status of "${c.title}" to "${contractStatusLabel(pending, false)}"?`
              : ''
        }
        confirmLabel={pending === 'delete' ? (isAr ? 'حذف' : 'Delete') : isAr ? 'تأكيد' : 'Confirm'}
        cancelLabel={t.header.cancel}
        onClose={() => setPending(null)}
        onConfirm={() => {
          const action = pending;
          setPending(null);
          if (action === 'delete') {
            deleteContract(c.id);
            onBack();
            toast(isAr ? 'تم حذف العقد' : 'Contract deleted.');
          } else if (action) changeStatus(action);
        }}
      />
    </View>
  );
}
