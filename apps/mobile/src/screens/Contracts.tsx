// Contracts: list (Figma M08 / M08b), then detail and form. Behaviour follows the web ContractsView.
// Printing, attachments, document import and Dauob drafting come later.
import { Plus, Upload } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { emptyForm, formFromContract, renewalForm, type ContractFormState } from '../../../web/src/screens/contracts/contractFormModel';
import { daysToEnd, filterCounts, initialOf, isEndingSoon, matchesFilter, sortContracts, type ContractFilter } from '../../../web/src/screens/contracts/contractsModel';
import type { Contract } from '../../../web/src/types/business';
import { getTodayIsoDate, type TaskInput } from '../../../web/src/types/task';
import { contractStatusLabel } from '../../../web/src/utils/businessLabels';
import { formatFullDate, formatMoney } from '../../../web/src/utils/format';
import type { ContractData, Records } from '../data';
import { useLanguage } from '../i18n';
import { fontFamily, radius, useColors } from '../theme';
import { Button, Chip, Txt } from '../ui';
import { IconDauob, IconSearch } from '../ui/icons';
import { Badge, Card } from '../ui/kit';
import { ContractDetail } from './ContractDetail';
import { ContractForm, type FormMode } from './ContractForm';

export interface ContractsProps {
  records: Records;
  saveContract: (data: ContractData) => Contract;
  deleteContract: (id: string) => void;
  /** Adds tasks and returns a function that removes them again. */
  addTasks: (inputs: TaskInput[]) => () => void;
  toast: (message: string) => void;
  offerUndo: (message: string, run: () => void) => void;
  onSoon: () => void;
  onOpenInvoice: (id: string) => void;
  /** Open this contract straight away (from Home). */
  openId?: string | null;
  /** Start a new contract straight away (from the add sheet). */
  createRequest?: boolean;
  onRequestHandled: () => void;
  /** Detail and form use the whole screen: the tab bar is hidden. */
  onFullscreen: (full: boolean) => void;
  tabBarSpace: number;
}

type View_ = { name: 'list' } | { name: 'detail'; id: string } | { name: 'form'; mode: FormMode; initial: ContractFormState; from?: string };

const FILTERS: ContractFilter[] = ['all', 'active', 'expiring', 'draft', 'under_review', 'completed', 'terminated'];

export function statusBadge(c: Contract, todayIso: string, expiring: string, isAr: boolean) {
  if (isEndingSoon(c, todayIso)) return <Badge label={expiring} bg="tint" color="on-tint" />;
  const [bg, color] =
    c.status === 'active' ? (['success-bg', 'success'] as const) : c.status === 'terminated' ? (['danger-bg', 'danger'] as const) : (['line', 'ink'] as const);
  return <Badge label={contractStatusLabel(c.status, isAr)} bg={bg} color={color} />;
}

export function Contracts(props: ContractsProps) {
  const { records, openId, createRequest, onRequestHandled, onFullscreen } = props;
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const U = t.contractsUi;
  const today = getTodayIsoDate();
  const [view, setView] = useState<View_>({ name: 'list' });
  const [filter, setFilter] = useState<ContractFilter>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(8);

  const openNew = () => {
    // The owner party comes from the most recent contract, else it is left for the user.
    const owner = records.contracts[0]?.firstParty;
    const party = { name: owner?.name ?? '', taxId: owner?.taxId ?? '', email: owner?.email ?? '', phone: owner?.phone ?? '', address: owner?.address ?? '' };
    setView({ name: 'form', mode: 'new', initial: emptyForm(party, today) });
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

  // Back leaves the detail page; the form handles its own back (it confirms first).
  useEffect(() => {
    if (Platform.OS !== 'android' || view.name !== 'detail') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setView({ name: 'list' });
      return true;
    });
    return () => sub.remove();
  }, [view.name]);

  if (view.name === 'form') {
    return (
      <ContractForm
        {...props}
        mode={view.mode}
        initial={view.initial}
        onCancel={() => setView(view.from ? { name: 'detail', id: view.from } : { name: 'list' })}
        onSaved={(id) => setView({ name: 'detail', id })}
      />
    );
  }

  if (view.name === 'detail') {
    const contract = records.contracts.find((c) => c.id === view.id);
    if (contract) {
      const edit = () => setView({ name: 'form', mode: 'edit', initial: formFromContract(contract), from: contract.id });
      return (
        <ContractDetail
          {...props}
          contract={contract}
          onBack={() => setView({ name: 'list' })}
          onEdit={edit}
          onRenew={() => setView({ name: 'form', mode: 'renew', initial: renewalForm(formFromContract(contract), today, Date.now().toString(36)), from: contract.id })}
        />
      );
    }
  }

  const counts = filterCounts(records.contracts, today);
  const q = query.trim().toLowerCase();
  const list = sortContracts(records.contracts, today).filter(
    (c) => matchesFilter(c, filter, today) && (!q || `${c.title} ${c.firstParty.name} ${c.secondParty.name}`.toLowerCase().includes(q)),
  );

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: props.tabBarSpace, gap: 16 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt accessibilityRole="header" display weight="bold" size={28}>{t.ui.nav.contracts}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={U.newContract} onPress={openNew} style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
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
      <Txt size={14} color="ink-muted">{U.summary(counts.all, counts.expiring)}</Txt>
      <Pressable accessibilityRole="button" onPress={props.onSoon} style={{ alignSelf: 'flex-start', minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors['surface-raised'], paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconDauob size={18} color={colors.ink} />
        <Txt weight="medium">{U.createWithDauob}</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={props.onSoon} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors['ink-muted'], borderRadius: 20, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, paddingVertical: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' }}>
          <Upload size={22} strokeWidth={1.6} color={colors['on-tint']} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt display weight="semibold">{U.dropTitlePhone}</Txt>
          <Txt size={12} color="ink-muted">{U.dropHintPhone}</Txt>
        </View>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {FILTERS.filter((f) => counts[f] > 0 || ['all', 'active', 'expiring', 'draft'].includes(f)).map((f) => (
          <Chip key={f} label={`${U.filters[f]} · ${counts[f]}`} selected={filter === f} onPress={() => { setFilter(f); setShown(8); }} />
        ))}
      </ScrollView>

      {list.length === 0 && (
        <Card>
          <Txt color="ink-muted">{records.contracts.length ? U.emptyFiltered : U.empty}</Txt>
          <Button label={U.newContract} onPress={openNew} />
        </Card>
      )}
      {list.slice(0, shown).map((c) => {
        const days = daysToEnd(c, today);
        const ending = isEndingSoon(c, today);
        return (
          <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={U.openContract(c.title)} onPress={() => setView({ name: 'detail', id: c.id })}>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt display weight="semibold" color="on-tint">{initialOf(c.secondParty.name)}</Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt display weight="semibold" numberOfLines={1}>{c.secondParty.name}</Txt>
                  <Txt size={12} color="ink-muted" numberOfLines={1}>{c.title}</Txt>
                </View>
                {statusBadge(c, today, U.statusExpiring, lang === 'ar')}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
                <Txt size={13} color={ending ? 'brand-text' : 'ink-muted'}>
                  {ending && days !== null ? U.endsIn(days) : c.endDate ? formatFullDate(c.endDate, lang) : U.noEnd}
                </Txt>
                <Txt display weight="semibold" size={14}>{formatMoney(c.financialTerms.totalValue, c.financialTerms.currency, lang, t.dashboard.currency)}</Txt>
              </View>
            </Card>
          </Pressable>
        );
      })}
      {list.length > shown && (
        <View style={{ gap: 8, alignItems: 'center' }}>
          <Txt size={13} color="ink-muted">{U.showing(shown, list.length)}</Txt>
          <Button variant="ghost" label={U.showMore} onPress={() => setShown(shown + 8)} />
        </View>
      )}
    </ScrollView>
  );
}
