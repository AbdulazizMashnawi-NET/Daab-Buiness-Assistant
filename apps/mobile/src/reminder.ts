// Approving a payment reminder, as the web's useOutboundSend does: the message opens in the user's
// own mail app (Daab sends nothing), then the reminder is recorded and a follow-up task added.
import { Linking } from 'react-native';
import { followUpTask, reminderFor } from '../../web/src/screens/dauob/dauobModel';
import { ACTIVITY } from '../../web/src/screens/invoices/invoiceFormModel';
import type { Invoice } from '../../web/src/types/business';
import { getTodayIsoDate, type TaskInput } from '../../web/src/types/task';
import { plainMoneyText } from '../../web/src/utils/format';
import type { Translations } from '../../web/src/i18n/translations';
import type { InvoiceData } from './data';

export const openMail = (to: string, subject: string, body: string) =>
  Linking.openURL(`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainMoneyText(body))}`).then(
    () => true,
    () => false,
  );

export async function approveReminder(
  invoice: Invoice,
  mail: { subject: string; body: string },
  deps: {
    t: Translations;
    saveInvoice: (data: InvoiceData) => Invoice;
    addTasks: (inputs: TaskInput[]) => () => void;
    offerUndo: (message: string, run: () => void) => void;
  },
) {
  if (!invoice.client.email || !(await openMail(invoice.client.email, mail.subject, mail.body))) return false;
  const today = getTodayIsoDate();
  const entryId = `iact_remind_${Date.now()}`;
  const saved = deps.saveInvoice({
    ...invoice,
    activityHistory: [{ id: entryId, action: ACTIVITY.reminder, actor: 'dauob', timestamp: new Date().toISOString() }, ...(invoice.activityHistory ?? [])],
  });
  const remove = deps.addTasks([followUpTask(reminderFor(invoice, today, invoice.currency), deps.t.dauob.card.followUpTask(invoice.invoiceNumber, invoice.client.name))]);
  deps.offerUndo(deps.t.workspace.reminderOpened, () => {
    deps.saveInvoice({ ...saved, activityHistory: (saved.activityHistory ?? []).filter((a) => a.id !== entryId) });
    remove();
  });
  return true;
}
