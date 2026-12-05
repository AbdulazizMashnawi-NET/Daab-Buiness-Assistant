// A mail Dauob read, shown as its sender wrote it: a card in the chat (Figma «Action card · email
// draft») that opens it in a window (Figma «Modal», phone «Sheet»). The text comes from the server
// straight to this screen: the model never writes it, and the chat keeps only the message's id.
import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { useLanguage } from '../../context/LanguageContext';
import { openMail, type OpenedMail } from '../../services/dauobGoogleTools';
import { mailFacts } from '../../services/mailFacts';
import { meetingFacts, slotLabel } from '../../services/meetingModel';
import type { ShownMail } from '../../services/googleToolsProtocol';
import { Button } from '../../ui';
import { BandsLoader } from '../../ui/BandsLoader';
import { formatDayMonth, formatMoney, formatTime, moneyDir } from '../../utils/format';

export type MailState = OpenedMail | 'loading' | undefined;
/** What the window's buttons make from a mail. */
export type MailCreate = 'contract' | 'invoice' | 'all';

/** The mails opened on this screen, kept in memory only and dropped with the account. */
export function useMails(ownerKey: string | null, excluded: string[] | undefined) {
  const [mails, setMails] = useState<{ owner: string | null; byId: Record<string, MailState> }>({ owner: ownerKey, byId: {} });
  const cache = useRef(mails);
  cache.current = mails.owner === ownerKey ? mails : { owner: ownerKey, byId: {} };

  const load = useCallback(
    async (id: string): Promise<OpenedMail> => {
      const known = cache.current.byId[id];
      if (typeof known === 'object' && 'mail' in known) return known;
      const put = (state: MailState) =>
        setMails((m) => ({ owner: ownerKey, byId: { ...(m.owner === ownerKey ? m.byId : {}), [id]: state } }));
      put('loading');
      const opened = await openMail(id, { excluded });
      put(opened);
      return opened;
    },
    [ownerKey, excluded],
  );

  return { get: (id: string): MailState => cache.current.byId[id], load };
}

const senderOf = (mail: ShownMail) => mail.from.name || mail.from.email;

function useWhen() {
  const { lang } = useLanguage();
  return (iso: string) => (iso ? `${formatDayMonth(iso.slice(0, 10), lang)} · ${formatTime(iso, lang)}` : '');
}

export function MailCard({ state, onOpen, onSchedule }: {
  state: MailState;
  onOpen: () => void;
  /** «Schedule»; absent when this account has no calendar to add to. */
  onSchedule?: (mail: ShownMail) => void;
}) {
  const { lang, t } = useLanguage();
  const M = t.dauob.mail;
  const when = useWhen();
  const mail = typeof state === 'object' && 'mail' in state ? state.mail : undefined;
  // Worked out here from the mail as written: the model offers nothing after reading it.
  const meeting = mail && onSchedule ? meetingFacts(mail) : undefined;
  return (
    <div className="flex flex-col gap-[10px] rounded-[14px] bg-surface p-[var(--space-3)] min-[600px]:rounded-[16px] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-4)]">
      <p className="font-body text-[13px] font-medium text-ink-muted">
        {mail ? M.from(senderOf(mail)) : M.fromYourMail}
        {mail?.date && ` · ${when(mail.date)}`}
      </p>
      {mail && (
        <>
          <p className="font-display text-[15px] font-semibold text-ink"><bdi>{mail.subject || M.noSubject}</bdi></p>
          <p dir="auto" className="line-clamp-2 break-words font-body text-[14px] leading-[1.75] text-ink">{mail.text}</p>
        </>
      )}
      {meeting?.asks && (
        <p className="font-body text-[14px] font-medium leading-[1.75] text-ink">
          {meeting.date && meeting.time ? t.dauob.meeting.asks(slotLabel({ date: meeting.date, time: meeting.time }, lang)) : t.dauob.meeting.asksOpen}
        </p>
      )}
      <div className="flex flex-wrap gap-[var(--space-2)]">
        {meeting?.asks && <Button onClick={() => onSchedule!(mail!)}>{t.dauob.meeting.button}</Button>}
        <Button variant="secondary" onClick={onOpen}>
          {M.open}
        </Button>
      </div>
    </div>
  );
}

/** What the app itself found in the mail; only what is there is listed. */
function MailDetails({ mail }: { mail: ShownMail }) {
  const { lang, t } = useLanguage();
  const F = t.dauob.mail.facts;
  const facts = mailFacts(mail);
  const rows: [string, ReactNode][] = [];
  if (facts.phone) rows.push([F.phone, <bdi dir="ltr">{facts.phone}</bdi>]);
  if (facts.want) rows.push([F.want, <bdi>{facts.want}</bdi>]);
  if (facts.amount !== undefined) rows.push([F.amount, <span dir={moneyDir(lang)}>{formatMoney(facts.amount, 'SAR', lang, t.dashboard.currency)}</span>]);
  if (facts.duration) rows.push([F.duration, <bdi>{facts.duration.text}</bdi>]);
  if (facts.date) rows.push([F.date, <bdi>{facts.date}</bdi>]);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="dauob-mail-facts" className="flex flex-col gap-[var(--space-2)] rounded-field bg-surface p-[var(--space-3)]">
      <h3 id="dauob-mail-facts" className="font-display text-[13px] font-semibold text-ink">{F.title}</h3>
      <dl className="flex flex-col gap-[var(--space-1)]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-[var(--space-3)] font-body text-[14px] leading-[1.75]">
            <dt className="w-[96px] shrink-0 text-ink-muted">{label}</dt>
            <dd className="min-w-0 flex-1 break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function MailDialog({ id, state, onLoad, onClose, onCreate, onFollowUp, onSchedule, busy }: {
  /** The mail on screen; null when the window is closed. */
  id: string | null;
  state: MailState;
  onLoad: (id: string) => void;
  onClose: () => void;
  onCreate: (what: MailCreate, id: string, mail: ShownMail) => void;
  /** «Reply and follow up»; absent when this account's Gmail cannot send. */
  onFollowUp?: (id: string, mail: ShownMail) => void;
  /** «Schedule»; absent when this account has no calendar to add to. */
  onSchedule?: (id: string, mail: ShownMail) => void;
  /** A draft is being written: no second one until it is done. */
  busy?: boolean;
}) {
  const { t } = useLanguage();
  const M = t.dauob.mail;
  const when = useWhen();
  // The window keeps its words while it animates away.
  const last = useRef<MailState>(undefined);
  if (id) last.current = state;
  const shown = id ? state : last.current;
  const mail = typeof shown === 'object' && 'mail' in shown ? shown.mail : undefined;
  const error = typeof shown === 'object' && 'error' in shown ? shown.error : undefined;

  useEffect(() => {
    if (id && state === undefined) onLoad(id);
  }, [id, state, onLoad]);

  return (
    <ResponsiveModal open={id !== null} onClose={onClose} titleId="dauob-mail-title" title={mail ? mail.subject || M.noSubject : M.title} closeAriaLabel={t.privacyModal.closeAria} sheet maxWidthClass="max-w-[560px]">
      {mail ? (
        <div className="flex flex-col gap-[14px]">
          <div className="flex items-center gap-[var(--space-3)] border-b border-line pb-[14px]">
            <span aria-hidden="true" className="flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface font-display text-[17px] font-bold text-ink">
              {[...senderOf(mail)][0]?.toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words font-display text-[15px] font-semibold text-ink"><bdi>{senderOf(mail)}</bdi></p>
              {mail.from.email && (
                <p className="break-all font-body text-[13px] leading-[1.7] text-ink-muted">
                  <bdi dir="ltr">{mail.from.email}</bdi>
                </p>
              )}
              {mail.date && <p className="font-body text-[13px] leading-[1.7] text-ink-muted">{when(mail.date)}</p>}
            </div>
          </div>
          <p dir="auto" className="whitespace-pre-wrap break-words font-body text-[length:var(--text-size-body)] leading-[1.75] text-ink [unicode-bidi:plaintext]">{mail.text || M.empty}</p>
          {mail.cut && <p className="font-body text-[13px] text-ink-muted">{M.cut}</p>}
          <MailDetails mail={mail} />
          <p className="font-body text-[13px] text-ink-muted">{M.note}</p>
          <div className="flex flex-col gap-[var(--space-2)]">
            <Button fullWidth disabled={busy} onClick={() => onCreate('contract', id ?? '', mail)}>{M.contract}</Button>
            <div className="grid grid-cols-2 gap-[var(--space-2)]">
              <Button variant="secondary" fullWidth onClick={() => onCreate('invoice', id ?? '', mail)}>{M.invoice}</Button>
              <Button variant="secondary" fullWidth disabled={busy} onClick={() => onCreate('all', id ?? '', mail)}>{M.all}</Button>
            </div>
            {onSchedule && (
              <Button variant="secondary" fullWidth onClick={() => onSchedule(id ?? '', mail)}>{t.dauob.meeting.button}</Button>
            )}
            {onFollowUp && mail.from.email && (
              <Button variant="secondary" fullWidth onClick={() => onFollowUp(id ?? '', mail)}>{t.dauob.followUp.button}</Button>
            )}
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-[var(--space-3)]">
          <p role="alert" className="font-body text-[14px] leading-[1.75] text-ink">{M.errors[error]}</p>
          {error === 'failed' && id && (
            <Button variant="secondary" onClick={() => onLoad(id)}>
              <RotateCcw size={16} aria-hidden="true" />
              {t.dauob.reply.retry}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex justify-center py-[var(--space-6)]">
          <BandsLoader size={24} />
          <span className="sr-only">{M.loading}</span>
        </div>
      )}
    </ResponsiveModal>
  );
}
