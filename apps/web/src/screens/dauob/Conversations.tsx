// The list of Dauob conversations (Figma «06b», phone «M11c»): a column beside the chat from xl, and a
// sheet below it.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatDayMonth, formatTime } from '../../utils/format';
import { isoDay } from '../home/homeModel';
import { groupSessions, type ChatItem, type ChatSession } from './chatStore';

interface ConversationsProps<E extends ChatItem> {
  sessions: ChatSession<E>[];
  activeId: string;
  /** True when the conversation holds a draft still waiting for the owner. */
  waiting: (session: ChatSession<E>) => boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onLimits: () => void;
  onActivity: () => void;
  /** Absent for a guest, who has nothing to follow. */
  onFollowUps?: () => void;
}

export function Conversations<E extends ChatItem>({ sessions, activeId, waiting, onOpen, onNew, onDelete, onLimits, onActivity, onFollowUps }: ConversationsProps<E>) {
  const { lang, isRtl, t } = useLanguage();
  const C = t.dauob.chats;
  const [confirming, setConfirming] = useState<string | null>(null);
  const today = isoDay(new Date());
  const when = (at: string) => (isoDay(new Date(at)) === today ? formatTime(at, lang) : formatDayMonth(isoDay(new Date(at)), lang));
  const Chevron = isRtl ? ChevronLeft : ChevronRight;
  let order = 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-[var(--space-3)]">
      <button
        type="button"
        onClick={onNew}
        className="daab-focus-ring inline-flex min-h-[var(--size-control)] shrink-0 items-center justify-center gap-[var(--space-2)] rounded-pill bg-sidebar font-display text-[14px] font-semibold text-on-dark"
      >
        <Plus size={18} aria-hidden="true" />
        {C.new}
      </button>

      <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-3)] overflow-y-auto">
        {groupSessions(sessions.filter((s) => s.entries.length)).map(([group, items]) => (
          <div key={group} className="flex flex-col gap-[var(--space-1)]">
            <h3 className="font-body text-[12px] text-ink-muted">{C.groups[group]}</h3>
            <ul className="flex flex-col gap-[var(--space-1)]">
              {items.map((s) => {
                const current = s.id === activeId;
                return (
                  <li
                    key={s.id}
                    style={{ animationDelay: `calc(var(--dur-stagger) * ${Math.min(order++, 8)})` }}
                    className={`daab-msg group flex items-center gap-[var(--space-1)] rounded-field ${current ? 'bg-surface' : 'hover:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)]'}`}
                  >
                    <button type="button" onClick={() => onOpen(s.id)} aria-current={current || undefined} className="daab-focus-ring min-h-[var(--size-control)] min-w-0 flex-1 rounded-field px-[var(--space-3)] py-[var(--space-2)] text-start">
                      <span className={`block truncate text-[14px] text-ink ${current ? 'font-display font-semibold' : 'font-body'}`} dir="auto">{s.title || C.untitled}</span>
                      <span className="block font-body text-[12px] text-ink-muted">{waiting(s) ? C.waiting : when(s.updatedAt)}</span>
                    </button>
                    {confirming === s.id ? (
                      <button type="button" onClick={() => { setConfirming(null); onDelete(s.id); }} onBlur={() => setConfirming(null)} autoFocus className="daab-focus-ring min-h-[var(--size-control)] shrink-0 rounded-pill px-[var(--space-3)] font-body text-[13px] font-medium text-danger">
                        {C.confirmDelete}
                      </button>
                    ) : (
                      <button type="button" onClick={() => setConfirming(s.id)} aria-label={C.delete(s.title || C.untitled)} title={C.delete(s.title || C.untitled)} className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill text-ink-muted hover:text-danger xl:opacity-0 xl:focus-visible:opacity-100 xl:group-hover:opacity-100">
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex shrink-0 flex-col border-t border-line pt-[var(--space-2)]">
        {[...(onFollowUps ? [[t.dauob.followUp.list, onFollowUps] as const] : []), [t.dauob.limits.title, onLimits] as const, [t.dauob.activity.title, onActivity] as const].map(([label, open]) => (
          <button key={label} type="button" onClick={open} className="daab-focus-ring flex min-h-[var(--size-control)] items-center justify-between rounded-field px-[var(--space-3)] text-start font-body text-[14px] text-ink">
            {label}
            <Chevron size={16} aria-hidden="true" className="text-ink-muted" />
          </button>
        ))}
      </div>
    </div>
  );
}
