// Pure grouping logic for the Tasks screen (Figma «02 — المهام»). Range = day / week / month;
// weeks run Sunday → Saturday like the design («ح ن ث ر خ ج س»).
import type { Task, TaskLink } from '../../types/task';
import { daysBetween, isoDay } from '../home/homeModel';

export type TaskRange = 'day' | 'week' | 'month';
export type TaskGroupId = 'overdue' | 'today' | 'day' | 'upcoming' | 'earlier' | 'noDate' | 'linked';
export type LinkFilter = 'all' | 'contract' | 'invoice';

export interface TaskGroup {
  id: TaskGroupId;
  tasks: Task[];
}

export interface WeekDay {
  iso: string;
  date: Date;
  open: number;
  done: number;
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function weekBounds(iso: string): { start: string; end: string } {
  const d = parse(iso);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start: isoDay(start), end: isoDay(end) };
}

export function monthBounds(iso: string): { start: string; end: string } {
  const d = parse(iso);
  return { start: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), end: isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

/** Seven days of the week containing `iso`, with open/done counts per day. */
export function buildWeek(tasks: Task[], iso: string): WeekDay[] {
  const { start } = weekBounds(iso);
  const s = parse(start);
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
    const dayIso = isoDay(date);
    const onDay = tasks.filter((t) => t.dueDate === dayIso);
    return { iso: dayIso, date, open: onDay.filter((t) => !t.completed).length, done: onDay.filter((t) => t.completed).length };
  });
}

const byDue = (a: Task, b: Task) =>
  (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || Number(a.completed) - Number(b.completed);

/**
 * Groups for the list. `selectedDay` is only used for the day range.
 * Overdue = open tasks due before today (always shown, whatever the range).
 */
export function groupTasks(tasks: Task[], range: TaskRange, todayIso: string, selectedDay: string): TaskGroup[] {
  const overdue = tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate < todayIso).sort(byDue);

  if (range === 'day') {
    if (selectedDay === todayIso) {
      return [
        { id: 'overdue', tasks: overdue },
        { id: 'today', tasks: tasks.filter((t) => t.dueDate === todayIso).sort(byDue) },
      ].filter((g) => g.tasks.length) as TaskGroup[];
    }
    return [{ id: 'day', tasks: tasks.filter((t) => t.dueDate === selectedDay).sort(byDue) }].filter((g) => g.tasks.length) as TaskGroup[];
  }

  const { start, end } = range === 'week' ? weekBounds(todayIso) : monthBounds(todayIso);
  const inRange = (t: Task) => t.dueDate !== null && t.dueDate >= start && t.dueDate <= end;
  const groups: TaskGroup[] = [
    { id: 'overdue', tasks: overdue },
    { id: 'today', tasks: tasks.filter((t) => t.dueDate === todayIso).sort(byDue) },
    { id: 'upcoming', tasks: tasks.filter((t) => inRange(t) && (t.dueDate as string) > todayIso).sort(byDue) },
    { id: 'earlier', tasks: tasks.filter((t) => t.completed && inRange(t) && (t.dueDate as string) < todayIso).sort(byDue) },
    { id: 'noDate', tasks: tasks.filter((t) => t.dueDate === null && !t.completed).sort(byDue) },
  ];
  return groups.filter((g) => g.tasks.length);
}

/** Done / total for tasks due this week (the «تقدّم الأسبوع» card). */
export function weekProgress(tasks: Task[], todayIso: string): { done: number; total: number } {
  const { start, end } = weekBounds(todayIso);
  const week = tasks.filter((t) => t.dueDate !== null && t.dueDate >= start && t.dueDate <= end);
  return { done: week.filter((t) => t.completed).length, total: week.length };
}

/** The busiest remaining day this week (open tasks), for the Dauob tip. */
export function busiestDay(week: WeekDay[], todayIso: string): WeekDay | null {
  const ahead = week.filter((d) => d.iso >= todayIso && d.open >= 3);
  return ahead.sort((a, b) => b.open - a.open)[0] ?? null;
}

/** Days from today to a task's due date (negative = overdue). */
export function dueOffset(task: Task, todayIso: string): number | null {
  return daysBetween(todayIso, task.dueDate);
}

/** Open tasks linked to one record, in date order (the «اجمعها» plan). */
export function linkedPlan(tasks: Task[], link: TaskLink): TaskGroup[] {
  const linked = tasks.filter((t) => t.link?.type === link.type && t.link.id === link.id).sort(byDue);
  return linked.length ? [{ id: 'linked', tasks: linked }] : [];
}

/** The contract or invoice with the most open linked tasks (3 or more), for the Dauob tip. */
export function mostLinked(tasks: Task[]): { link: TaskLink; count: number } | null {
  const counts = new Map<string, { link: TaskLink; count: number }>();
  for (const t of tasks) {
    if (t.completed || !t.link) continue;
    const key = `${t.link.type}:${t.link.id}`;
    const entry = counts.get(key) ?? { link: t.link, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0];
  return best && best.count >= 3 ? best : null;
}

export function applyLinkFilter(tasks: Task[], filter: LinkFilter): Task[] {
  return filter === 'all' ? tasks : tasks.filter((t) => t.link?.type === filter);
}
