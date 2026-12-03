// Outbound sends. Daab has no mailbox: an approved message opens in the user's own mail app, so
// undo takes back what Daab recorded (the approval, follow-up task, status), not the email itself.
import { useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { addDays, followUpTask, mailtoHref, REMINDER_GRACE_DAYS, reminderFor } from '../screens/dauob/dauobModel';
import { ACTIVITY } from '../screens/invoices/invoiceFormModel';
import type { Invoice } from '../types/business';
import { getTodayIsoDate, type Task, type TaskInput } from '../types/task';
import { logDauobActivity, removeDauobActivity } from './useDauobActivity';

export interface OutboundMail {
  to?: string;
  subject: string;
  body: string;
}

export interface OutboundSend {
  /** Opens the message in the user's mail app (bidi isolates stripped). */
  openMail: (mail: OutboundMail) => void;
  /** Shows the five-second undo bar; a newer send replaces it. */
  offerUndo: (message: string, undo: () => void) => void;
  /** Puts an earlier copy back, through the latest records: for undos that run after a page has gone. */
  saveInvoice: (invoice: Invoice) => void;
  /** Deletes the tasks a send created; `created` is what the task batch returned (ids or a promise). */
  removeTasks: (created: unknown) => void;
  /** Records an approved payment reminder, opens it in the mail app and offers undo. */
  approveReminder: (invoice: Invoice, mail: { subject: string; body: string; deadline?: string }, onUndo?: () => void) => void;
}

interface Deps {
  invoices: Invoice[];
  saveInvoice: (invoice: Invoice, options?: { restore?: boolean }) => unknown;
  createTasks: (tasks: TaskInput[]) => unknown;
  deleteTask: (task: Task) => unknown;
  taskOwnerId: string;
  activityOwner: string | null;
}

const plain = (text: string) => text.replace(/[⁦⁩]/g, '');

export function useOutboundSend(deps: Deps) {
  const { t } = useLanguage();
  const [pending, setPending] = useState<{ key: number; message: string; undo: () => void } | null>(null);
  // Undo runs later, possibly after leaving the page: always act on the latest records.
  const latest = useRef(deps);
  latest.current = deps;

  const openMail = (mail: OutboundMail) => {
    window.location.href = mailtoHref(mail.to, plain(mail.subject), plain(mail.body));
  };
  const offerUndo = (message: string, undo: () => void) => setPending({ key: Date.now(), message, undo });
  const saveInvoice = (invoice: Invoice) => void latest.current.saveInvoice(invoice, { restore: true });
  const removeTasks = (created: unknown) => {
    void Promise.resolve(created).then((ids) => {
      if (!Array.isArray(ids)) return;
      ids.forEach((id) => latest.current.deleteTask({ id: String(id), ownerId: latest.current.taskOwnerId } as Task));
    });
  };

  const approveReminder: OutboundSend['approveReminder'] = (invoice, mail, onUndo) => {
    const today = getTodayIsoDate();
    const deadline = mail.deadline ?? addDays(today, REMINDER_GRACE_DAYS);
    const entryId = `iact_remind_${Date.now()}`;
    latest.current.saveInvoice({
      ...invoice,
      activityHistory: [
        { id: entryId, action: ACTIVITY.reminder, actor: 'dauob', timestamp: new Date().toISOString() },
        ...(invoice.activityHistory ?? []),
      ],
    });
    const reminder = { ...reminderFor(invoice, today, invoice.currency), deadline };
    const created = latest.current.createTasks([followUpTask(reminder, t.dauob.card.followUpTask(invoice.invoiceNumber, invoice.client.name))]);
    const activityId = logDauobActivity(latest.current.activityOwner, 'reminderApproved', invoice.client.name);
    openMail({ to: invoice.client.email, subject: mail.subject, body: mail.body });
    offerUndo(t.workspace.reminderOpened, () => {
      const current = latest.current.invoices.find((i) => i.id === invoice.id);
      if (current) latest.current.saveInvoice({ ...current, activityHistory: (current.activityHistory ?? []).filter((a) => a.id !== entryId) });
      removeTasks(created);
      removeDauobActivity(latest.current.activityOwner, activityId);
      onUndo?.();
    });
  };

  const api: OutboundSend = { openMail, offerUndo, saveInvoice, removeTasks, approveReminder };
  return { api, pending, dismiss: () => setPending(null) };
}
