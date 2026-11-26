export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskCategory = 'work' | 'finance' | 'health' | 'personal';

export type TaskViewFilter = 'all' | 'today' | 'upcoming' | 'completed' | 'contracts' | 'invoices';

export type PriorityFilter = 'all' | TaskPriority;

export type CategoryFilter = 'all' | TaskCategory;

export type CalendarType = 'gregorian' | 'hijri';

export type ClockFormat = '12h' | '24h';

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  completed: boolean;
  priority: TaskPriority;
  dueDate: string | null;
  dueTime: string | null;
  category: TaskCategory;
  /** Optional link to a contract or invoice (Figma «عقد · رواد»). Kept in sync with firestore.rules. */
  link?: TaskLink | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TaskLink {
  type: 'contract' | 'invoice';
  id: string;
  /** Short label shown on the chip, usually the client or counterparty name. */
  label: string;
}

export interface TaskInput {
  title: string;
  priority: TaskPriority;
  dueDate: string | null;
  dueTime: string | null;
  category: TaskCategory;
  link?: TaskLink | null;
}

/**
 * Validation constants synchronized with firebase-blueprint.json and firestore.rules.
 */
export const TASK_CONSTRAINTS = {
  TITLE_MIN_LENGTH: 1,
  TITLE_MAX_LENGTH: 200,
  OWNER_ID_MAX_LENGTH: 128,
  OWNER_ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DUE_DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  DUE_TIME_PATTERN: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  PRIORITIES: ['low', 'medium', 'high'] as const,
  CATEGORIES: ['work', 'finance', 'health', 'personal'] as const,
  LINK_TYPES: ['contract', 'invoice'] as const,
  LINK_ID_MAX_LENGTH: 128,
  LINK_LABEL_MAX_LENGTH: 120,
} as const;

/** Normalises a link for storage: trims the label to the rules' limit, or null when unusable. */
export function sanitizeTaskLink(link: TaskLink | null | undefined): TaskLink | null {
  if (!link || !TASK_CONSTRAINTS.LINK_TYPES.includes(link.type)) return null;
  const id = String(link.id ?? '').slice(0, TASK_CONSTRAINTS.LINK_ID_MAX_LENGTH);
  const label = String(link.label ?? '').trim().slice(0, TASK_CONSTRAINTS.LINK_LABEL_MAX_LENGTH);
  return id && label ? { type: link.type, id, label } : null;
}

export const CATEGORY_META: Record<
  TaskCategory,
  {
    label: string;
    chipClass: string;
  }
> = {
  work: {
    label: 'Work',
    chipClass:
      'bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
  },
  finance: {
    label: 'Finance',
    chipClass:
      'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  health: {
    label: 'Health',
    chipClass:
      'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
  },
  personal: {
    label: 'Personal',
    chipClass:
      'bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60',
  },
};

export interface TaskValidationMessages {
  titleRequired: string;
  titleTooLong: (max: number) => string;
  invalidPriority: string;
  invalidCategory: string;
  invalidDate: string;
  invalidTime: string;
}

export function sanitizeTaskTitle(raw: string): string {
  return raw.trim().slice(0, TASK_CONSTRAINTS.TITLE_MAX_LENGTH);
}

export function validateTaskInput(
  input: TaskInput,
  messages?: TaskValidationMessages
): string | null {
  const title = input.title.trim();
  if (title.length < TASK_CONSTRAINTS.TITLE_MIN_LENGTH) {
    return messages ? messages.titleRequired : 'Please enter a task title.';
  }
  if (title.length > TASK_CONSTRAINTS.TITLE_MAX_LENGTH) {
    return messages
      ? messages.titleTooLong(TASK_CONSTRAINTS.TITLE_MAX_LENGTH)
      : `Task title must be ${TASK_CONSTRAINTS.TITLE_MAX_LENGTH} characters or fewer.`;
  }
  if (!TASK_CONSTRAINTS.PRIORITIES.includes(input.priority)) {
    return messages ? messages.invalidPriority : 'Please select a valid priority level.';
  }
  if (!TASK_CONSTRAINTS.CATEGORIES.includes(input.category)) {
    return messages ? messages.invalidCategory : 'Please select a valid category.';
  }
  if (input.dueDate !== null && !TASK_CONSTRAINTS.DUE_DATE_PATTERN.test(input.dueDate)) {
    return messages ? messages.invalidDate : 'Due date must use YYYY-MM-DD format.';
  }
  if (input.dueTime !== null && !TASK_CONSTRAINTS.DUE_TIME_PATTERN.test(input.dueTime)) {
    return messages ? messages.invalidTime : 'Due time must use HH:MM 24-hour format.';
  }
  return null;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayOfWeek(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long' });
}

export function isDueToday(dueDate: string | null, todayIso = getTodayIsoDate()): boolean {
  return dueDate !== null && dueDate === todayIso;
}

export function isOverdue(
  dueDate: string | null,
  completed: boolean,
  todayIso = getTodayIsoDate()
): boolean {
  return !completed && dueDate !== null && dueDate < todayIso;
}

export function isUpcoming(dueDate: string | null, todayIso = getTodayIsoDate()): boolean {
  return dueDate !== null && dueDate > todayIso;
}

function getDateLocale(lang: 'en' | 'ar', calendarType: CalendarType): string {
  if (calendarType === 'hijri') {
    return lang === 'ar'
      ? 'ar-SA-u-ca-islamic-umalqura-nu-latn'
      : 'en-US-u-ca-islamic-umalqura';
  }
  return lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US-u-ca-gregory';
}

export function formatFullLocalizedDate(
  date: Date,
  lang: 'en' | 'ar',
  calendarType: CalendarType = 'gregorian'
): string {
  const locale = getDateLocale(lang, calendarType);
  return date.toLocaleDateString(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatLiveClockParts(
  date: Date,
  lang: 'en' | 'ar',
  clockFormat: ClockFormat = '12h',
  includeSeconds = true
): { timeText: string; period: string | null } {
  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  if (clockFormat === '24h') {
    const h24 = String(hours24).padStart(2, '0');
    return {
      timeText: includeSeconds ? `${h24}:${minutes}:${seconds}` : `${h24}:${minutes}`,
      period: null,
    };
  }

  const h12 = String(hours24 % 12 === 0 ? 12 : hours24 % 12).padStart(2, '0');
  const period =
    lang === 'ar' ? (hours24 >= 12 ? 'م' : 'ص') : hours24 >= 12 ? 'PM' : 'AM';
  return {
    timeText: includeSeconds ? `${h12}:${minutes}:${seconds}` : `${h12}:${minutes}`,
    period,
  };
}

export function formatDueDateLabel(
  dueDate: string | null,
  todayIso = getTodayIsoDate(),
  lang: 'en' | 'ar' = 'en',
  calendarType: CalendarType = 'gregorian'
): string | null {
  if (!dueDate) {
    return null;
  }
  if (dueDate === todayIso) {
    return lang === 'ar' ? 'اليوم' : 'Today';
  }
  const [year, month, day] = dueDate.split('-').map(Number);
  if (!year || !month || !day) {
    return dueDate;
  }
  const dateObj = new Date(year, month - 1, day);
  const locale = getDateLocale(lang, calendarType);
  if (calendarType === 'hijri') {
    const todayDate = new Date();
    const targetHijriYear = dateObj.toLocaleDateString(locale, { year: 'numeric' });
    const currentHijriYear = todayDate.toLocaleDateString(locale, { year: 'numeric' });
    return dateObj.toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      year: targetHijriYear !== currentHijriYear ? 'numeric' : undefined,
    });
  }
  return dateObj.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: year !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatDueTimeLabel(
  dueTime: string | null,
  lang: 'en' | 'ar' = 'en',
  clockFormat: ClockFormat = '12h'
): string | null {
  if (!dueTime || !TASK_CONSTRAINTS.DUE_TIME_PATTERN.test(dueTime)) {
    return null;
  }
  const [hourStr, minuteStr] = dueTime.split(':');
  const hour24 = Number(hourStr);
  if (clockFormat === '24h') {
    return `${String(hour24).padStart(2, '0')}:${minuteStr}`;
  }
  const suffix =
    lang === 'ar' ? (hour24 >= 12 ? 'م' : 'ص') : hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minuteStr} ${suffix}`;
}
