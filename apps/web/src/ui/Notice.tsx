// A result or a problem on the account screens, in the shape of Figma's «Alert»: a filled card with
// 16px corners, a short title and one line on what to do. Figma component «Notice».
import { CircleAlert, Info, MailCheck } from 'lucide-react';

const TONES = {
  success: { box: 'bg-success-bg text-success', Icon: MailCheck },
  danger: { box: 'bg-danger-bg text-danger', Icon: CircleAlert },
  attention: { box: 'bg-tint text-on-tint', Icon: Info },
};

export interface NoticeProps {
  tone: keyof typeof TONES;
  title: string;
  body: string;
  /** The address an email went to, on its own line so punctuation never joins it. */
  email?: string;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export function Notice({ tone, title, body, email, onDismiss, dismissLabel }: NoticeProps) {
  const { box, Icon } = TONES[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`flex items-start gap-[12px] rounded-[16px] p-[var(--space-4)] ${box}`}>
      <Icon size={20} strokeWidth={1.6} aria-hidden="true" className="mt-[2px] shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
        <p className="font-display text-[15px] font-semibold leading-[1.5]">{title}</p>
        {email && (
          <p className="break-all font-body text-[14px] font-medium">
            <bdi dir="ltr">{email}</bdi>
          </p>
        )}
        <p className="font-body text-[13px] leading-[1.7]">{body}</p>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="daab-focus-ring -my-[10px] -me-[8px] min-h-[var(--size-control)] shrink-0 rounded-field px-[8px] font-body text-[13px] font-medium underline">
          {dismissLabel}
        </button>
      )}
    </div>
  );
}
