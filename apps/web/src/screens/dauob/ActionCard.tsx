// A change Dauob proposes: nothing happens until the owner approves it («ينتظر موافقتك»), and it can be
// undone for five seconds afterwards.
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useLanguage } from '../../context/LanguageContext';
import type { DauobAction } from '../../services/dauobActions';
import { Button } from '../../ui';
import { formatFullDate, formatMoney } from '../../utils/format';

export type ActionStatus = 'pending' | 'done' | 'dismissed' | 'failed';

export function ActionCard({ action, status, onApprove, onDismiss, onEdit }: { action: DauobAction; status: ActionStatus; onApprove: () => void; onDismiss: () => void; onEdit?: (what: string) => void }) {
  const { lang, t } = useLanguage();
  const A = t.dauob.actions;
  const [confirming, setConfirming] = useState(false);
  // Approving these issues an invoice, so it is asked twice.
  const issues = action.type === 'createInvoice' || (action.type === 'setInvoiceStatus' && action.status === 'pending');
  const C = t.invoiceForm.issueConfirm;
  const money = (n: number, currency: string) => formatMoney(n, currency, lang, t.dashboard.currency);
  const day = (iso: string) => formatFullDate(iso, lang);

  let title: string;
  let lines: string[] = [];
  switch (action.type) {
    case 'createTask':
      title = A.createTask;
      lines = [action.input.title, action.input.dueDate ? [A.due(day(action.input.dueDate)), action.input.dueTime].filter(Boolean).join(' · ') : ''];
      break;
    case 'updateTask':
      title = action.completed ? A.completeTask : A.updateTask;
      lines = [
        action.title,
        action.newTitle ? A.newTitle(action.newTitle) : '',
        action.completed === false ? A.reopen : '',
        action.dueDate ? A.due(day(action.dueDate)) : '',
        action.priority ? A.priority[action.priority] : '',
      ];
      break;
    case 'createInvoice':
      title = A.createInvoice(action.client);
      lines = [
        ...action.items.map((i) => `${i.description} · ${i.quantity} × ${money(i.unitPrice, action.currency)}`),
        A.total(money(action.total, action.currency), action.vat),
        A.due(day(action.dueDate)),
      ];
      break;
    case 'recordPayment':
      title = A.recordPayment(action.number);
      lines = [`${action.client} · ${money(action.amount, action.currency)}`, action.remainingAfter ? A.remaining(money(action.remainingAfter, action.currency)) : A.paidInFull];
      break;
    case 'setInvoiceDue':
      title = A.setDue(action.number);
      lines = [action.client, A.due(day(action.dueDate))];
      break;
    case 'verifyPayment':
      title = A.verifyTitle(action.number);
      lines = [
        action.client,
        A.claimed(money(action.amount, action.currency)),
        A.owed(money(action.remaining, action.currency)),
        action.claimedDate ? A.claimedDate(day(action.claimedDate)) : '',
        action.reference ? A.reference(action.reference) : '',
        A.verifyHint,
      ];
      break;
    case 'setInvoiceStatus':
      title = action.status === 'cancelled' ? A.cancelInvoice(action.number) : A.issueInvoice(action.number);
      lines = [action.client];
      break;
    case 'renewContract':
      title = A.renewContract(action.title);
      lines = [action.party, A.renewTerm(day(action.startDate), day(action.endDate))];
      break;
    case 'notify':
      title = A.notify;
      lines = [action.message];
      break;
    case 'setNames':
      title = A.setNames;
      lines = [
        action.account ? A.accountName(action.account) : '',
        action.account && action.previousAccount ? A.previousName(action.previousAccount) : '',
        action.clientSeen ? A.clientName(action.clientSeen) : '',
      ];
      break;
    case 'saveDraft':
      title = A.saveDraft;
      lines = [A.saveDraftHint];
      break;
    case 'appearance':
      title = A.appearance;
      lines = [action.theme ? A.themes[action.theme] : '', action.language ? A.languages[action.language] : ''];
      break;
    case 'open':
      title = A.open(action.label ?? t.dauob.actions.screens[action.screen]);
      break;
    case 'print':
      // Shown by PrintCard; named here so the chat history reads the same.
      title = action.label;
      break;
  }

  const navigation = action.type === 'open';
  const open = status === 'pending';

  return (
    <div className={`${open && !navigation ? 'daab-breathe' : status === 'done' ? 'daab-dauob-pulse' : ''} flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised`}>
      {!navigation && (
        <span className={`self-start rounded-pill px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium ${open ? 'bg-tint text-on-tint' : status === 'done' ? 'bg-success-bg text-success' : status === 'failed' ? 'bg-danger-bg text-danger' : 'bg-line text-ink'}`}>
          {open ? t.dauob.card.awaiting : A.status[status as Exclude<ActionStatus, 'pending'>]}
        </span>
      )}
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink" dir="auto">{title}</p>
      {lines.filter(Boolean).map((line, i) => (
        <p key={i} className="font-body text-[13px] text-ink-muted" dir="auto">{line}</p>
      ))}
      {open && (
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Button variant={navigation ? 'dark' : undefined} onClick={issues ? () => setConfirming(true) : onApprove}>{navigation ? A.go : action.type === 'verifyPayment' ? A.verifyApprove : A.approve}</Button>
          {!navigation && onEdit && <Button variant="secondary" onClick={() => onEdit([title, ...lines.filter(Boolean).slice(0, action.type === 'setNames' ? 3 : 2)].join(' · '))}>{A.edit}</Button>}
          {!navigation && <Button variant="secondary" onClick={onDismiss}>{t.dauob.card.dismiss}</Button>}
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          open
          title={C.title}
          body={C.body}
          confirmLabel={C.confirm}
          cancelLabel={C.cancel}
          closeAriaLabel={C.cancel}
          destructive={false}
          onConfirm={() => {
            setConfirming(false);
            onApprove();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
