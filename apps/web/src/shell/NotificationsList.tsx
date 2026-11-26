// Contents of the TopBar bell popover: the same "needs attention" items as Home, from real data.
import { useLanguage } from '../context/LanguageContext';
import { describeAttention } from '../screens/home/HomeScreen';
import type { AttentionItem } from '../screens/home/homeModel';
import { Badge } from '../ui';

export function NotificationsList({ items, onOpen }: { items: AttentionItem[]; onOpen: (item: AttentionItem) => void }) {
  const { t, lang } = useLanguage();
  const open = items.filter((item) => item.status !== 'paid').slice(0, 6);
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <p className="font-display text-[16px] font-semibold text-ink">{t.shell.notificationsTitle}</p>
      {open.length === 0 ? (
        <p className="py-[var(--space-2)] font-body text-[14px] text-ink-muted">{t.shell.notificationsEmpty}</p>
      ) : (
        <ul className="flex flex-col">
          {open.map((item) => (
            <li key={`${item.type}-${item.id}`} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="daab-focus-ring flex w-full items-center gap-[var(--space-3)] rounded-field py-[var(--space-3)] text-start hover:bg-[color-mix(in_srgb,var(--ink)_3%,transparent)]"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-body text-[14px] font-medium text-ink">
                    {item.type === 'invoice' ? `${t.dashboard.search.invoice} ${item.title}` : item.title} · {item.party}
                  </span>
                  <span className="font-body text-[12px] text-ink-muted">{describeAttention(item, t.dashboard.attention, lang)}</span>
                </span>
                <Badge status={item.status} className="shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
