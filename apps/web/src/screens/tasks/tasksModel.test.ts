import assert from 'node:assert/strict';
import test from 'node:test';
import type { Task } from '../../types/task';
import { applyLinkFilter, buildWeek, busiestDay, groupTasks, linkedPlan, mostLinked, weekBounds, weekProgress } from './tasksModel';

const TODAY = '2026-11-26'; // Thursday

function task(id: string, dueDate: string | null, completed = false, dueTime: string | null = null): Task {
  return { id, ownerId: 'guest', title: id, completed, priority: 'medium', dueDate, dueTime, category: 'work', createdAtMs: 0, updatedAtMs: 0 };
}

const TASKS = [
  task('late1', '2026-11-25'),
  task('late2', '2026-11-24'),
  task('lateDone', '2026-11-23', true),
  task('t1', TODAY, false, '14:00'),
  task('t2', TODAY, false, '11:00'),
  task('tDone', TODAY, true),
  task('fri', '2026-11-27'),
  task('nextWeek', '2026-11-30'),
  task('noDate', null),
];

test('week runs Sunday to Saturday', () => {
  assert.deepEqual(weekBounds(TODAY), { start: '2026-11-22', end: '2026-11-28' });
  assert.equal(buildWeek(TASKS, TODAY).length, 7);
  assert.deepEqual(buildWeek(TASKS, TODAY).find((d) => d.iso === TODAY), { iso: TODAY, date: new Date(2026, 10, 26), open: 2, done: 1 });
});

test('day range: overdue then today, sorted by time', () => {
  const groups = groupTasks(TASKS, 'day', TODAY, TODAY);
  assert.deepEqual(groups.map((g) => [g.id, g.tasks.map((t) => t.id)]), [
    ['overdue', ['late2', 'late1']],
    ['today', ['t2', 't1', 'tDone']],
  ]);
});

test('day range on another day shows only that day', () => {
  assert.deepEqual(groupTasks(TASKS, 'day', TODAY, '2026-11-27').map((g) => [g.id, g.tasks.map((t) => t.id)]), [['day', ['fri']]]);
});

test('week range: upcoming stays inside the week, done earlier this week, no-date last', () => {
  const groups = groupTasks(TASKS, 'week', TODAY, TODAY);
  assert.deepEqual(groups.map((g) => g.id), ['overdue', 'today', 'upcoming', 'earlier', 'noDate']);
  assert.deepEqual(groups.find((g) => g.id === 'upcoming')?.tasks.map((t) => t.id), ['fri']);
});

test('month range includes next week', () => {
  const upcoming = groupTasks(TASKS, 'month', TODAY, TODAY).find((g) => g.id === 'upcoming');
  assert.deepEqual(upcoming?.tasks.map((t) => t.id), ['fri', 'nextWeek']);
});

test('week progress and busiest day', () => {
  assert.deepEqual(weekProgress(TASKS, TODAY), { done: 2, total: 7 });
  assert.equal(busiestDay(buildWeek(TASKS, TODAY), TODAY), null);
  const busy = [...TASKS, task('a', '2026-11-27'), task('b', '2026-11-27')];
  assert.equal(busiestDay(buildWeek(busy, TODAY), TODAY)?.iso, '2026-11-27');
});

test('linked tasks: filter, most-linked record and the date-ordered plan', () => {
  const madar = { type: 'contract' as const, id: 'c1', label: 'استوديو مدار' };
  const linked = [
    { ...task('m3', '2026-12-03'), link: madar },
    { ...task('m1', '2026-11-27'), link: madar },
    { ...task('m2', TODAY), link: madar },
    { ...task('inv', TODAY), link: { type: 'invoice' as const, id: 'i1', label: 'النخبة' } },
    task('plain', TODAY),
  ];
  assert.deepEqual(applyLinkFilter(linked, 'invoice').map((t) => t.id), ['inv']);
  assert.deepEqual(mostLinked(linked), { link: madar, count: 3 });
  assert.deepEqual(linkedPlan(linked, madar)[0].tasks.map((t) => t.id), ['m2', 'm1', 'm3']);
  assert.equal(mostLinked(linked.slice(1)), null);
});
