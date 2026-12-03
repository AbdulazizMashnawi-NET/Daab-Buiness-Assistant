// What happens to a file attached from a contract or invoice: being checked, attached, or refused.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import type { SaveFailure } from '../hooks/useBusinessRecords';
import type { Translations } from '../i18n/translations';
import { fileCharsLeft, toAttachment } from '../services/attachments';
import { FileRefused } from '../services/fileSafety';
import type { DocumentAttachment } from '../types/business';
import { BandsLoader } from '../ui/BandsLoader';
import { Seal } from '../ui/Seal';

type Status = { state: 'checking' } | { state: 'done'; name: string } | null;

export type AttachFile = (file: File, existing: DocumentAttachment[]) => Promise<DocumentAttachment | null>;

export const saveFailureText = (texts: Translations['business']['importer'], failure: SaveFailure) =>
  failure === 'device' || failure === 'cloud' || failure === 'attachment' ? texts.saveFailed[failure] : texts.refusals[failure];

export function useAttachFile(fail: (failure: SaveFailure | null) => void) {
  const [status, setStatus] = useState<Status>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (status?.state !== 'done') return;
    const timer = window.setTimeout(() => setStatus(null), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  /** The checked file as an attachment, or null with the reason shown. One file at a time. */
  const attachFile = useCallback<AttachFile>(
    async (file, existing) => {
      if (busy.current) return null;
      busy.current = true;
      fail(null);
      setStatus({ state: 'checking' });
      try {
        const attachment = await toAttachment(file, fileCharsLeft(existing));
        if (!attachment.dataUrl) {
          fail('attachment');
          setStatus(null);
          return null;
        }
        setStatus({ state: 'done', name: attachment.name });
        return attachment;
      } catch (err) {
        fail(err instanceof FileRefused ? err.refusal : 'attachment');
        setStatus(null);
        return null;
      } finally {
        busy.current = false;
      }
    },
    [fail],
  );

  return { status, attachFile };
}

export function UploadStatusBar({ status }: { status: Status }) {
  const { t } = useLanguage();
  const I = t.business.importer;
  if (!status) return null;
  return (
    <div role="status" className={`daab-msg fixed inset-x-[var(--space-4)] top-[var(--space-4)] z-[100] mx-auto flex min-h-[56px] max-w-[560px] items-center gap-[var(--space-3)] rounded-field border bg-surface-raised px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] leading-[1.7] text-ink ${status.state === 'done' ? 'border-success' : 'border-line'}`}>
      {status.state === 'done' ? <Seal size={32} /> : <BandsLoader size={20} />}
      <span className="min-w-0 break-words">{status.state === 'done' ? I.attachedNamed(status.name) : I.checking}</span>
    </div>
  );
}
