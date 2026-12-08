// The PDF version of an invoice (Figma «07 — PDF»): what «تنزيل PDF» prints. It goes to the client,
// so it carries none of the app's own marks (a late due date is not painted red).
import { PAPER_BOX, PAPER_FILL, PAPER_MUTED, PAPER_TH, PaperLogo, PaperSheet, PartyBox } from '../../components/Paper';
import { useLanguage } from '../../context/LanguageContext';
import type { Invoice } from '../../types/business';
import { formatDecimal, formatFullDate, formatMoneyExact, moneyDir } from '../../utils/format';
import { invoiceQrPayload } from '../../utils/zatcaQr';
import { invoiceRemaining } from '../home/homeModel';
import { termOf } from './invoiceFormModel';
import { AdjustmentLines } from './InvoiceNotes';
import { InvoiceQr } from './InvoiceQr';

export function InvoicePaper({ invoice: inv, className }: { invoice: Invoice; className?: string }) {
  const { t, lang } = useLanguage();
  const Doc = t.invoiceDetail.doc;
  const money = (n: number) => <bdi dir={moneyDir(lang)}>{formatMoneyExact(n, inv.currency, lang, t.dashboard.currency)}</bdi>;
  const terms = termOf(inv.issueDate, inv.dueDate);
  const paid = inv.amountPaid ?? 0;
  const qrPayload = invoiceQrPayload(inv);
  const line = (label: string, value: number) => (
    <div className="flex items-center justify-between gap-3 px-3.5 py-1">
      <dt className={PAPER_MUTED}>{label}</dt>
      <dd className="text-[13.5px] font-medium">{money(value)}</dd>
    </div>
  );

  return (
    <PaperSheet className={className}>
      {/* A page tall, so the mark sits at the foot of a short invoice. */}
      <div className="flex min-h-[256mm] flex-col [&>*]:shrink-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-current pb-4">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-bold leading-[1.5]">{inv.taxRate > 0 ? Doc.taxInvoice : Doc.invoice}</h1>
            <p className="text-[14px] font-semibold"><bdi>{inv.vendor.name}</bdi></p>
            <div className={PAPER_MUTED}>
              {inv.vendor.taxId && <p>{Doc.vatNo(inv.vendor.taxId)}</p>}
              {inv.vendor.address && <p><bdi>{inv.vendor.address}</bdi></p>}
            </div>
          </div>
          {qrPayload && (
            <figure className="flex w-[112px] shrink-0 flex-col items-center gap-1">
              <InvoiceQr payload={qrPayload} label={Doc.qr} className="size-[112px]" />
              <figcaption className={`text-center text-[10px] ${PAPER_MUTED}`}>{Doc.qr}</figcaption>
            </figure>
          )}
        </header>

        <div className="mt-5 grid grid-cols-2 gap-6">
          <PartyBox label={Doc.billTo} name={inv.client.name}>
            {inv.client.taxId && <p>{Doc.vatNo(inv.client.taxId)}</p>}
            {inv.client.email && <p><bdi dir="ltr">{inv.client.email}</bdi></p>}
          </PartyBox>
          <dl className={`grid break-inside-avoid grid-cols-[1fr_auto] content-start gap-x-3 gap-y-1 ${PAPER_BOX}`}>
            <dt className="font-semibold">{Doc.number}</dt>
            <dd className="font-semibold"><bdi dir="ltr">{inv.invoiceNumber}</bdi></dd>
            <dt className={PAPER_MUTED}>{Doc.issued}</dt>
            <dd>{formatFullDate(inv.issueDate, lang)}</dd>
            <dt className={PAPER_MUTED}>{Doc.due}</dt>
            <dd>{formatFullDate(inv.dueDate, lang)}</dd>
          </dl>
        </div>

        <table className="mt-5 w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr className="text-[11.5px]">
              <th scope="col" className={PAPER_TH}>{Doc.cols.item}</th>
              <th scope="col" className={`w-[72px] ${PAPER_TH}`}>{Doc.cols.qty}</th>
              <th scope="col" className={`w-[122px] ${PAPER_TH}`}>{Doc.cols.price}</th>
              <th scope="col" className={`w-[122px] ${PAPER_TH}`}>{Doc.cols.total}</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((item) => (
              <tr key={item.id} className="break-inside-avoid [&>td]:border-b [&>td]:border-current/15 [&>td]:px-3 [&>td]:py-2.5 [&>td]:align-top">
                <td className="font-medium break-words"><span dir="auto">{item.description}</span></td>
                <td>{item.quantity}</td>
                <td>{formatDecimal(item.unitPrice)}</td>
                <td className="font-semibold">{formatDecimal(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ms-auto mt-5 w-[300px] break-inside-avoid">
          {line(Doc.subtotal, inv.subtotal)}
          {inv.taxRate > 0 && line(Doc.vat(inv.taxRate), inv.taxAmount)}
          <div className={`mt-1 flex items-center justify-between gap-3 rounded-field px-3.5 py-2.5 ${PAPER_FILL}`}>
            <dt className="text-[15px] font-semibold">{Doc.total}</dt>
            <dd className="font-display text-[18px] font-bold">{money(inv.total)}</dd>
          </div>
          <AdjustmentLines invoice={inv} paper />
          {paid > 0 && inv.status !== 'paid' && (
            <>
              {line(Doc.paid, paid)}
              {line(Doc.remaining, invoiceRemaining(inv))}
            </>
          )}
        </dl>

        {(terms !== null || inv.notes) && (
          <footer className="mt-5 break-inside-avoid border-t border-current/15 pt-3 text-[11.5px]">
            <div className={PAPER_MUTED}>
              {inv.notes && <p className="whitespace-pre-wrap"><bdi>{inv.notes}</bdi></p>}
              {terms !== null && <p>{Doc.terms(terms)}</p>}
            </div>
          </footer>
        )}
        <div className="mt-auto"><PaperLogo /></div>
      </div>
    </PaperSheet>
  );
}
