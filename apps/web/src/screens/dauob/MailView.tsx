// A mail Dauob read, shown as its sender wrote it: a card in the chat (Figma «Action card · email
// draft») that opens it in a window (Figma «Modal», phone «Sheet»). The text comes from the server
// straight to this screen: the model never writes it, and the chat keeps only the message's id.
import { Mail, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { useLanguage } from '../../context/LanguageContext';
import { openMail, type OpenedMail } from '../../services/dauobGoogleTools';
import type { ShownMail } from '../../services/googleToolsProtocol';
import { Button } from '../../ui';
import { BandsLoader } from '../../ui/BandsLoader';
import { formatDayMonth, formatTime } from '../../utils/format';

export type MailState = OpenedMail | 'loading' | undefined;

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

export function MailCard({ state, onOpen }: { state: MailState; onOpen: () => void }) {
  const { t } = useLanguage();
  const M = t.dauob.mail;
  const when = useWhen();
  const mail = typeof state === 'object' && 'mail' in state ? state.mail : undefined;
  return (
    <div className="flex flex-col gap-[10px] rounded-card border border-line bg-surface-raised p-[var(--space-4)]">
      <p className="flex flex-wrap items-center gap-[var(--space-2)] font-body text-[13px] font-medium text-ink-muted">
        <Mail size={16} aria-hidden="true" />
        {mail ? <bdi>{senderOf(mail)}</bdi> : M.fromYourMail}
        {mail?.date && <span>· {when(mail.date)}</span>}
      </p>
      {mail && (
        <>
          <p className="font-display text-[15px] font-semibold text-ink"><bdi>{mail.subject || M.noSubject}</bdi></p>
          <p dir="auto" className="line-clamp-2 break-words font-body text-[14px] leading-[1.75] text-ink">{mail.text}</p>
        </>
      )}
      <Button variant="secondary" className="self-start" onClick={onOpen}>
        {M.open}
      </Button>
    </div>
  );
}

export function MailDialog({ id, state, onLoad, onClose, onContract }: {
  /** The mail on screen; null when the window is closed. */
  id: string | null;
  state: MailState;
  onLoad: (id: string) => void;
  onClose: () => void;
  onContract: (id: string, mail: ShownMail) => void;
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
            <span aria-hidden="true" className="flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-tint font-display text-[17px] font-bold text-on-tint">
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
          <p className="font-body text-[13px] text-ink-muted">{M.note}</p>
          <Button fullWidth onClick={() => onContract(id ?? '', mail)}>{M.contract}</Button>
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
