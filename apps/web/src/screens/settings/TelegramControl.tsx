// The trailing state of the Telegram row, and the line under it. The channel is not offered yet: the
// row says so unless the account is the owner's and the bot's keys are already on the server.
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { TelegramStatus } from '../../services/telegramStatus';
import { Button } from '../../ui';

export type TelegramRow = TelegramStatus | 'loading' | 'unavailable';

export function TelegramControl({ status, onRetry, future }: { status: TelegramRow; onRetry: () => void; future: ReactNode }) {
  const { t } = useLanguage();
  const S = t.settings.integrations;

  if (typeof status === 'string' || status.state === 'missing') return <>{future}</>;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-[var(--space-2)]">
      <span role="status" className="font-body text-[13px] font-semibold text-ink">{S.telegramState[status.state]}</span>
      {status.state !== 'ready' && (
        <Button variant="secondary" className="shrink-0" aria-label={`${S.retry}: ${S.items.telegram.name}`} onClick={onRetry}>
          {S.retry}
        </Button>
      )}
    </div>
  );
}

export function TelegramDetail({ status }: { status: TelegramRow }) {
  const { t } = useLanguage();
  const S = t.settings.integrations.telegramState;
  if (typeof status === 'string' || status.state !== 'ready') return null;
  return (
    <div className="basis-full ps-[58px] font-body text-[13px] leading-[1.7] text-ink-muted">
      <p className="font-medium text-ink"><bdi dir="ltr">{status.bot}</bdi></p>
      <p>{status.delivering ? S.delivering : S.notDelivering}</p>
    </div>
  );
}
