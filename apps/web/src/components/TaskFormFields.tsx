// The task fields shared by the new-task dialog and the edit dialog (Figma 18 / M20).
import type { ClipboardEvent, Ref } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import { formatDueTimeLabel, TASK_CONSTRAINTS, type TaskCategory, type TaskLink, type TaskPriority } from '../types/task';
import { Chip } from '../ui';
import { formatDayMonth } from '../utils/format';
import { TaskLinkSelect, type TaskLinkOption } from './TaskLinkSelect';

const PRIORITIES: TaskPriority[] = ['high', 'medium', 'low'];
const CATEGORIES: TaskCategory[] = ['work', 'finance', 'personal', 'health'];

export const TASK_FIELD =
  'h-12 w-full rounded-[14px] border border-line bg-surface-raised px-[var(--space-4)] font-body text-[15px] text-ink outline-none placeholder:text-ink-muted focus:border-2 focus:border-brand';
export const TASK_PILL =
  'daab-focus-ring inline-flex min-h-[52px] flex-1 items-center justify-center gap-[var(--space-2)] rounded-pill px-[var(--space-5)] font-body text-[15px] font-medium disabled:opacity-50';
const LABEL = 'font-body text-[13px] font-medium text-ink';

/** A date or time field that shows the value in words; the native input on top does the picking. */
function PickerField({ id, type, label, value, display, placeholder, onChange }: {
  id: string;
  type: 'date' | 'time';
  label: string;
  value: string;
  display: string | null;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const openPicker = (input: HTMLInputElement) => {
    try {
      input.showPicker?.();
    } catch {
      // Not allowed without a user gesture; typing still works.
    }
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-2)]">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <div className="relative flex h-12 items-center rounded-[14px] border border-line bg-surface-raised px-[var(--space-4)] focus-within:border-2 focus-within:border-brand">
        <span aria-hidden="true" className={`whitespace-nowrap font-body text-[15px] ${display ? 'text-ink' : 'text-ink-muted'}`}>{display ?? placeholder}</span>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => openPicker(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPicker(e.currentTarget);
            }
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}

function ChoiceRow<T extends string>({ legend, items, selected, names, onPick }: {
  legend: string;
  items: T[];
  selected: T;
  names: Record<T, string>;
  onPick: (item: T) => void;
}) {
  return (
    <fieldset className="flex flex-col">
      <legend className={`pb-[var(--space-2)] ${LABEL}`}>{legend}</legend>
      <div className="flex flex-wrap gap-[var(--space-2)]">
        {items.map((item) => (
          <Chip key={item} selected={selected === item} onClick={() => onPick(item)}>
            {names[item]}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

export interface TaskFormValues {
  title: string;
  priority: TaskPriority;
  category: TaskCategory;
  link: TaskLink | null;
  dueDate: string;
  dueTime: string;
}

export function TaskFormFields({ idPrefix, values, onChange, linkOptions, inputRef, autoFocus, onTitlePaste }: {
  /** Keeps field ids unique: «new-task», or «edit-task-{id}». */
  idPrefix: string;
  values: TaskFormValues;
  onChange: (patch: Partial<TaskFormValues>) => void;
  linkOptions: TaskLinkOption[];
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
  onTitlePaste?: (e: ClipboardEvent<HTMLInputElement>) => void;
}) {
  const { lang, t } = useLanguage();
  const { clockFormat } = usePreferences();
  const C = t.composer;
  const { title, priority, category, link, dueDate, dueTime } = values;
  return (
    <>
      <div className="flex flex-col gap-[var(--space-2)]">
        <label htmlFor={`${idPrefix}-title`} className={LABEL}>{C.titleLabel}</label>
        <input
          ref={inputRef}
          id={`${idPrefix}-title`}
          type="text"
          dir="auto"
          autoFocus={autoFocus}
          value={title}
          maxLength={TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
          onPaste={onTitlePaste}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder={C.placeholder}
          className={TASK_FIELD}
        />
        {title.length >= 150 && (
          <span className="self-end font-mono text-[12px] tabular-nums text-ink-muted">
            {title.length}/{TASK_CONSTRAINTS.TITLE_MAX_LENGTH}
          </span>
        )}
      </div>

      <ChoiceRow legend={C.priorityAria} items={PRIORITIES} selected={priority} names={C.priorityShort} onPick={(value) => onChange({ priority: value })} />
      <ChoiceRow legend={C.categoryAria} items={CATEGORIES} selected={category} names={t.categories} onPick={(value) => onChange({ category: value })} />

      {(linkOptions.length > 0 || link) && (
        <div className="flex flex-col gap-[var(--space-2)]">
          <label htmlFor={`${idPrefix}-link`} className={LABEL}>{C.linkLabel}</label>
          <TaskLinkSelect id={`${idPrefix}-link`} value={link} options={linkOptions} onChange={(value) => onChange({ link: value })} className="w-full" />
        </div>
      )}

      <div className="flex gap-[var(--space-3)]">
        <PickerField id={`${idPrefix}-due`} type="date" label={C.dueDateAria} value={dueDate} display={dueDate ? formatDayMonth(dueDate, lang) : null} placeholder={C.noDate} onChange={(value) => onChange({ dueDate: value })} />
        <PickerField id={`${idPrefix}-time`} type="time" label={C.dueTimeAria} value={dueTime} display={formatDueTimeLabel(dueTime || null, lang, clockFormat)} placeholder={C.noTime} onChange={(value) => onChange({ dueTime: value })} />
      </div>
    </>
  );
}
