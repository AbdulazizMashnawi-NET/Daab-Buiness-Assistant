// The trailing state of the WhatsApp row, and the line under it. Nothing is connected from here: the
// keys live on the server.
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../../ui';
import { BandsLoader } from '../../ui/BandsLoader';
import type { WhatsAppRow } from './useWhatsAppStatus';

export function WhatsAppControl({ status, onRetry, notAvailable }: { status: WhatsAppRow; onRetry: () => void; notAvailable: ReactNode }) {
  const { t } = useLanguage();
  const S = t.settings.integrations;

  if (status === 'loading') return <BandsLoader size={18} />;
  if (status === 'unavailable') return <>{notAvailable}</>;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-[var(--space-2)]">
      <span role="status" className="font-body text-[13px] font-semibold text-ink">{S.whatsappState[status.state]}</span>
      {status.state !== 'ready' && (
        <Button variant="secondary" className="shrink-0" aria-label={`${S.retry}: ${S.items.whatsapp.name}`} onClick={onRetry}>
          {S.retry}
        </Button>
      )}
    </div>
  );
}

export function WhatsAppDetail({ status }: { status: WhatsAppRow }) {
  const { t } = useLanguage();
  const S = t.settings.integrations.whatsappState;
  if (typeof status === 'string' || (status.state !== 'ready' && status.state !== 'missing')) return null;
  return (
    <div className="basis-full ps-[58px] font-body text-[13px] leading-[1.7] text-ink-muted">
      {status.state === 'ready' ? (
        <>
          <p className="font-medium text-ink"><bdi dir="ltr">{status.number}</bdi></p>
          <p>{S.readyNote}</p>
        </>
      ) : (
        <p className="break-words">{S.missingKeys(status.missing.join(', '))}</p>
      )}
    </div>
  );
}
