// Figma «M07 / M07b / M07c»; grouping and copy come from the web (tasksModel, TasksScreen).
// Like the web, the week progress and Dauob tip follow the list, and delete / done can be undone.
import { Check, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { applyLinkFilter, buildWeek, busiestDay, groupTasks, linkedPlan, mostLinked, weekBounds, weekProgress, type LinkFilter, type TaskGroup, type TaskRange } from '../../../web/src/screens/tasks/tasksModel';
import { formatDueDateLabel, formatDueTimeLabel, getTodayIsoDate, isOverdue, type CategoryFilter, type Task, type TaskCategory, type TaskLink } from '../../../web/src/types/task';
import { formatDayMonth } from '../../../web/src/utils/format';
import { useLanguage } from '../i18n';
import { fontFamily, radius, useColors } from '../theme';
import { Button, Chip, Txt } from '../ui';
import { IconDauob, IconSearch } from '../ui/icons';
import { Sheet } from '../ui/Sheet';

const CATEGORIES: TaskCategory[] = ['work', 'finance', 'personal', 'health'];

function Card({ children, background }: { children: ReactNode; background?: string }) {
  const colors = useColors();
  return <View style={{ backgroundColor: background ?? colors['surface-raised'], borderRadius: 22, padding: 18, gap: 12 }}>{children}</View>;
}

function Tag({ label, bg, color }: { label: string; bg: 'tint' | 'line' | 'danger-bg'; color: 'on-tint' | 'ink' | 'danger' }) {
  const colors = useColors();
  return (
    <View style={{ backgroundColor: colors[bg], borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Txt size={11} weight="medium" color={color}>{label}</Txt>
    </View>
  );
}

function Row({ task, last, onToggle, onActions, onOpenLink }: { task: Task; last: boolean; onToggle: () => void; onActions: () => void; onOpenLink: () => void }) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const today = getTodayIsoDate();
  const overdue = isOverdue(task.dueDate, task.completed, today);
  const offset = task.dueDate ? Math.round((Date.parse(task.dueDate) - Date.parse(today)) / 86_400_000) : null;
  const time = formatDueTimeLabel(task.dueTime, lang);
  // Same end label as the web row: done / relative overdue / time today / date.
  const end = task.completed
    ? t.tasks.done
    : overdue && offset !== null
      ? offset === -1 ? t.tasks.yesterday : t.tasks.daysAgo(-offset)
      : offset === 0
        ? time || t.tasks.groups.today
        : [formatDueDateLabel(task.dueDate, today, lang), time].filter(Boolean).join(' · ');

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      <Pressable
        accessibilityRole="checkbox"
        aria-checked={task.completed}
        accessibilityLabel={task.completed ? t.taskRow.markActiveAria(task.title) : t.taskRow.markCompletedAria(task.title)}
        onPress={onToggle}
        hitSlop={11}
        style={{ width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: task.completed ? 0 : 1.5, borderColor: colors['ink-muted'], backgroundColor: task.completed ? colors.brand : colors['surface-raised'] }}
      >
        {task.completed && <Check size={14} color={colors['on-brand']} />}
      </Pressable>
      <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
        <Txt size={14} weight="medium" color={task.completed ? 'ink-muted' : 'ink'} style={task.completed ? { textDecorationLine: 'line-through' } : undefined}>{task.title}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {task.link ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t.tasks.openLinkAria(t.tasks.linkChip(task.link.type, task.link.label))} onPress={onOpenLink} hitSlop={8}>
              <Tag bg="tint" color="on-tint" label={t.tasks.linkChip(task.link.type, task.link.label)} />
            </Pressable>
          ) : (
            <Tag bg="line" color="ink" label={t.categories[task.category]} />
          )}
          {task.priority === 'high' && !task.completed && <Tag bg="danger-bg" color="danger" label={t.tasks.urgent} />}
        </View>
      </View>
      {end ? <Txt size={12} weight="medium" color={overdue ? 'danger' : 'ink-muted'}>{end}</Txt> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={t.taskRow.actionsAria(task.title)} onPress={onActions} hitSlop={12}>
        <MoreHorizontal size={18} color={colors['ink-muted']} />
      </Pressable>
    </View>
  );
}

export function Tasks({ tasks, onNew, onEdit, onToggle, onDelete, onSoon }: {
  tasks: Task[];
  onNew: () => void;
  onEdit: (task: Task) => void;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
  onSoon: () => void;
}) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const T = t.tasks;
  const today = getTodayIsoDate();
  const [range, setRange] = useState<TaskRange>('day');
  const [selectedDay, setSelectedDay] = useState(today);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [linkFilter, setLinkFilter] = useState<LinkFilter>('all');
  const [plan, setPlan] = useState<TaskLink | null>(null);
  const [query, setQuery] = useState('');
  const [actions, setActions] = useState<Task | null>(null);

  useEffect(() => setPlan(null), [range, category, linkFilter]);

  const q = query.trim().toLowerCase();
  const filtered = applyLinkFilter(
    tasks.filter((task) => (category === 'all' || task.category === category) && (!q || task.title.toLowerCase().includes(q))),
    linkFilter,
  );
  const groups: TaskGroup[] = plan ? linkedPlan(tasks, plan) : groupTasks(filtered, range, today, selectedDay);

  const { start, end } = weekBounds(today);
  const thisWeek = tasks.filter((task) => task.dueDate !== null && task.dueDate >= start && task.dueDate <= end).length;
  const overdue = tasks.filter((task) => isOverdue(task.dueDate, task.completed, today)).length;
  const week = buildWeek(tasks, today);
  const progress = weekProgress(tasks, today);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const busy = busiestDay(week, today);
  const linked = mostLinked(tasks);
  const weekday = (d: Date) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { weekday: 'long' }).format(d);
  const showDay = (day: string) => {
    setPlan(null);
    setRange('day');
    setSelectedDay(day);
  };
  const tip = linked
    ? { text: T.tipLinked(linked.count, linked.link.type, linked.link.label), action: T.tipShowLinked, run: () => setPlan(linked.link) }
    : overdue > 0
      ? { text: T.tipOverdue(overdue), action: T.tipShowOverdue, run: () => showDay(today) }
      : busy
        ? { text: T.tipBusiest(weekday(busy.date), busy.open), action: T.tipShowDay, run: () => showDay(busy.iso) }
        : null;
  const heading = (group: TaskGroup) =>
    group.id === 'day'
      ? formatDayMonth(group.tasks[0].dueDate ?? selectedDay, lang)
      : group.id === 'linked'
        ? group.tasks[0].link ? T.linkChip(group.tasks[0].link.type, group.tasks[0].link.label) : ''
        : T.groups[group.id];

  const filters = [
    { key: 'all', label: T.filterAll, on: category === 'all' && linkFilter === 'all', pick: () => { setCategory('all'); setLinkFilter('all'); } },
    { key: 'contract', label: T.filterLinkedContracts, on: linkFilter === 'contract', pick: () => { setCategory('all'); setLinkFilter('contract'); } },
    { key: 'invoice', label: T.filterLinkedInvoices, on: linkFilter === 'invoice', pick: () => { setCategory('all'); setLinkFilter('invoice'); } },
    ...CATEGORIES.map((c) => ({ key: c, label: t.categories[c], on: category === c && linkFilter === 'all', pick: () => { setLinkFilter('all'); setCategory(c); } })),
  ];

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Txt accessibilityRole="header" display weight="bold" size={28}>{t.ui.nav.tasks}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={T.newTask} onPress={onNew} style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Plus size={22} color={colors['on-brand']} />
        </Pressable>
      </View>
      <Txt size={14} color="ink-muted">{T.summary(thisWeek, overdue)}</Txt>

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

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {filters.map((f) => <Chip key={f.key} label={f.label} selected={f.on} onPress={f.pick} />)}
      </ScrollView>

      <View accessibilityLabel={T.rangeAria} style={{ flexDirection: 'row', backgroundColor: colors['surface-raised'], borderRadius: radius.pill, padding: 4, gap: 4 }}>
        {(['day', 'week', 'month'] as TaskRange[]).map((r) => (
          <Pressable key={r} accessibilityRole="button" aria-selected={range === r} onPress={() => setRange(r)} style={{ flex: 1, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: range === r ? colors.ink : 'transparent' }}>
            <Txt size={14} weight="medium" color={range === r ? 'surface-raised' : 'ink'}>{T.ranges[r]}</Txt>
          </Pressable>
        ))}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((day, i) => {
            const selected = range === 'day' && day.iso === selectedDay;
            const isToday = day.iso === today;
            const filled = selected || (isToday && range !== 'day');
            const color = filled ? 'on-brand' : 'ink';
            return (
              <Pressable
                key={day.iso}
                accessibilityRole="button"
                aria-selected={selected}
                accessibilityLabel={T.dayAria(`${weekday(day.date)} ${formatDayMonth(day.iso, lang)}`, day.open)}
                onPress={() => showDay(day.iso)}
                style={{ flex: 1, maxWidth: 40, height: 74, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: filled ? colors.brand : 'transparent', borderWidth: isToday && !filled ? 2 : 0, borderColor: colors.brand }}
              >
                <Txt size={11} color={filled ? 'on-brand' : 'ink-muted'}>{T.weekdayLetters[i]}</Txt>
                <Txt display weight="semibold" size={15} color={color}>{String(day.date.getDate())}</Txt>
                <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: day.open ? (filled ? colors['on-brand'] : colors.brand) : day.done ? colors['ink-muted'] : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>
      </Card>

      {groups.length === 0 && (
        <Card>
          <Txt color="ink-muted">{T.empty}</Txt>
          <Button label={T.newTask} onPress={onNew} />
        </Card>
      )}
      {groups.map((group) => {
        const late = group.id === 'overdue';
        return (
          <View key={group.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Txt accessibilityRole="header" display weight="semibold" size={17} color={late ? 'danger' : 'ink'}>{heading(group)}</Txt>
              <View style={{ backgroundColor: late ? colors['danger-bg'] : colors.line, borderRadius: radius.pill, paddingHorizontal: 8 }}>
                <Txt display weight="medium" size={12} color={late ? 'danger' : 'ink'}>{String(group.tasks.length)}</Txt>
              </View>
            </View>
            <View style={{ backgroundColor: colors['surface-raised'], borderRadius: 22, paddingHorizontal: 18, paddingVertical: 4 }}>
              {group.tasks.map((task, i) => (
                <Row key={task.id} task={task} last={i === group.tasks.length - 1} onToggle={() => onToggle(task)} onActions={() => setActions(task)} onOpenLink={onSoon} />
              ))}
            </View>
          </View>
        );
      })}

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt display weight="semibold" size={16}>{T.progressTitle}</Txt>
          {progress.total > 0 && <Txt display weight="bold" size={20}>{T.progressCount(progress.done, progress.total)}</Txt>}
        </View>
        {progress.total > 0 ? (
          <>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }} style={{ height: 16, borderRadius: radius.pill, backgroundColor: colors.tint, flexDirection: 'row' }}>
              <View style={{ width: `${pct}%`, borderRadius: radius.pill, backgroundColor: colors.brand }} />
            </View>
            <Txt size={13} color="ink-muted">{T.progressNote(pct, progress.total - progress.done)}</Txt>
          </>
        ) : (
          <Txt size={13} color="ink-muted">{T.progressEmpty}</Txt>
        )}
      </Card>

      {tip && (
        <Card background={colors.sidebar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconDauob size={20} color={colors.brand} />
            <Txt display weight="semibold" size={16} color="on-dark">{T.tipTitle}</Txt>
          </View>
          <Txt size={14} color="on-dark" line={1.7}>{tip.text}</Txt>
          <Pressable accessibilityRole="button" onPress={tip.run} style={{ alignSelf: 'flex-start', minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors['on-dark-muted'], paddingHorizontal: 20, justifyContent: 'center' }}>
            <Txt weight="medium" color="on-dark">{tip.action}</Txt>
          </Pressable>
        </Card>
      )}

      <Sheet open={actions !== null} onClose={() => setActions(null)}>
        {actions &&
          [
            { label: t.taskRow.editTask, Icon: Pencil, color: 'ink' as const, run: onEdit },
            { label: t.taskRow.deleteTask, Icon: Trash2, color: 'danger' as const, run: onDelete },
          ].map(({ label, Icon, color, run }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => {
                setActions(null);
                run(actions);
              }}
              style={{ minHeight: 54, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <Icon size={16} color={colors[color]} />
              <Txt color={color}>{label}</Txt>
            </Pressable>
          ))}
      </Sheet>
    </View>
  );
}
