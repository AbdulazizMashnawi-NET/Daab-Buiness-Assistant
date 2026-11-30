// New and edit task (Figma M20; the same fields as the web TaskFormFields).
// «استخراج المهام» from pasted text needs a signed-in account, so it comes with sign-in.
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatDayMonth, formatMonth } from '../../../web/src/utils/format';
import { validateTaskInput, type Task, type TaskCategory, type TaskInput, type TaskLink, type TaskPriority } from '../../../web/src/types/task';
import type { Records } from '../data';
import { useLanguage } from '../i18n';
import { radius, useColors } from '../theme';
import { Button, Chip, TextField, Txt } from '../ui';
import { Sheet } from '../ui/Sheet';

const PRIORITIES: TaskPriority[] = ['high', 'medium', 'low'];
const CATEGORIES: TaskCategory[] = ['work', 'finance', 'personal', 'health'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sameLink = (a: TaskLink | null, b: TaskLink) => a?.type === b.type && a.id === b.id;

function Wrap({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

/** A field that opens its choices underneath. */
function Disclosure({ label, value, open, onToggle, children }: { label: string; value: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight="medium">{label}</Txt>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`${label}: ${value}`}
        onPress={onToggle}
        style={{ minHeight: 48, borderRadius: radius.field, borderWidth: 1, borderColor: colors.line, backgroundColor: colors['surface-raised'], paddingHorizontal: 16, justifyContent: 'center' }}
      >
        <Txt color="ink-muted" numberOfLines={1}>{value}</Txt>
      </Pressable>
      {open && children}
    </View>
  );
}

// A month grid, so the same picker works on Android and in the browser preview.
function Calendar({ value, onPick }: { value: string; onPick: (iso: string) => void }) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const start = value ? new Date(`${value}T00:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: month.getDay() }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const Previous = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;
  return (
    <View style={{ gap: 8, backgroundColor: colors.surface, borderRadius: 14, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="‹" onPress={() => move(-1)} hitSlop={10}>
          <Previous size={20} color={colors.ink} />
        </Pressable>
        <Txt weight="medium">{`${formatMonth(month, lang)} ${month.getFullYear()}`}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="›" onPress={() => move(1)} hitSlop={10}>
          <Next size={20} color={colors.ink} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {t.tasks.weekdayLetters.map((letter, i) => (
          <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center' }}>
            <Txt size={11} color="ink-muted">{letter}</Txt>
          </View>
        ))}
        {cells.map((date, i) => (
          <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 }}>
            {date && (
              <Pressable
                accessibilityRole="button"
                aria-selected={iso(date) === value}
                onPress={() => onPick(iso(date))}
                style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: iso(date) === value ? colors.brand : 'transparent' }}
              >
                <Txt size={13} color={iso(date) === value ? 'on-brand' : 'ink'}>{String(date.getDate())}</Txt>
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

export function TaskForm({ task, records, onSave, onClose }: {
  /** null when adding. */
  task: Task | null;
  records: Records;
  onSave: (input: TaskInput) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const { lang, t } = useLanguage();
  const C = t.composer;
  const [title, setTitle] = useState(task?.title ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium');
  const [category, setCategory] = useState<TaskCategory>(task?.category ?? 'work');
  const [link, setLink] = useState<TaskLink | null>(task?.link ?? null);
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [dueTime, setDueTime] = useState(task?.dueTime ?? '');
  const [open, setOpen] = useState<'link' | 'date' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const options: { link: TaskLink; text: string }[] = [
    ...records.contracts.map((c) => ({ link: { type: 'contract' as const, id: c.id, label: c.secondParty.name }, text: `${c.title} · ${c.secondParty.name}` })),
    ...records.invoices.map((i) => ({ link: { type: 'invoice' as const, id: i.id, label: i.client.name }, text: `${i.invoiceNumber} · ${i.client.name}` })),
  ];

  const submit = () => {
    // Accept «9:30» as well as «09:30».
    const time = dueTime.trim().replace(/^(\d):/, '0$1:');
    const input: TaskInput = { title: title.trim(), priority, category, link, dueDate: dueDate || null, dueTime: time || null };
    const problem = validateTaskInput(input, t.validation);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(input);
  };

  return (
    <Sheet open onClose={onClose}>
      <Txt accessibilityRole="header" display weight="bold" size={22}>{task ? t.taskRow.editTask : C.title}</Txt>
      <TextField label={C.titleLabel} placeholder={C.placeholder} value={title} maxLength={200} onChangeText={(v) => { setTitle(v); setError(null); }} />
      <View style={{ gap: 8 }}>
        <Txt size={13}>{C.priorityAria}</Txt>
        <Wrap>
          {PRIORITIES.map((p) => <Chip key={p} label={C.priorityShort[p]} selected={priority === p} onPress={() => setPriority(p)} />)}
        </Wrap>
      </View>
      <View style={{ gap: 8 }}>
        <Txt size={13}>{C.categoryAria}</Txt>
        <Wrap>
          {CATEGORIES.map((c) => <Chip key={c} label={t.categories[c]} selected={category === c} onPress={() => setCategory(c)} />)}
        </Wrap>
      </View>
      <Disclosure label={C.linkLabel} value={link ? t.tasks.linkChip(link.type, link.label) : t.tasks.linkNone} open={open === 'link'} onToggle={() => setOpen(open === 'link' ? null : 'link')}>
        <View style={{ backgroundColor: colors.surface, borderRadius: 14, paddingHorizontal: 12 }}>
          <Pressable accessibilityRole="button" onPress={() => { setLink(null); setOpen(null); }} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Txt size={14} weight={link ? 'regular' : 'semibold'}>{t.tasks.linkNone}</Txt>
          </Pressable>
          {options.map((o) => (
            <Pressable key={`${o.link.type}:${o.link.id}`} accessibilityRole="button" onPress={() => { setLink(o.link); setOpen(null); }} style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line }}>
              <Txt size={14} weight={sameLink(link, o.link) ? 'semibold' : 'regular'} numberOfLines={1}>{o.text}</Txt>
            </Pressable>
          ))}
        </View>
      </Disclosure>
      <Disclosure label={C.dueDateAria} value={dueDate ? formatDayMonth(dueDate, lang) : C.noDate} open={open === 'date'} onToggle={() => setOpen(open === 'date' ? null : 'date')}>
        <Calendar value={dueDate} onPick={(v) => { setDueDate(v); setOpen(null); }} />
        {dueDate !== '' && <Button variant="ghost" label={C.noDate} onPress={() => { setDueDate(''); setOpen(null); }} />}
      </Disclosure>
      <TextField label={C.dueTimeAria} placeholder="14:30" value={dueTime} onChangeText={(v) => { setDueTime(v); setError(null); }} keyboardType="numbers-and-punctuation" ltr />
      {error && (
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors['danger-bg'], borderRadius: 14, padding: 12 }}>
          <Txt size={14} color="danger">{error}</Txt>
        </View>
      )}
      <Button tall label={task ? t.taskRow.saveChanges : C.addTask} onPress={submit} />
      <Pressable accessibilityRole="button" onPress={onClose} style={{ minHeight: 52, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Txt weight="medium">{task ? t.taskRow.cancel : C.cancel}</Txt>
      </Pressable>
    </Sheet>
  );
}
