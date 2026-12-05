// An appointment waiting for the owner (Figma «Action card · email draft»): the day and hour, what
// clashes with them in his calendar, and the reply that would go with it. Nothing is written or sent
// until he approves, and approving asks once more because a sent mail cannot be taken back.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useLanguage } from '../../context/LanguageContext';
import { identityLine } from '../../services/dauobExternal';
import type { SlotsFound } from '../../services/googleToolsProtocol';
import { dayLabel, hourLabel, isDate, isTentative, isTime, MEETING_LIMITS, replyText, riyadhSlot, slotLabel, withTime, type MeetingDraft } from '../../services/meetingModel';
import { bookMeeting, checkSlots, meetingAnswer, type MeetingError } from '../../services/meetings';
import { Button, Checkbox, Chip } from '../../ui';
import type { MailState } from './MailView';

const field = 'daab-focus-ring min-h-[var(--size-control)] min-w-0 rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[14px] text-ink';
const label = 'flex min-w-0 flex-col gap-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted';
const shell = 'flex min-w-0 flex-col gap-[10px] rounded-[14px] bg-surface p-[var(--space-3)] min-[600px]:rounded-[16px] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-4)]';
const note = 'font-body text-[13px] leading-[1.75] text-ink-muted';

type Check = { key: string; found?: SlotsFound; error?: MeetingError };

export function MeetingCard({ cardId, draft, mailState, onLoadMail, ownerName, excluded, onChange, onAnswer }: {
  cardId: string;
  draft: MeetingDraft;
  /** The mail it came from, as far as it is read: whose address the owner is shown. */
  mailState: MailState;
  onLoadMail: (id: string) => void;
  ownerName: string;
  excluded?: string[];
  onChange: (patch: Partial<MeetingDraft>) => void;
  /** The client answered: the mail's id. */
  onAnswer: (mailId: string) => void;
}) {
  const { lang, t } = useLanguage();
  const M = t.dauob.meeting;
  const [check, setCheck] = useState<Check>();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<MeetingError | 'needName' | 'needFields'>();
  const [noAnswer, setNoAnswer] = useState(false);
  const busy = useRef(false);

  const pending = draft.status === 'pending';
  const set = isDate(draft.date) && isTime(draft.time);
  const when = set ? slotLabel(draft, lang) : '';
  const eventId = draft.previous?.eventId;
  const key = pending && set ? `${draft.date} ${draft.time} ${draft.minutes}` : '';
  const checked = check?.key === key ? check : undefined;
  const clashes = checked?.found?.clashes ?? [];
  const reply = replyText(draft);
  const sends = Boolean(draft.mailId) && draft.sendReply;
  const address = typeof mailState === 'object' && 'mail' in mailState ? mailState.mail.from.email : '';
  const mailError = typeof mailState === 'object' && 'error' in mailState ? mailState.error : undefined;

  const load = useRef(onLoadMail);
  load.current = onLoadMail;
  // Once per mail, while its card waits for approval.
  useEffect(() => {
    if (pending && draft.mailId) load.current(draft.mailId);
  }, [pending, draft.mailId]);

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void checkSlots({ date: draft.date, time: draft.time, minutes: draft.minutes, eventId }).then((found) => {
        if (current) setCheck('error' in found ? { key, error: found.error } : { key, found });
      });
    }, 400);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [key, eventId]);

  const book = async () => {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setError(undefined);
    const result = await bookMeeting({
      cardId,
      mailId: draft.mailId,
      eventId: eventId ?? undefined,
      title: draft.title.trim(),
      date: draft.date,
      time: draft.time,
      minutes: draft.minutes,
      tentative: isTentative(draft),
      // A reply that did not go is retried on an appointment already in the calendar.
      anyway: draft.status === 'booked' || clashes.length > 0,
      ...(sends ? { reply: reply.trim(), ownerName, lang: draft.lang } : {}),
      excluded,
    });
    busy.current = false;
    setWorking(false);
    if ('error' in result) return setError(result.error);
    if ('busy' in result) return setCheck({ key, found: result.busy });
    onChange({ status: 'booked', eventId: result.eventId, replyState: result.reply, sentId: result.sentId });
  };

  const ask = () => {
    if (!set || !draft.title.trim() || (sends && !reply.trim())) return setError('needFields');
    if (sends && !ownerName) return setError('needName');
    setError(undefined);
    setConfirming(true);
  };

  const awaiting = draft.status === 'booked' && draft.replyState === 'sent' && Boolean(draft.sentId) && !draft.answered;
  const look = useCallback(async () => {
    if (!draft.mailId || !draft.sentId || busy.current) return;
    busy.current = true;
    setWorking(true);
    setError(undefined);
    const found = await meetingAnswer({ mailId: draft.mailId, sentId: draft.sentId, excluded });
    busy.current = false;
    setWorking(false);
    if ('error' in found) return setError(found.error);
    setNoAnswer(!found.answer);
    if (found.answer) onAnswer(found.answer);
  }, [draft.mailId, draft.sentId, excluded, onAnswer]);

  const errorText = error && <p role="alert" className="font-body text-[13px] text-danger">{M.errors[error]}</p>;
  const pill = (text: string, tone: string) => <span className={`self-start rounded-pill px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium ${tone}`}>{text}</span>;
  const heading = <p dir="auto" className="break-words font-display text-[length:var(--text-size-body)] font-semibold text-ink">{draft.title}</p>;

  if (draft.status === 'dismissed') {
    return (
      <div className={shell}>
        {pill(M.dismissed, 'bg-line text-ink')}
        {heading}
      </div>
    );
  }

  if (draft.status === 'booked') {
    return (
      <div className={`daab-dauob-pulse ${shell}`}>
        {pill(M.booked, 'bg-success-bg text-success')}
        {heading}
        <p className={note}>{when}</p>
        {draft.replyState === 'sent' && <p className={note}>{M.replySent}</p>}
        {draft.replyState === 'unknown' && <p role="alert" className="font-body text-[13px] text-danger">{M.replyUnknown}</p>}
        {draft.replyState === 'failed' && (
          <>
            <p role="alert" className="font-body text-[13px] text-danger">{M.replyFailed}</p>
            <Button variant="secondary" className="self-start" disabled={working} onClick={() => void book()}>{working ? M.working : M.retryReply}</Button>
          </>
        )}
        {awaiting && (
          <>
            {noAnswer && <p role="status" className={note}>{M.noAnswer}</p>}
            <Button variant="secondary" className="self-start" disabled={working} onClick={() => void look()}>{working ? M.working : M.checkAnswer}</Button>
          </>
        )}
        {draft.answered && <p className={note}>{M.answered}</p>}
        {errorText}
      </div>
    );
  }

  const approveText = clashes.length ? M.approveAnyway : sends ? M.approveSend : M.approve;
  return (
    <div className={`daab-breathe ${shell}`}>
      {pill(t.dauob.card.awaiting, 'bg-tint text-on-tint')}
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">{draft.previous ? M.moveTitle : M.title}</p>
      {draft.previous && <p className={note}>{M.previous(slotLabel(draft.previous, lang))}</p>}
      <fieldset disabled={working} className="flex min-w-0 flex-col gap-[var(--space-3)]">
        <label className={label}>
          {M.name}
          <input dir="auto" maxLength={MEETING_LIMITS.title} value={draft.title} onChange={(e) => onChange({ title: e.target.value })} className={field} />
        </label>
        {draft.dates.length > 0 && !draft.date && (
          <div className="flex flex-col gap-[var(--space-2)]">
            <p className={note}>{M.pickDate}</p>
            <div className="flex flex-wrap gap-[var(--space-2)]">
              {draft.dates.map((date) => <Chip key={date} onClick={() => onChange(withTime(draft, { date }))}>{dayLabel(date, lang)}</Chip>)}
            </div>
          </div>
        )}
        {draft.times.length > 0 && !draft.time && (
          <div className="flex flex-col gap-[var(--space-2)]">
            <p className={note}>{M.pickTime}</p>
            <div className="flex flex-wrap gap-[var(--space-2)]">
              {draft.times.map((time) => <Chip key={time} onClick={() => onChange(withTime(draft, { time }))}>{hourLabel(time, lang)}</Chip>)}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-[var(--space-2)] min-[600px]:grid-cols-3">
          <label className={`${label} col-span-2 min-[600px]:col-span-1`}>
            {M.date}
            <input type="date" min={riyadhSlot(Date.now()).date} value={draft.date} onChange={(e) => onChange(withTime(draft, { date: e.target.value }))} className={field} />
          </label>
          <label className={label}>
            {M.time}
            <input type="time" value={draft.time} onChange={(e) => onChange(withTime(draft, { time: e.target.value.slice(0, 5) }))} className={field} />
          </label>
          <label className={label}>
            {M.duration}
            <select value={draft.minutes} onChange={(e) => onChange({ minutes: Number(e.target.value) })} className={field}>
              {MEETING_LIMITS.minutes.map((n) => <option key={n} value={n}>{M.minutes(n)}</option>)}
            </select>
          </label>
        </div>
        <div role="status" className="flex min-w-0 flex-col gap-[var(--space-2)]">
          {!set && <p className={note}>{M.needTime}</p>}
          {set && <p className="font-body text-[13px] font-medium text-ink">{when}</p>}
          {set && !checked && <p className={note}>{M.checking}</p>}
          {checked?.error && <p className="font-body text-[13px] text-danger">{M.errors[checked.error]}</p>}
          {checked?.found && !clashes.length && <p className="font-body text-[13px] text-success">{M.free}</p>}
          {clashes.length > 0 && (
            <>
              <p className="font-body text-[13px] text-danger">{M.busy}</p>
              {clashes.map((c, i) => <p key={i} className={note}><bdi>{c.title || M.untitled}</bdi> · {hourLabel(c.start.slice(11, 16), lang)} – {hourLabel(c.end.slice(11, 16), lang)}</p>)}
              <p className={note}>{checked!.found!.free.length ? M.freeTimes : M.noFree}</p>
              <div className="flex flex-wrap gap-[var(--space-2)]">
                {checked!.found!.free.map((s) => <Chip key={`${s.date} ${s.time}`} onClick={() => onChange(withTime(draft, s))}>{slotLabel(s, lang)}</Chip>)}
              </div>
            </>
          )}
          {Boolean(checked?.found?.allDay.length) && <p className={note}>{M.allDay(checked!.found!.allDay.map((n) => n || M.untitled).join('، '))}</p>}
        </div>
        {draft.mailId && (
          <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
            <Checkbox checked={draft.sendReply} onChange={(e) => onChange({ sendReply: e.target.checked })} label={M.sendReply} />
            {draft.sendReply && (
              <>
                <p className="break-words font-body text-[13px] text-ink-muted">{M.to} <bdi dir="ltr">{address || '…'}</bdi></p>
                {mailError && <p role="alert" className="font-body text-[13px] text-danger">{t.dauob.mail.errors[mailError]}</p>}
                <p dir="auto" className={note}>{identityLine(ownerName || '…', draft.lang)}.</p>
                <textarea aria-label={M.replyLabel} dir="auto" rows={3} maxLength={MEETING_LIMITS.reply} value={reply} onChange={(e) => onChange({ reply: e.target.value })} className={`${field} py-[var(--space-3)] leading-[1.75]`} />
              </>
            )}
          </div>
        )}
      </fieldset>
      <p className="font-body text-[12px] leading-[1.75] text-ink-muted">{isTentative(draft) ? M.tentativeNote : M.ownNote}</p>
      {errorText}
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        {/* Waits for the calendar and, with a reply, for the address it goes to. */}
        <Button onClick={ask} disabled={working || (set && !checked) || (sends && !address)} className="max-[599px]:flex-1">{working ? M.working : approveText}</Button>
        <Button variant="secondary" disabled={working} onClick={() => onChange({ status: 'dismissed' })}>{t.dauob.card.dismiss}</Button>
      </div>
      {confirming && (
        <ConfirmDialog
          open
          title={M.confirmTitle}
          body={[M.confirmAdd(draft.title.trim(), when), clashes.length ? M.confirmAnyway : '', sends ? M.confirmSend(address) : ''].filter(Boolean).join(' ')}
          confirmLabel={M.confirm}
          cancelLabel={t.invoiceForm.issueConfirm.cancel}
          closeAriaLabel={t.invoiceForm.issueConfirm.cancel}
          destructive={false}
          onConfirm={() => {
            setConfirming(false);
            void book();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
