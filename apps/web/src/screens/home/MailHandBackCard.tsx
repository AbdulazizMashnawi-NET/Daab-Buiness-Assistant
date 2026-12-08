// «محادثات رجعت لك» on Home: the client mail conversations Dauob answered by itself and then handed
// back (after its reply limit, or at once for price, payment, signing and the like). The summary is
// built when the owner asks, from the conversation as it is in Gmail; the server keeps none of it.
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import type { MailThreadView } from '../../services/mailAutoReplyModel';
import type { MailThreadSummary } from '../../services/mailAutoReplyProtocol';
import { draftMailAnswer, sendMailAnswer, summarizeMailThread } from '../../services/mailAutoReply';
import { IconDauob } from '../../ui';

const pill = 'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center rounded-pill px-[var(--space-4)] font-body text-[14px] font-medium';

const field = 'daab-focus-ring w-full rounded-field border border-line bg-surface-raised p-[var(--space-3)] font-body text-[14px] leading-[1.7] text-ink';

/**
 * «رد عبر دؤوب»: he says what he means in his own words; Dauob words it as a proper message, he reads
 * and edits it, and only his «Send» sends it. Dauob then carries on the conversation.
 */
function AnswerThroughDauob({ threadId, onSent, onCancel }: { threadId: string; onSent: () => void; onCancel: () => void }) {
  const { t } = useLanguage();
  const M = t.mailAuto;
  const [intent, setIntent] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<'wording' | 'sending' | null>(null);
  const [error, setError] = useState('');

  const word = async () => {
    setBusy('wording');
    setError('');
    const made = await draftMailAnswer(threadId, intent.trim());
    setBusy(null);
    if ('draft' in made) setDraft(made.draft);
    else setError(M.draftFailed);
  };
  const send = async () => {
    if (!draft?.trim()) return;
    setBusy('sending');
    setError('');
    const sent = await sendMailAnswer(threadId, draft.trim());
    setBusy(null);
    if (sent === true) onSent();
    else setError(M.sendFailed);
  };

  return (
    <div className="flex flex-col gap-[var(--space-2)] rounded-field bg-surface p-[var(--space-3)]">
      {draft === null ? (
        <>
          <label htmlFor={`intent-${threadId}`} className="font-body text-[13px] font-medium text-ink">{M.intentLabel}</label>
          <textarea id={`intent-${threadId}`} dir="auto" rows={3} maxLength={1000} placeholder={M.intentPlaceholder} value={intent} onChange={(e) => setIntent(e.target.value)} className={field} />
        </>
      ) : (
        <>
          <label htmlFor={`draft-${threadId}`} className="font-body text-[13px] font-medium text-ink">{M.draftLabel}</label>
          <textarea id={`draft-${threadId}`} dir="auto" rows={5} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} className={field} />
          <p className="font-body text-[13px] text-ink-muted">{M.draftNote}</p>
        </>
      )}
      {busy && <p role="status" className="font-body text-[13px] text-ink-muted">{busy === 'wording' ? M.wording : M.sending}</p>}
      {error && <p role="alert" className="font-body text-[13px] text-danger">{error}</p>}
      <div className="flex flex-wrap gap-[var(--space-2)]">
        {draft === null ? (
          <button type="button" disabled={!intent.trim() || busy !== null} className={`${pill} bg-sidebar text-on-dark disabled:opacity-60`} onClick={() => void word()}>
            {M.word}
          </button>
        ) : (
          <button type="button" disabled={!draft.trim() || busy !== null} className={`${pill} bg-sidebar text-on-dark disabled:opacity-60`} onClick={() => void send()}>
            {M.send}
          </button>
        )}
        <button type="button" disabled={busy !== null} className={`${pill} border border-line text-ink hover:bg-surface-raised`} onClick={draft === null ? onCancel : () => setDraft(null)}>
          {M.cancel}
        </button>
      </div>
    </div>
  );
}

/** Handed back or stopped, newest first: what the owner has to pick up. */
export const handedBack = (threads: MailThreadView[]) => threads.filter((t) => t.status === 'handedBack' || t.status === 'stopped');

export function MailHandBackCard({ mailAuto }: { mailAuto: MailAutoHook }) {
  const { t, lang } = useLanguage();
  const M = t.mailAuto;
  const [summaries, setSummaries] = useState<Record<string, MailThreadSummary | 'loading' | 'failed'>>({});
  const [replyingTo, setAnswering] = useState<string | null>(null);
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
              {replyingTo === th.threadId && th.status !== 'stopped' && (
                <AnswerThroughDauob
                  threadId={th.threadId}
                  onCancel={() => setAnswering(null)}
                  onSent={() => {
                    setAnswering(null);
                    void mailAuto.reload();
                  }}
                />
              )}
              <div className="flex flex-wrap gap-[var(--space-2)]">
                {th.status !== 'stopped' && replyingTo !== th.threadId && (
                  <button type="button" className={`${pill} bg-sidebar text-on-dark hover:bg-[color-mix(in_srgb,var(--sidebar)_85%,var(--on-dark))]`} onClick={() => setAnswering(th.threadId)}>
                    {M.reply}
                  </button>
                )}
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
                <button type="button" className={`${pill} border border-line text-ink hover:bg-surface`} onClick={() => void mailAuto.close(th.threadId)}>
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
