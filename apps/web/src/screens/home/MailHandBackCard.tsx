// «محادثات رجعت لك» on Home: the client mail conversations Dauob answered by itself and then handed
// back (after its reply limit, or at once for price, payment, signing and the like). The summary is
// built when the owner asks, from the conversation as it is in Gmail; the server keeps none of it.
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import type { MailThreadView } from '../../services/mailAutoReplyModel';
import type { MailThreadSummary } from '../../services/mailAutoReplyProtocol';
import { summarizeMailThread } from '../../services/mailAutoReply';
import { IconDauob } from '../../ui';

const pill = 'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center rounded-pill px-[var(--space-4)] font-body text-[14px] font-medium';

/** Handed back or stopped, newest first: what the owner has to pick up. */
export const handedBack = (threads: MailThreadView[]) => threads.filter((t) => t.status === 'handedBack' || t.status === 'stopped');

export function MailHandBackCard({ mailAuto }: { mailAuto: MailAutoHook }) {
  const { t, lang } = useLanguage();
  const M = t.mailAuto;
  const [summaries, setSummaries] = useState<Record<string, MailThreadSummary | 'loading' | 'failed'>>({});
  const state = typeof mailAuto.state === 'object' ? mailAuto.state : null;
  if (!state) return null;
  const back = handedBack(state.threads);
  // With the switch off, nothing is being answered, whatever the conversations last were.
  const answering = state.on ? state.threads.filter((th) => th.status === 'active').length : 0;
  if (!back.length && !answering) return null;

  const summarize = async (threadId: string) => {
    setSummaries((s) => ({ ...s, [threadId]: 'loading' }));
    const made = await summarizeMailThread(threadId, lang);
    setSummaries((s) => ({ ...s, [threadId]: made ?? 'failed' }));
  };

  return (
    <section aria-labelledby="home-mail-back-title" className="flex min-w-0 flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <div className="flex items-center gap-[var(--space-2)]">
        <IconDauob size={20} aria-hidden="true" className="shrink-0 text-brand-text" />
        <h2 id="home-mail-back-title" className="font-display text-[18px] font-bold text-ink">
          {M.cardTitle}
        </h2>
      </div>
      <p className="font-body text-[14px] text-ink-muted">
        {[back.length ? M.cardIntro(back.length) : '', answering ? M.answering(answering) : ''].filter(Boolean).join(' ')}
      </p>
      <ul className="flex flex-col">
        {back.map((th, i) => {
          const summary = summaries[th.threadId];
          return (
            <li key={th.threadId} className={`flex flex-col gap-[var(--space-2)] py-[var(--space-3)] ${i === back.length - 1 ? '' : 'border-b border-line'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-3)]">
                <p className="font-display text-[15px] font-semibold text-ink">{th.clientName}</p>
                <p className="font-body text-[13px] text-ink-muted">{M.replies(th.replies)}</p>
              </div>
              <p className="font-body text-[14px] text-ink">{M.reasons[th.reason ?? 'limit']}</p>
              {summary === 'loading' && <p role="status" className="font-body text-[13px] text-ink-muted">{M.summaryLoading}</p>}
              {summary === 'failed' && <p role="status" className="font-body text-[13px] text-ink-muted">{M.summaryFailed}</p>}
              {typeof summary === 'object' && (
                <dl className="flex flex-col gap-[var(--space-1)] rounded-field bg-surface p-[var(--space-3)] font-body text-[14px] leading-[1.7]">
                  {summary.said && (
                    <div>
                      <dt className="text-[13px] text-ink-muted">{M.said}</dt>
                      <dd className="text-ink">{summary.said}</dd>
                    </div>
                  )}
                  {summary.wants && (
                    <div>
                      <dt className="text-[13px] text-ink-muted">{M.wants}</dt>
                      <dd className="text-ink">{summary.wants}</dd>
                    </div>
                  )}
                </dl>
              )}
              <div className="flex flex-wrap gap-[var(--space-2)]">
                {!summary && (
                  <button type="button" className={`${pill} border border-line text-ink hover:bg-surface`} onClick={() => void summarize(th.threadId)}>
                    {M.summary}
                  </button>
                )}
                <a
                  className={`${pill} border border-line text-ink hover:bg-surface`}
                  href={`https://mail.google.com/mail/#all/${encodeURIComponent(th.threadId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {M.openGmail}
                </a>
                <button type="button" className={`${pill} bg-sidebar text-on-dark hover:bg-[color-mix(in_srgb,var(--sidebar)_85%,var(--on-dark))]`} onClick={() => void mailAuto.close(th.threadId)}>
                  {M.done}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
