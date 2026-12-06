// «Reply and follow up»: the one approval card (the answer, the three follow-ups and the two fixed
// texts), and what became of each followed conversation. The server sends; this screen only asks.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { isExcluded } from '../../services/dauobInbox';
import { CHASE_DAYS, DAY, fixedText, isActive, MAX_CLIENT_REPLIES, textLang } from '../../services/followUpModel';
import { FOLLOW_UP_LIMITS, type FollowUpView } from '../../services/followUpProtocol';
import { listFollowUps, draftFollowUp, replyFollowUp, setFollowUpAuto, setFollowUpMode, startFollowUp, stopFollowUp, type FollowUpError } from '../../services/followUps';
import type { TaskInput } from '../../types/task';
import { Button, Switch } from '../../ui';
import { formatDayMonth, formatTime } from '../../utils/format';
import { isoDay } from '../home/homeModel';

const REFRESH_MS = 2 * 60_000;

export interface FollowUpDraft {
  /** The mail being answered. */
  mailId: string;
  to: string;
  clientName: string;
  subject: string;
  body: string;
  chases: string[];
  status: 'pending' | 'sent' | 'dismissed';
  followId?: string;
  /** Dauob answers and writes the follow-ups by itself; on unless he switches it off. */
  auto?: boolean;
}

/** The account's followed conversations, asked for again while the screen is open. */
export function useFollowUps(ownerKey: string | null, excluded: string[] | undefined, onPerson: (found: FollowUpView) => void) {
  const signedIn = Boolean(ownerKey) && ownerKey !== 'guest';
  const [state, setState] = useState<{ owner: string | null; list?: FollowUpView[]; failed?: boolean }>({ owner: ownerKey });
  const current = state.owner === ownerKey ? state : { owner: ownerKey };
  const latest = useRef({ ownerKey, excluded, onPerson });
  latest.current = { ownerKey, excluded, onPerson };

  const put = useCallback((found: FollowUpView) => {
    setState((s) => {
      const rest = (s.list ?? []).filter((f) => f.id !== found.id);
      return { owner: s.owner, list: [found, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    });
  }, []);

  const refresh = useCallback(async () => {
    const owner = latest.current.ownerKey;
    const list = await listFollowUps();
    if (latest.current.ownerKey !== owner) return;
    setState((s) => (list ? { owner, list } : { owner, list: s.owner === owner ? s.list : undefined, failed: true }));
    for (const found of list ?? []) {
      // A contact excluded after the approval: nothing more is read or sent.
      if (isActive(found) && isExcluded(latest.current.excluded, 'gmail', found.to)) {
        const stopped = await stopFollowUp(found.id);
        if ('followUp' in stopped) put(stopped.followUp);
      } else if (found.personBy && isActive(found)) latest.current.onPerson(found);
    }
  }, [put]);

  useEffect(() => {
    if (!signedIn) return;
    void refresh();
    const again = () => document.visibilityState === 'visible' && void refresh();
    const timer = window.setInterval(again, REFRESH_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [signedIn, ownerKey, refresh]);

  // A contact excluded while the app is open stops being followed at once.
  const excludedKey = (excluded ?? []).join('|');
  const firstExcluded = useRef(excludedKey);
  useEffect(() => {
    if (!signedIn || firstExcluded.current === excludedKey) return;
    firstExcluded.current = excludedKey;
    void refresh();
  }, [signedIn, excludedKey, refresh]);

  return { list: current.list, failed: current.failed, refresh, put };
}

const marker = (ownerKey: string) => `daab.followups.tasked.${ownerKey}`;

/** The task for a promised answer, once on this device however often the list is read. */
export function personTask(ownerKey: string | null, found: FollowUpView, title: string): TaskInput | null {
  if (!ownerKey || !found.personBy) return null;
  try {
    const done = JSON.parse(localStorage.getItem(marker(ownerKey)) ?? '[]') as string[];
    if (done.includes(found.id)) return null;
    localStorage.setItem(marker(ownerKey), JSON.stringify([...done, found.id].slice(-200)));
  } catch {
    return null;
  }
  return { title, priority: 'high', dueDate: found.personBy, dueTime: null, category: 'work' };
}

const field = 'daab-focus-ring rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[14px] text-ink';
const area = `${field} py-[var(--space-3)] leading-[1.75]`;
const label = 'flex flex-col gap-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted';
const shell = 'flex flex-col gap-[10px] rounded-[14px] bg-surface p-[var(--space-3)] min-[600px]:rounded-[16px] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-4)]';

export function FollowUpDraftCard({ draft, ownerName, onChange, onSent }: {
  draft: FollowUpDraft;
  ownerName: string;
  onChange: (patch: Partial<FollowUpDraft>) => void;
  onSent: (found: FollowUpView) => void;
}) {
  const { t } = useLanguage();
  const F = t.dauob.followUp;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<FollowUpError | 'needName' | 'needFields'>();
  const busy = useRef(false);
  const lang = textLang(draft.body || draft.chases[0] || '');
  const auto = draft.auto !== false;

  if (draft.status !== 'pending') {
    return (
      <div className={shell}>
        <span className="self-start rounded-pill bg-line px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium text-ink">{F.dismissed}</span>
        <p className="font-body text-[13px] text-ink-muted"><bdi>{F.to(draft.clientName)}</bdi></p>
      </div>
    );
  }

  const chaseFields = draft.chases.map((chase, i) => (
    <label key={i} className={label}>
      {F.chase(i + 1, CHASE_DAYS[i])}
      <textarea dir="auto" rows={2} maxLength={FOLLOW_UP_LIMITS.body} value={chase} onChange={(e) => onChange({ chases: draft.chases.map((c, j) => (j === i ? e.target.value : c)) })} className={area} />
    </label>
  ));

  const approve = async () => {
    if (busy.current) return;
    if (!ownerName) return setError('needName');
    if (!draft.to.trim() || !draft.body.trim() || draft.chases.some((c) => !c.trim())) return setError('needFields');
    busy.current = true;
    setSending(true);
    setError(undefined);
    const result = await startFollowUp({ to: draft.to.trim(), clientName: draft.clientName, ownerName, subject: draft.subject, body: draft.body, chases: draft.chases, auto, replyTo: draft.mailId });
    busy.current = false;
    setSending(false);
    if ('error' in result) return setError(result.error);
    onSent(result.followUp);
  };

  return (
    <div className={`daab-breathe ${shell}`}>
      <span className="self-start rounded-pill bg-tint px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium text-on-tint">{t.dauob.card.awaiting}</span>
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">{F.title}</p>
      <p dir="auto" className="break-words font-body text-[13px] text-ink-muted">{draft.subject}</p>
      <fieldset disabled={sending} className="flex min-w-0 flex-col gap-[var(--space-3)]">
        <label className={label}>
          {F.address}
          <input type="email" dir="ltr" value={draft.to} onChange={(e) => onChange({ to: e.target.value })} className={`${field} min-h-[var(--size-control)]`} />
        </label>
        <label className={label}>
          {F.message}
          <textarea dir="auto" rows={4} maxLength={FOLLOW_UP_LIMITS.body} placeholder={F.messagePlaceholder} value={draft.body} onChange={(e) => onChange({ body: e.target.value })} className={area} />
        </label>
        <div className="flex flex-col gap-[var(--space-2)] rounded-field bg-surface p-[var(--space-3)] max-[599px]:bg-surface-raised">
          <Switch checked={auto} onChange={(next) => onChange({ auto: next })} label={<span className="font-body text-[14px] font-medium text-ink">{F.autoSwitch}</span>} />
          {auto && (
            <>
              <p className="font-body text-[13px] leading-[1.75] text-ink">{F.autoCan}</p>
              <p className="font-body text-[13px] leading-[1.75] text-ink-muted">{F.autoOwner}</p>
            </>
          )}
        </div>
        {auto ? (
          <details className="flex flex-col gap-[var(--space-3)]">
            <summary className="daab-focus-ring flex min-h-[var(--size-control)] cursor-pointer items-center rounded-field font-body text-[13px] font-medium text-ink-muted">{F.fallbackTitle}</summary>
            <div className="flex flex-col gap-[var(--space-3)]">{chaseFields}</div>
          </details>
        ) : (
          chaseFields
        )}
      </fieldset>
      <section className="flex flex-col gap-[var(--space-2)] rounded-field bg-surface p-[var(--space-3)] max-[599px]:bg-surface-raised">
        <h3 className="font-display text-[13px] font-semibold text-ink">{F.autoTitle}</h3>
        {(['ack', 'human'] as const).map((kind) => (
          <div key={kind} className="flex flex-col gap-[2px]">
            <p className="font-body text-[12px] text-ink-muted">{kind === 'ack' ? F.autoAck : F.autoHuman}</p>
            <p dir="auto" className="whitespace-pre-wrap break-words font-body text-[13px] leading-[1.75] text-ink">{fixedText(kind, ownerName || '…', lang)}</p>
          </div>
        ))}
      </section>
      <p className="font-body text-[12px] leading-[1.75] text-ink-muted">{F.terms(MAX_CLIENT_REPLIES)}</p>
      {error && <p role="alert" className="font-body text-[13px] text-danger">{error === 'needName' ? F.needName : error === 'needFields' ? F.needFields : F.errors[error]}</p>}
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <Button onClick={() => void approve()} disabled={sending} className="max-[599px]:flex-1">{sending ? F.sending : F.approve}</Button>
        <Button variant="secondary" disabled={sending} onClick={() => onChange({ status: 'dismissed' })}>{t.dauob.card.dismiss}</Button>
      </div>
    </div>
  );
}

/** One followed conversation: where it stands, and what the owner can do about it. */
export function FollowUpStatus({ found, onChanged, onOpenReply }: { found: FollowUpView; onChanged: (found: FollowUpView) => void; onOpenReply: (mailId: string) => void }) {
  const { lang, t } = useLanguage();
  const F = t.dauob.followUp;
  const [text, setText] = useState('');
  const [details, setDetails] = useState('');
  const [drafted, setDrafted] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<FollowUpError>();
  const active = isActive(found);
  const date = (iso: string) => formatDayMonth(iso, lang);

  const run = async (ask: () => ReturnType<typeof stopFollowUp>) => {
    setWorking(true);
    setError(undefined);
    const result = await ask();
    setWorking(false);
    if ('error' in result) return setError(result.error);
    setText('');
    setDetails('');
    setDrafted(false);
    onChanged(result.followUp);
  };

  const draft = async () => {
    setDrafting(true);
    setError(undefined);
    setDraftError(undefined);
    const result = await draftFollowUp(found.id, details);
    setDrafting(false);
    if ('error' in result) {
      if (result.error === 'refused') return setDraftError(F.draftFailed);
      if (result.error === 'limit') return setDraftError(F.draftLimit);
      return setError(result.error);
    }
    setText(result.draft);
    setDrafted(true);
  };
  const busy = working || drafting;

  const line =
    found.status === 'yourTurn' ? (found.tookOver ? F.tookOver : F.yourTurn)
    : found.status !== 'waiting' ? F.ended[found.reason ?? 'owner']
    : found.chased < CHASE_DAYS.length ? F.waiting(date(isoDay(new Date(Date.parse(found.since) + CHASE_DAYS[found.chased] * DAY))))
    : F.waitingLast;

  return (
    <div className={shell}>
      <p className="font-display text-[15px] font-semibold text-ink"><bdi>{F.to(found.clientName)}</bdi></p>
      <p dir="auto" className="break-words font-body text-[13px] text-ink-muted">{found.subject}</p>
      <p role="status" className={`self-start rounded-field px-[var(--space-2)] py-[2px] font-body text-[13px] ${found.status === 'yourTurn' ? 'bg-tint text-on-tint' : found.status === 'failed' ? 'bg-danger-bg text-danger' : 'bg-line text-ink'}`}>{line}</p>
      {found.status === 'yourTurn' && found.needs && found.needs !== 'person' && <p className="font-body text-[13px] leading-[1.75] text-ink">{F.needs[found.needs]}</p>}
      {active && found.personBy && <p className="font-body text-[13px] text-ink">{F.person(date(found.personBy))}</p>}
      {active && <Switch checked={Boolean(found.auto)} disabled={working} onChange={(next) => void run(() => setFollowUpAuto(found.id, next))} label={<span className="font-body text-[14px] text-ink">{F.autoSwitch}</span>} />}
      {found.replyId && (
        <Button variant="secondary" className="self-start" onClick={() => onOpenReply(found.replyId!)}>{F.openReply}</Button>
      )}
      {found.status === 'yourTurn' && !found.tookOver && (
        <>
          <label className={label}>
            {F.details}
            <textarea dir="auto" rows={2} maxLength={1000} value={details} disabled={busy} onChange={(e) => setDetails(e.target.value)} className={area} />
          </label>
          <Button variant="secondary" className="self-start" disabled={busy || !details.trim()} onClick={() => void draft()}>{drafting ? F.drafting : F.draft}</Button>
          <label className={label}>
            {F.reply}
            <textarea dir="auto" rows={3} maxLength={FOLLOW_UP_LIMITS.body} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} className={area} />
          </label>
          {draftError && <p role="alert" className="font-body text-[13px] text-danger">{draftError}</p>}
          {drafted && <p className="font-body text-[13px] text-ink-muted">{F.draftNote}</p>}
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Button disabled={busy || !text.trim()} onClick={() => void run(() => replyFollowUp(found.id, text))}>{working ? F.sending : F.sendReply}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => setFollowUpMode(found.id, 'owner'))}>{F.takeOver}</Button>
          </div>
        </>
      )}
      {found.status === 'yourTurn' && found.tookOver && (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={() => void run(() => setFollowUpMode(found.id, 'dauob'))}>{F.handBack}</Button>
      )}
      {error && <p role="alert" className="font-body text-[13px] text-danger">{F.errors[error]}</p>}
      {found.log && found.log.length > 0 && (
        <details>
          <summary className="daab-focus-ring flex min-h-[var(--size-control)] cursor-pointer items-center rounded-field font-body text-[13px] font-medium text-ink-muted">{F.logTitle}</summary>
          <ol className="flex flex-col gap-[var(--space-2)]">
            {[...found.log].reverse().map((entry, i) => (
              <li key={`${entry.at}-${i}`} className="flex flex-col gap-[2px] border-b border-line pb-[var(--space-2)] last:border-b-0">
                <p className="font-body text-[12px] text-ink-muted">{F.logKinds[entry.kind]} · {formatDayMonth(entry.at.slice(0, 10), lang)} {formatTime(entry.at, lang)}</p>
                {entry.text && <p dir="auto" className="whitespace-pre-wrap break-words font-body text-[13px] leading-[1.75] text-ink">{entry.text}</p>}
                {entry.why && entry.why !== 'person' && <p className="font-body text-[13px] text-ink">{F.needs[entry.why]}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {active && (
        <button type="button" disabled={working} onClick={() => void run(() => stopFollowUp(found.id))} className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center self-start rounded-pill px-[var(--space-3)] font-body text-[14px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] disabled:opacity-50">
          {F.stop}
        </button>
      )}
    </div>
  );
}

/** Every followed conversation, whatever became of the chat it was approved in. */
export function FollowUpList({ list, failed, onRetry, onChanged, onOpenReply }: {
  list?: FollowUpView[];
  failed?: boolean;
  onRetry: () => void;
  onChanged: (found: FollowUpView) => void;
  onOpenReply: (mailId: string) => void;
}) {
  const { t } = useLanguage();
  const F = t.dauob.followUp;
  return (
    <div className="flex max-h-[65dvh] flex-col gap-[var(--space-3)] overflow-y-auto">
      {failed && (
        <div className="flex flex-wrap items-center gap-[var(--space-3)]">
          <p role="alert" className="font-body text-[14px] text-ink">{F.listFailed}</p>
          <Button variant="secondary" onClick={onRetry}>{t.dauob.reply.retry}</Button>
        </div>
      )}
      {list?.length ? list.map((found) => <FollowUpStatus key={found.id} found={found} onChanged={onChanged} onOpenReply={onOpenReply} />)
        : !failed && <p className="font-body text-[14px] text-ink-muted">{list ? F.listEmpty : F.loading}</p>}
    </div>
  );
}
