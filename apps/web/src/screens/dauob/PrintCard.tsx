// The card Dauob shows when the owner asks to print an invoice or contract. Tapping it prints that
// record's own sheet (InvoicePaper / ContractDocument), read live from his records; nothing changes.
import { useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { DauobAction } from '../../services/dauobActions';
import type { Contract, Invoice } from '../../types/business';
import { Button } from '../../ui';
import { formatFullDate, formatMoney, moneyDir } from '../../utils/format';
import { netTotal } from '../../utils/invoiceAdjustments';
import { ContractDocument } from '../contracts/ContractDocument';
import { InvoicePaper } from '../invoices/InvoicePaper';

/** Marks the one sheet to print: a record page open behind the chat keeps its own sheet out (index.css). */
const ONLY = 'daab-paper-only';

export function PrintCard({ action, invoices, contracts }: { action: Extract<DauobAction, { type: 'print' }>; invoices: Invoice[]; contracts: Contract[] }) {
  const { lang, t } = useLanguage();
  const P = t.dauob.actions.print;
  const [printing, setPrinting] = useState(false);
  const invoice = action.kind === 'invoice' ? invoices.find((i) => i.id === action.id) : undefined;
  const contract = action.kind === 'contract' ? contracts.find((c) => c.id === action.id) : undefined;
  const money = (n: number, currency: string) => <bdi dir={moneyDir(lang)}>{formatMoney(n, currency, lang, t.dashboard.currency)}</bdi>;

  // The sheet is on the page once this runs; it leaves again when the print dialog closes.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    // Some browsers never send afterprint; a sheet left behind would take over later prints.
    const media = window.matchMedia('print');
    const changed = () => {
      if (!media.matches) done();
    };
    window.addEventListener('afterprint', done, { once: true });
    media.addEventListener('change', changed);
    const frame = window.requestAnimationFrame(() => window.print());
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', done);
      media.removeEventListener('change', changed);
    };
  }, [printing]);

  const found = invoice ?? contract;
  const party = invoice?.client.name ?? contract?.secondParty.name ?? '';
  const detail = invoice
    ? money(netTotal(invoice), invoice.currency)
    : contract?.endDate
      ? P.ends(formatFullDate(contract.endDate, lang))
      : contract && contract.financialTerms.totalValue > 0
        ? money(contract.financialTerms.totalValue, contract.financialTerms.currency)
        : null;

  return (
    <div className="flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised">
      <span className="self-start rounded-pill bg-line px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium text-ink">
        {action.kind === 'invoice' ? P.invoice : P.contract}
      </span>
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">
        {action.kind === 'invoice' ? <bdi dir="ltr">{invoice?.invoiceNumber ?? action.label}</bdi> : <bdi>{contract?.title ?? action.label}</bdi>}
      </p>
      {found ? (
        <>
          <p className="font-body text-[13px] text-ink-muted">
            <bdi>{party}</bdi>
            {detail && <> · {detail}</>}
          </p>
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <Button onClick={() => setPrinting(true)} disabled={printing}>
              {action.kind === 'invoice' ? P.printInvoice : P.printContract}
            </Button>
          </div>
        </>
      ) : (
        <p className="font-body text-[13px] text-ink-muted">{P.missing}</p>
      )}
      {printing && invoice && <InvoicePaper invoice={invoice} className={ONLY} />}
      {printing && contract && <ContractDocument contract={contract} className={ONLY} />}
    </div>
  );
}
