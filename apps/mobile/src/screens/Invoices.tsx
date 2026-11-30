// Invoices: list (Figma M09 / M09b), then page and form. Behaviour follows the web InvoicesView.
// PDF, printing and attachments come later.
import { Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { invoiceRemaining } from '../../../web/src/screens/home/homeModel';
import { emptyInvoiceForm, invoiceFormFromInvoice, nextInvoiceNumber, type InvoiceFormState } from '../../../web/src/screens/invoices/invoiceFormModel';
import { daysOverdue, filterInvoices, invoiceBucket, paidOn, reminderQueue, summarizeInvoices } from '../../../web/src/screens/invoices/invoicesModel';
import type { Invoice } from '../../../web/src/types/business';
import { getTodayIsoDate, type TaskInput } from '../../../web/src/types/task';
import { formatDayMonth, formatMoney, formatMonth } from '../../../web/src/utils/format';
import type { InvoiceData, Records } from '../data';
import { useLanguage } from '../i18n';
import { fontFamily, radius, useColors } from '../theme';
import { Button, Chip, Txt } from '../ui';
import { IconSearch } from '../ui/icons';
import { Badge, Card, LinkButton } from '../ui/kit';
import { InvoiceDetail } from './InvoiceDetail';
import { InvoiceForm } from './InvoiceForm';

export interface InvoicesProps {
  records: Records;
  saveInvoice: (data: InvoiceData) => Invoice;
  deleteInvoice: (id: string) => void;
  addTasks: (inputs: TaskInput[]) => () => void;
  toast: (message: string) => void;
  offerUndo: (message: string, run: () => void) => void;
  openId?: string | null;
  createRequest?: boolean;
  onRequestHandled: () => void;
  onOpenContract: (id: string) => void;
  onFullscreen: (full: boolean) => void;
  tabBarSpace: number;
}

type View_ = { name: 'list' } | { name: 'detail'; id: string } | { name: 'form'; initial: InvoiceFormState; originalId?: string };
type Filter = 'all' | 'overdue' | 'due' | 'paid';

export function InvoiceBadge({ inv }: { inv: Invoice }) {
  const { t } = useLanguage();
  const I = t.invoicesUi;
  if (inv.status === 'draft') return <Badge label={I.draft} bg="line" color="ink" />;
  if (inv.status === 'cancelled') return <Badge label={I.cancelled} bg="line" color="ink" />;
  const bucket = invoiceBucket(inv, getTodayIsoDate());
  if (bucket === 'paid') return <Badge label={t.ui.status.paid} bg="success-bg" color="success" />;
  if (bucket === 'overdue') return <Badge label={I.overdueBadge(Math.max(1, daysOverdue(inv, getTodayIsoDate())))} bg="danger-bg" color="danger" />;
  return <Badge label={inv.status === 'partially_paid' ? I.partial : t.ui.status.due} bg="tint" color="on-tint" />;
}

export function Invoices(props: InvoicesProps) {
  const { records, openId, createRequest, onRequestHandled, onFullscreen } = props;
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const I = t.invoicesUi;
  const today = getTodayIsoDate();
  const [view, setView] = useState<View_>({ name: 'list' });
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(10);

  const openNew = () => {
    // The vendor is taken from the most recently updated invoice, else from a contract's first party.
    const latest = [...records.invoices].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const owner = records.contracts[0]?.firstParty;
    const vendor = latest?.vendor ?? { ...(owner ?? { name: '' }), role: 'vendor' as const };
    setView({ name: 'form', initial: emptyInvoiceForm(today, vendor, nextInvoiceNumber(records.invoices)) });
  };

  useEffect(() => {
    if (openId) setView({ name: 'detail', id: openId });
    else if (createRequest) openNew();
    else return;
    onRequestHandled();
  }, [openId, createRequest]);

  useEffect(() => {
    onFullscreen(view.name !== 'list');
    return () => onFullscreen(false);
  }, [view.name]);

  useEffect(() => {
    if (Platform.OS !== 'android' || view.name !== 'detail') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setView({ name: 'list' });
      return true;
    });
    return () => sub.remove();
  }, [view.name]);

  if (view.name === 'form') {
    const original = records.invoices.find((i) => i.id === view.originalId);
    return (
      <InvoiceForm
        {...props}
        initial={view.initial}
        original={original}
        onCancel={() => setView(original ? { name: 'detail', id: original.id } : { name: 'list' })}
        onSaved={(id) => setView({ name: 'detail', id })}
      />
    );
  }
  if (view.name === 'detail') {
    const invoice = records.invoices.find((i) => i.id === view.id);
    if (invoice) {
      return (
        <InvoiceDetail
          {...props}
          invoice={invoice}
          onBack={() => setView({ name: 'list' })}
          onEdit={() => setView({ name: 'form', initial: invoiceFormFromInvoice(invoice), originalId: invoice.id })}
          onOpen={(id) => setView({ name: 'detail', id })}
        />
      );
    }
  }

  const summary = summarizeInvoices(records.invoices, today);
  const money = (n: number, currency = summary.currency) => formatMoney(n, currency, lang, t.dashboard.currency);
  const list = filterInvoices(records.invoices, filter, today, query);
  const queue = reminderQueue(records.invoices, today);

  const stat = (label: string, value: string, sub: string) => (
    <Card style={{ flex: 1, minHeight: 120, gap: 4 }}>
      <Txt size={13} color="ink-muted">{label}</Txt>
      <Txt display weight="bold" size={20} numberOfLines={1} adjustsFontSizeToFit>{value}</Txt>
      <Txt size={12} color="ink-muted">{sub}</Txt>
    </Card>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: props.tabBarSpace, gap: 16 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt accessibilityRole="header" display weight="bold" size={28}>{t.ui.nav.invoices}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={I.newInvoice} onPress={openNew} style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Plus size={22} color={colors['on-brand']} />
        </Pressable>
      </View>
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
      <Txt size={14} color="ink-muted">{I.summary(`${formatMonth(new Date(), lang)} ${new Date().getFullYear()}`, summary.count)}</Txt>

      <View style={{ backgroundColor: colors.sidebar, borderWidth: 1, borderColor: colors.line, borderRadius: 22, padding: 20, gap: 6 }}>
        <Txt size={14} color="on-dark-muted">{I.filters.overdue}</Txt>
        <Txt display weight="bold" size={34} color="brand">{money(summary.overdue.amount)}</Txt>
        <Txt size={13} color="on-dark">{summary.overdue.count ? I.overdueHint(summary.overdue.count, summary.overdue.oldestDays) : I.noneOverdue}</Txt>
        {queue.length > 0 && <Button label={I.remindAll(queue.length)} onPress={() => setView({ name: 'detail', id: queue[0].id })} style={{ alignSelf: 'flex-start' }} />}
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {stat(I.filters.paid, money(summary.paid.amount), I.invoicesCount(summary.paid.count))}
        {stat(I.filters.due, money(summary.due.amount), summary.due.nextDue ? I.dueHintShort(formatDayMonth(summary.due.nextDue, lang)) : I.noneDue)}
      </View>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt size={13} color="ink-muted">{I.collectionRate}</Txt>
          <Txt display weight="semibold">{summary.collectionRate === null ? I.collectionNone : `⁦${summary.collectionRate}%⁩`}</Txt>
        </View>
        {summary.collectionRate !== null && (
          <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: colors.tint, flexDirection: 'row' }}>
            <View style={{ width: `${summary.collectionRate}%`, borderRadius: radius.pill, backgroundColor: colors.brand }} />
          </View>
        )}
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {(['all', 'overdue', 'due', 'paid'] as Filter[]).map((f) => (
          <Chip key={f} label={I.filters[f]} selected={filter === f} onPress={() => { setFilter(f); setShown(10); }} />
        ))}
      </ScrollView>

      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {list.length === 0 && (
          <View style={{ paddingVertical: 14 }}>
            <Txt color="ink-muted">{filter !== 'all' || query ? I.emptyFiltered : I.empty}</Txt>
          </View>
        )}
        {list.slice(0, shown).map((inv, i) => {
          const bucket = invoiceBucket(inv, today);
          const meta = bucket === 'paid' ? I.paidOn(formatDayMonth(paidOn(inv), lang)) : bucket === 'overdue' ? I.dueWas(formatDayMonth(inv.dueDate, lang)) : I.dueOn(formatDayMonth(inv.dueDate, lang));
          return (
            <Pressable
              key={inv.id}
              accessibilityRole="button"
              accessibilityLabel={I.openInvoice(inv.invoiceNumber, inv.client.name)}
              onPress={() => setView({ name: 'detail', id: inv.id })}
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}
            >
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="medium" numberOfLines={1}>{inv.client.name}</Txt>
                <Txt size={12} color="ink-muted">{`${inv.invoiceNumber} · ${meta}`}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Txt display weight="semibold" size={14}>{money(bucket === 'overdue' || bucket === 'due' ? invoiceRemaining(inv) : inv.total, inv.currency)}</Txt>
                <InvoiceBadge inv={inv} />
              </View>
            </Pressable>
          );
        })}
      </Card>
      {list.length > shown && <LinkButton label={I.showMore(list.length - shown)} onPress={() => setShown(shown + 10)} />}
    </ScrollView>
  );
}
