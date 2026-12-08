// Pure helpers for the Contracts screens (Figma «03 — العقود» / «04 — تفاصيل العقد»).
import type { Contract, ContractClause } from '../../types/business';
import { daysBetween } from '../home/homeModel';

export const ENDING_SOON_DAYS = 30;
export type ContractFilter = 'all' | 'active' | 'expiring' | 'draft' | 'under_review' | 'completed' | 'terminated';

/** Days until an active contract ends (null when open-ended or not active). */
export function daysToEnd(c: Contract, todayIso: string): number | null {
  if (c.status !== 'active' && c.status !== 'under_review') return null;
  return daysBetween(todayIso, c.endDate ?? null);
}

export function isEndingSoon(c: Contract, todayIso: string): boolean {
  const d = daysToEnd(c, todayIso);
  return d !== null && d >= 0 && d <= ENDING_SOON_DAYS;
}

/** Marked active, but its end date has passed: shown as «انتهت مدته», not «ساري». */
export function isEnded(c: Contract, todayIso: string): boolean {
  return c.status === 'active' && Boolean(c.endDate) && (c.endDate as string) < todayIso;
}

export function matchesFilter(c: Contract, filter: ContractFilter, todayIso: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'expiring') return isEndingSoon(c, todayIso);
  // «سارية» lists active contracts that aren't already shown as ending soon, like the design's counts.
  if (filter === 'active') return c.status === 'active' && !isEndingSoon(c, todayIso) && !isEnded(c, todayIso);
  return c.status === filter;
}

export function filterCounts(contracts: Contract[], todayIso: string): Record<ContractFilter, number> {
  const keys: ContractFilter[] = ['all', 'active', 'expiring', 'draft', 'under_review', 'completed', 'terminated'];
  return Object.fromEntries(keys.map((k) => [k, contracts.filter((c) => matchesFilter(c, k, todayIso)).length])) as Record<ContractFilter, number>;
}

/** Ending soon first (nearest end), then by status, then newest. */
export function sortContracts(contracts: Contract[], todayIso: string): Contract[] {
  const rank = (c: Contract) => (isEndingSoon(c, todayIso) ? 0 : c.status === 'active' ? 1 : c.status === 'under_review' ? 2 : c.status === 'draft' ? 3 : 4);
  return [...contracts].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (daysToEnd(a, todayIso) ?? 1e9) - (daysToEnd(b, todayIso) ?? 1e9) ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
}

/** Days of a term shorter than a month, which months would round up to «one month». */
export function shortTermDays(start: string, end: string | null | undefined): number | null {
  if (!start || !end) return null;
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
  return days > 0 && days < 28 ? days : null;
}

/** Whole months between start and end (rounded), or null when open-ended. */
export function durationMonths(c: Contract): number | null {
  if (!c.endDate) return null;
  const [y1, m1, d1] = c.startDate.split('-').map(Number);
  const [y2, m2, d2] = c.endDate.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30;
  return Math.max(1, Math.round(months));
}

const AUTO_RENEW = /(يتجدد|تجديد تلقائي|يجدد تلقائي|auto-?renew|renews? automatically)/i;

/** Clauses worth flagging: automatic renewal (the case the Figma summary warns about). */
export function flaggedClauseIds(clauses: ContractClause[]): Set<string> {
  return new Set(clauses.filter((cl) => AUTO_RENEW.test(`${cl.title} ${cl.content}`)).map((cl) => cl.id));
}

export interface TimelineItem {
  id: string;
  date: string;
  label: string;
  state: 'done' | 'next' | 'later' | 'end';
}

/** Start, dated obligations and the end date, in order; the first open future item is «next». */
export function buildTimeline(c: Contract, todayIso: string, labels: { start: string; end: string }): TimelineItem[] {
  const items: Omit<TimelineItem, 'state'>[] = [{ id: 'start', date: c.startDate, label: labels.start }];
  for (const ob of c.obligations) if (ob.dueDate) items.push({ id: ob.id, date: ob.dueDate, label: ob.description });
  if (c.endDate) items.push({ id: 'end', date: c.endDate, label: labels.end });
  items.sort((a, b) => a.date.localeCompare(b.date));

  let nextGiven = false;
  return items.map((item) => {
    const ob = c.obligations.find((o) => o.id === item.id);
    if (item.id === 'end') return { ...item, state: 'end' };
    const past = item.date < todayIso || Boolean(ob?.completed);
    if (past) return { ...item, state: 'done' };
    if (!nextGiven) {
      nextGiven = true;
      return { ...item, state: 'next' };
    }
    return { ...item, state: 'later' };
  });
}

/** First letter for the client avatar. */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? '·';
}
