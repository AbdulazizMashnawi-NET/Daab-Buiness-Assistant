import { useLanguage } from '../context/LanguageContext';
import type { TaskLink } from '../types/task';

/** One contract or invoice a task can be linked to. */
export interface TaskLinkOption {
  link: TaskLink;
  /** Text in the dropdown, e.g. «عقد تصميم هوية بصرية · استوديو مدار». */
  text: string;
}

const encode = (link: TaskLink) => `${link.type}:${link.id}`;

/** Dropdown for linking a task to a contract or invoice (or none). Used by the composer and the row editor. */
export function TaskLinkSelect({
  value,
  options,
  onChange,
  id,
  className = '',
}: {
  value: TaskLink | null | undefined;
  options: TaskLinkOption[];
  onChange: (link: TaskLink | null) => void;
  id?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  if (options.length === 0 && !value) return null;
  const contracts = options.filter((o) => o.link.type === 'contract');
  const invoices = options.filter((o) => o.link.type === 'invoice');
  const current = value ? encode(value) : '';
  // Keep a link whose record was deleted visible instead of silently dropping it.
  const orphan = value && !options.some((o) => encode(o.link) === current);

  return (
    <select
      id={id}
      value={current}
      aria-label={t.tasks.linkAria}
      onChange={(e) => {
        const match = options.find((o) => encode(o.link) === e.target.value);
        onChange(match ? match.link : e.target.value === current && value ? value : null);
      }}
      className={`daab-focus-ring min-h-[44px] max-w-full rounded-field border border-line bg-surface-raised px-[var(--space-3)] py-[var(--space-2)] font-body text-[14px] text-ink focus:border-brand focus:outline-none ${className}`}
    >
      <option value="">{t.tasks.linkNone}</option>
      {orphan && value && <option value={current}>{value.label}</option>}
      {contracts.length > 0 && (
        <optgroup label={t.tasks.linkContracts}>
          {contracts.map((o) => (
            <option key={encode(o.link)} value={encode(o.link)}>
              {o.text}
            </option>
          ))}
        </optgroup>
      )}
      {invoices.length > 0 && (
        <optgroup label={t.tasks.linkInvoices}>
          {invoices.map((o) => (
            <option key={encode(o.link)} value={encode(o.link)}>
              {o.text}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
