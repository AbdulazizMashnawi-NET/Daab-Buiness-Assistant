// Figma «09 — الرئيسية (جوال)» / «09b»; figures and copy follow the web HomeScreen (buildHomeModel).
// Like the web phone layout, «يحتاج انتباهك» and the paid card come after the chart.
import * as Clipboard from 'expo-clipboard';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View, type ViewStyle } from 'react-native';
import { buildHomeModel, periodOfDay, type AttentionItem, type HomeModel } from '../../../web/src/screens/home/homeModel';
import { formatCompact, formatDayMonth, formatMoney, formatMonth, formatNumber, plainMoneyText } from '../../../web/src/utils/format';
import type { Records } from '../data';
import { useLanguage } from '../i18n';
import { fontFamily, radius, useColors, type Colors } from '../theme';
import { TextLink, Txt } from '../ui';
import { IconBell, IconDauob, IconSearch } from '../ui/icons';
import { Plus } from 'lucide-react-native';

function Card({ children, style, background = 'surface-raised' }: { children: ReactNode; style?: ViewStyle; background?: keyof Colors }) {
  const colors = useColors();
  return <View style={[{ backgroundColor: colors[background], borderRadius: radius.card, padding: 20, gap: 12 }, style]}>{children}</View>;
}

function RoundButton({ label, onPress, size = 40, background, children }: { label: string; onPress: () => void; size?: number; background: string; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={{ width: size, height: size, borderRadius: radius.pill, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
}

function Header({ initial, onAdd, onNotifications, onAccount }: { initial: string; onAdd: () => void; onNotifications: () => void; onAccount: () => void }) {
  const colors = useColors();
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Txt accessibilityRole="header" display weight="bold" size={24} style={{ flexShrink: 1 }}>{t.dashboard.greeting(periodOfDay(new Date()))}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <RoundButton label={t.business.quickAdd} onPress={onAdd} size={44} background={colors.brand}>
          <Plus size={22} color={colors['on-brand']} />
        </RoundButton>
        <RoundButton label={t.ui.topBar.notifications} onPress={onNotifications} background={colors['surface-raised']}>
          <IconBell size={20} color={colors.ink} />
        </RoundButton>
        <RoundButton label={t.ui.nav.settings} onPress={onAccount} background={colors.brand}>
          <Txt display weight="bold" size={16} color="on-brand">{initial}</Txt>
        </RoundButton>
      </View>
    </View>
  );
}

function Metric({ label, value, note, highlight }: { label: string; value: string; note: string; highlight: boolean }) {
  return (
    <Card style={{ flex: 1, minHeight: 160, padding: 18, gap: 8 }}>
      <Txt size={14} color="ink-muted">{label}</Txt>
      <Txt display weight="bold" size={28} numberOfLines={1} adjustsFontSizeToFit>{value}</Txt>
      <Txt size={13} color={highlight ? 'brand-text' : 'ink-muted'}>{note}</Txt>
    </Card>
  );
}

function Pill({ label, onPress, kind, grow }: { label: string; onPress: () => void; kind: 'solid' | 'outline' | 'plain'; grow?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        minHeight: 44, flexGrow: grow ? 1 : 0, borderRadius: radius.pill, paddingHorizontal: kind === 'plain' ? 12 : 20, alignItems: 'center', justifyContent: 'center',
        backgroundColor: kind === 'solid' ? colors.sidebar : 'transparent', borderWidth: kind === 'outline' ? 1 : 0, borderColor: colors['on-brand'],
      }}
    >
      <Txt weight="medium" color={kind === 'solid' ? 'on-dark' : 'on-brand'}>{label}</Txt>
    </Pressable>
  );
}

type Approve = (invoice: Records['invoices'][number], mail: { subject: string; body: string }) => Promise<boolean>;

function Suggestion({ model, invoices, onEdit, onApprove }: { model: HomeModel; invoices: Records['invoices']; onEdit: (id: string) => void; onApprove: Approve }) {
  const colors = useColors();
  const { t, lang } = useLanguage();
  const S = t.dashboard.suggestions;
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const visible = model.suggestions.filter((s) => !dismissed.includes(s.invoiceId));
  const current = visible[0];
  const draft = current ? S.draft(current.invoiceNumber, formatMoney(current.amount, model.currency, lang, t.dashboard.currency), formatDayMonth(current.dueDate, lang)) : '';

  // As on the web: the reminder opens in the user's own mail app (or is copied); Daab sends nothing.
  const approve = async () => {
    if (!current) return;
    const invoice = invoices.find((i) => i.id === current.invoiceId);
    if (current.clientEmail && invoice) {
      // Leave the card up if no mail app opens; otherwise drop it so it is not sent twice.
      if (await onApprove(invoice, { subject: S.emailSubject(current.invoiceNumber), body: draft })) setDismissed((prev) => [...prev, invoice.id]);
      return;
    }
    await Clipboard.setStringAsync(plainMoneyText(draft));
    setCopied(current.invoiceId);
  };

  return (
    <Card background="brand">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconDauob size={20} color={colors['on-brand']} />
        <Txt display weight="semibold" size={17} color="on-brand" style={{ flex: 1 }}>{S.title}</Txt>
        {visible.length > 0 && <Txt size={12} weight="medium" color="on-brand">{S.counter(1, visible.length)}</Txt>}
      </View>
      {current ? (
        <>
          <Txt size={14} weight="medium" color="on-brand" line={1.65}>{S.reminder(current.invoiceNumber, current.client, current.daysOverdue)}</Txt>
          <View style={{ backgroundColor: 'rgba(17,17,17,0.08)', borderRadius: 16, padding: 14, gap: 6 }}>
            <Txt size={12} weight="medium" color="on-brand">{S.draftLabel}</Txt>
            <Txt size={13} color="on-brand" line={1.7}>{draft}</Txt>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pill grow kind="solid" label={current.clientEmail ? S.approveSend : copied === current.invoiceId ? S.copied : S.copy} onPress={approve} />
            <Pill kind="outline" label={S.edit} onPress={() => onEdit(current.invoiceId)} />
            <Pill kind="plain" label={S.dismiss} onPress={() => setDismissed([...dismissed, current.invoiceId])} />
          </View>
        </>
      ) : (
        <Txt color="on-brand" line={1.65}>{S.empty}</Txt>
      )}
    </Card>
  );
}

function Chart({ model }: { model: HomeModel }) {
  const colors = useColors();
  const { t, lang } = useLanguage();
  const C = t.dashboard.chart;
  const max = Math.max(...model.income.map((m) => m.amount), 1);
  const hasData = model.income.some((m) => m.amount > 0);
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt display weight="semibold" size={16}>{C.title}</Txt>
        <Txt size={12} color="ink-muted">{C.period}</Txt>
      </View>
      {hasData ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          {model.income.map((m, i) => {
            const current = i === model.income.length - 1;
            return (
              <View key={m.key} accessibilityLabel={`${formatMonth(m.date, lang)}: ${formatNumber(m.amount)}`} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <Txt display weight="medium" size={11} color={current ? 'ink' : 'ink-muted'}>{formatCompact(m.amount)}</Txt>
                <View style={{ width: 28, height: Math.max(8, Math.round((m.amount / max) * 90)), borderRadius: 14, backgroundColor: current ? colors.brand : colors.tint }} />
                <Txt size={11} color={current ? 'ink' : 'ink-muted'} numberOfLines={1}>{formatMonth(m.date, lang, 'short')}</Txt>
              </View>
            );
          })}
        </View>
      ) : (
        <Txt size={14} color="ink-muted">{C.empty}</Txt>
      )}
    </Card>
  );
}

function Attention({ model, onViewAll, onOpenContract, onOpenInvoice }: { model: HomeModel; onViewAll: () => void; onOpenContract: (id: string) => void; onOpenInvoice: (id: string) => void }) {
  const colors = useColors();
  const { t, lang } = useLanguage();
  const A = t.dashboard.attention;
  const detail = ({ detail: d }: AttentionItem) => {
    switch (d.kind) {
      case 'overdueBy':
        return A.overdueBy(d.days);
      case 'dueToday':
        return A.dueToday;
      case 'dueIn':
        return A.dueIn(d.days);
      case 'endsOn':
        return A.endsOn(formatDayMonth(d.date, lang));
      case 'paidAgo':
        return A.paidAgo(d.days);
    }
  };
  const badge = { overdue: ['danger-bg', 'danger'], due: ['tint', 'on-tint'], paid: ['success-bg', 'success'] } as const;
  return (
    <Card style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt display weight="semibold" size={16}>{A.title}</Txt>
        <TextLink size={13} color="brand-text" label={A.viewAll} onPress={onViewAll} />
      </View>
      {model.attention.length === 0 && <Txt size={14} color="ink-muted">{A.empty}</Txt>}
      {model.attention.slice(0, 4).map((item, i) => (
        <Pressable key={`${item.type}-${item.id}`} accessibilityRole="button" onPress={() => (item.type === 'contract' ? onOpenContract(item.id) : onOpenInvoice(item.id))} style={{ paddingVertical: 12, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
          <View>
            <Txt size={14} weight="medium">{`${item.type === 'invoice' ? `${t.dashboard.search.invoice} ${item.title}` : item.title} · ${item.party}`}</Txt>
            <Txt size={12} color="ink-muted">{detail(item)}</Txt>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt display weight="semibold">{formatMoney(item.amount, item.currency, lang, t.dashboard.currency)}</Txt>
            <View style={{ backgroundColor: colors[badge[item.status][0]], borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 }}>
              <Txt size={12} weight="medium" color={badge[item.status][1]}>{t.ui.status[item.status]}</Txt>
            </View>
          </View>
        </Pressable>
      ))}
    </Card>
  );
}

function Paid({ model, onViewAll }: { model: HomeModel; onViewAll: () => void }) {
  const colors = useColors();
  const { t, lang } = useLanguage();
  const P = t.dashboard.paid;
  const { paid, total, remainingCount, remainingAmount } = model.monthInvoices;
  const shown = Math.min(total, 40);
  const paidShown = total ? Math.round((paid / total) * shown) : 0;
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt display weight="semibold" size={16}>{P.title}</Txt>
        {total > 0 && <Txt display weight="bold" size={20}>{`⁦${paid} / ${total}⁩`}</Txt>}
      </View>
      {total > 0 ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {Array.from({ length: shown }, (_, i) => (
              <View key={i} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i < paidShown ? colors.brand : colors.line }} />
            ))}
          </View>
          <Txt size={13} color="ink-muted">{`${P.paidLegend(paid)} · ${P.remainingLegend(total - paid)}`}</Txt>
          <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View style={{ flexShrink: 1 }}>
              <Txt size={14} weight="medium">{P.remaining(remainingCount)}</Txt>
              <Txt size={12} color="ink-muted">{P.worth(formatMoney(remainingAmount, model.currency, lang, t.dashboard.currency))}</Txt>
            </View>
            <TextLink size={13} color="brand-text" label={P.viewInvoices} onPress={onViewAll} />
          </View>
        </>
      ) : (
        <Txt size={14} color="ink-muted">{P.empty}</Txt>
      )}
    </Card>
  );
}

function SearchResults({ query, records, onSoon }: { query: string; records: Records; onSoon: () => void }) {
  const colors = useColors();
  const { t } = useLanguage();
  const S = t.dashboard.search;
  const q = query.toLowerCase();
  const results = [
    ...records.invoices
      .filter((i) => `${i.invoiceNumber} ${i.client.name}`.toLowerCase().includes(q))
      .map((i) => ({ key: `i-${i.id}`, kind: S.invoice, label: `${i.invoiceNumber} · ${i.client.name}` })),
    ...records.contracts
      .filter((c) => `${c.title} ${c.firstParty.name} ${c.secondParty.name}`.toLowerCase().includes(q))
      .map((c) => ({ key: `c-${c.id}`, kind: S.contract, label: `${c.title} · ${c.secondParty.name}` })),
    ...records.tasks.filter((task) => task.title.toLowerCase().includes(q)).map((task) => ({ key: `t-${task.id}`, kind: S.task, label: task.title })),
  ].slice(0, 12);
  return (
    <Card style={{ gap: 4 }}>
      <Txt display weight="semibold" size={16}>{S.title(query)}</Txt>
      {results.length === 0 && <Txt size={14} color="ink-muted">{S.empty}</Txt>}
      {results.map((r, i) => (
        <Pressable key={r.key} accessibilityRole="button" onPress={onSoon} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
          <Txt size={14} weight="medium" numberOfLines={1} style={{ flex: 1 }}>{r.label}</Txt>
          <Txt size={12} color="ink-muted">{r.kind}</Txt>
        </Pressable>
      ))}
    </Card>
  );
}

export function Home({ records, initial, onAdd, onNotifications, onAccount, onSoon, onOpenContract, onOpenInvoice, onOpenInvoices, onApproveReminder }: {
  records: Records;
  initial: string;
  onAdd: () => void;
  onNotifications: () => void;
  onAccount: () => void;
  onSoon: () => void;
  onOpenContract: (id: string) => void;
  onOpenInvoice: (id: string) => void;
  onOpenInvoices: () => void;
  onApproveReminder: Approve;
}) {
  const colors = useColors();
  const { t, lang } = useLanguage();
  const D = t.dashboard;
  const [query, setQuery] = useState('');
  const model = useMemo(() => buildHomeModel(records.tasks, records.contracts, records.invoices, new Date()), [records]);
  const money = (n: number) => formatMoney(n, model.currency, lang, D.currency);

  return (
    <View style={{ gap: 16 }}>
      <Header initial={initial} onAdd={onAdd} onNotifications={onNotifications} onAccount={onAccount} />
      <View style={{ height: 44, borderRadius: radius.pill, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconSearch size={20} color={colors['ink-muted']} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={t.ui.topBar.searchPlaceholder}
          placeholder={t.ui.topBar.searchPlaceholder}
          placeholderTextColor={colors['ink-muted']}
          style={{ flex: 1, minWidth: 0, height: '100%', fontSize: 14, color: colors.ink, fontFamily: fontFamily(lang, 'body'), textAlign: lang === 'ar' ? 'right' : 'left', outlineWidth: 0 }}
        />
      </View>
      {query.trim() !== '' && <SearchResults query={query.trim()} records={records} onSoon={onSoon} />}

      <Card background="sidebar" style={{ gap: 6, borderWidth: 1, borderColor: colors.line }}>
        <Txt size={14} color="on-dark-muted">{D.unpaid.label}</Txt>
        <Txt display weight="bold" size={36} color="brand">{money(model.unpaidTotal)}</Txt>
        <Txt size={13} color="on-dark">{model.unpaidCount ? D.unpaid.note(model.unpaidCount, model.overdueCount) : D.unpaid.none}</Txt>
      </Card>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Metric label={D.tasks.label} value={formatNumber(model.tasksToday)} note={model.urgentToday ? D.tasks.urgent(model.urgentToday) : D.tasks.noneUrgent} highlight={model.urgentToday > 0} />
        <Metric label={D.income.label} value={money(model.monthIncome)} note={model.incomeChangePct === null ? D.income.noComparison : D.income.vsLastMonth(model.incomeChangePct)} highlight={model.incomeChangePct !== null} />
      </View>
      <Suggestion model={model} invoices={records.invoices} onEdit={onOpenInvoice} onApprove={onApproveReminder} />
      <Chart model={model} />
      <Attention model={model} onViewAll={onOpenInvoices} onOpenContract={onOpenContract} onOpenInvoice={onOpenInvoice} />
      <Paid model={model} onViewAll={onOpenInvoices} />
    </View>
  );
}
