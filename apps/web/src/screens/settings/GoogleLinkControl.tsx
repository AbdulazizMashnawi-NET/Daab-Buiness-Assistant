// The trailing control of the Gmail and Calendar rows (Figma 10g / M12g rows: a pill button or a badge).
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { Translations } from '../../i18n/translations';
import type { GoogleStatus } from '../../services/googleLink';
import { Button } from '../../ui';
import { BandsLoader } from '../../ui/BandsLoader';

type Status = GoogleStatus | 'loading' | 'failed';

/** The word beside «التكاملات» in the phone list. */
export function integrationsSummary(status: Status, S: Translations['settings']): string {
  if (status === 'loading') return '';
  if (status === 'failed') return S.integrations.statusFailed;
  if (status.connected) return S.integrations.connected;
  return status.available ? S.integrations.notConnected : S.notAvailable;
}

export function GoogleLinkControl({ status, primary, busy, onConnect, onDisconnect, onRetry, notAvailable }: {
  status: Status;
  /** The row that holds the button; the other only reports the same connection. */
  primary: boolean;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onRetry: () => void;
  notAvailable: ReactNode;
}) {
  const { t } = useLanguage();
  const S = t.settings.integrations;
  const badge = (text: string, tone: string) => (
    <span className={`inline-flex shrink-0 items-center rounded-pill px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] font-medium ${tone}`}>{text}</span>
  );
  const button = (label: string, onClick: () => void) => (
    <Button variant="secondary" className="shrink-0" disabled={busy} onClick={onClick}>
      {label}
    </Button>
  );

  if (status === 'loading') return primary ? <BandsLoader size={18} /> : null;
  if (status === 'failed') return primary ? button(S.retry, onRetry) : null;
  if (status.connected) return primary ? button(S.disconnect, onDisconnect) : badge(S.connected, 'bg-success-bg text-success');
  if (!status.available) return <>{notAvailable}</>;
  return primary ? button(S.connect, onConnect) : badge(S.notConnected, 'bg-surface text-ink-muted');
}
