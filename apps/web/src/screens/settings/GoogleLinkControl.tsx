// The trailing control of the Gmail and Calendar rows (Figma 10g / M12g rows): each its own pill button.
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { Translations } from '../../i18n/translations';
import type { GoogleStatus } from '../../services/googleLink';
import type { GoogleService } from '../../services/googleToolsProtocol';
import { Button } from '../../ui';
import { BandsLoader } from '../../ui/BandsLoader';

type Status = GoogleStatus | 'loading' | 'failed';

/** The word beside «التكاملات» in the phone list. */
export function integrationsSummary(status: Status, S: Translations['settings']): string {
  if (status === 'loading') return '';
  if (status === 'failed') return S.integrations.statusFailed;
  if (status.gmail.connected || status.calendar.connected) return S.integrations.connected;
  return status.available ? S.integrations.notConnected : S.notAvailable;
}

export function GoogleLinkControl({ status, service, busy, onConnect, onDisconnect, onRetry, notAvailable }: {
  status: Status;
  service: GoogleService;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onRetry: () => void;
  notAvailable: ReactNode;
}) {
  const { t } = useLanguage();
  const S = t.settings.integrations;
  // Both rows show the same words, so each button also names its service to a screen reader.
  const button = (label: string, onClick: () => void) => (
    <Button variant="secondary" className="shrink-0" disabled={busy} aria-label={`${label}: ${S.items[service].name}`} onClick={onClick}>
      {label}
    </Button>
  );

  if (status === 'loading') return <BandsLoader size={18} />;
  if (status === 'failed') return button(S.retry, onRetry);
  if (status[service].connected) return button(S.disconnect, onDisconnect);
  return status.available ? button(S.connect, onConnect) : <>{notAvailable}</>;
}
