// The card Dauob shows when the owner asks «وش عندي؟»: what its mail replies did and what waits on
// him, read live from the mail and «reply and follow up» lists. Nothing of it is kept in the chat.
import { useLanguage } from '../../context/LanguageContext';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import type { FollowUpView } from '../../services/followUpProtocol';
import type { MailThreadView } from '../../services/mailAutoReplyModel';
import { formatDayMonth, formatTime } from '../../utils/format';

/** Rows shown per list; the rest are counted. */
export const DIGEST_ROWS = 5;

interface Row {
  key: string;
  name: string;
  detail: string;
  meta?: string;
}

const newestFirst = <T extends { lastAt?: string }>(a: T, b: T) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '');

export function DigestCard({ mailAuto, follows, gmailConnected, at }: { mailAuto?: MailAutoHook; follows?: FollowUpView[]; gmailConnected?: boolean; at: string }) {
  const { t, lang } = useLanguage();
  const G = t.dauob.digest;
  const M = t.mailAuto;
  const when = (iso: string) => {
    const day = new Date(iso);
    return day.toDateString() === new Date().toDateString() ? formatTime(iso, lang) : formatDayMonth(iso.slice(0, 10), lang);
  };

  const state = mailAuto && typeof mailAuto.state === 'object' ? mailAuto.state : null;
  const threads: MailThreadView[] = state?.threads ?? [];
  const answering = state?.on ? threads.filter((th) => th.status === 'active').sort(newestFirst) : [];
  const waiting: Row[] = [
    ...threads
      .filter((th) => th.status === 'handedBack' || th.status === 'stopped')
      .sort(newestFirst)
      .map((th) => ({ key: `m${th.threadId}`, name: th.clientName || th.client, detail: M.reasons[th.reason ?? 'limit'], meta: M.replies(th.replies) })),
    ...(follows ?? []).filter((f) => f.status === 'yourTurn').map((f) => ({ key: `f${f.id}`, name: f.clientName || f.to, detail: G.followUpTurn })),
  ];
  const answeringRows: Row[] = answering.map((th) => ({ key: `a${th.threadId}`, name: th.clientName || th.client, detail: M.replies(th.replies), meta: G.lastAt(when(th.lastAt)) }));

  const status = !mailAuto || mailAuto.state === 'loading' ? G.loading : mailAuto.state === 'failed' ? G.failed : gmailConnected === false ? G.noGmail : state?.on ? G.on(answering.length) : G.off;

  return (
    <div className="flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised">
      <span className="self-start rounded-pill bg-tint px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium text-on-tint">{G.tag}</span>
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">{G.title}</p>
      <p role="status" className="font-body text-[13px] leading-[1.7] text-ink-muted">{status}</p>
      {state && (
        <>
          <Section title={G.waiting} rows={waiting} empty={G.nothing} more={G.more} />
          {answeringRows.length > 0 && <Section title={G.answering} rows={answeringRows} more={G.more} />}
        </>
      )}
      {state && <p className="font-body text-[12px] text-ink-muted">{G.asOf(when(at))}</p>}
    </div>
  );
}

function Section({ title, rows, empty, more }: { title: string; rows: Row[]; empty?: string; more: (n: number) => string }) {
  const shown = rows.slice(0, DIGEST_ROWS);
  return (
    <section className="flex flex-col border-t border-line pt-[var(--space-3)]">
      <h3 className="font-body text-[13px] font-medium text-ink-muted">
        {title}
        {rows.length > 0 && <span className="ms-[var(--space-1)]">({rows.length})</span>}
      </h3>
      {shown.length === 0 ? (
        empty && <p className="pt-[var(--space-2)] font-body text-[14px] text-ink">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((row, i) => (
            <li key={row.key} className={`flex flex-col gap-[2px] py-[var(--space-2)] ${i === shown.length - 1 ? '' : 'border-b border-line'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-3)]">
                <p className="min-w-0 break-words font-display text-[15px] font-semibold text-ink">
                  <bdi>{row.name}</bdi>
                </p>
                {row.meta && <p className="font-body text-[12px] text-ink-muted">{row.meta}</p>}
              </div>
              <p className="font-body text-[14px] text-ink">{row.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown.length && <p className="pt-[var(--space-1)] font-body text-[13px] text-ink-muted">{more(rows.length - shown.length)}</p>}
    </section>
  );
}
