// Credit and debit notes on an approved invoice: the dialog that issues one (asked twice, since it
// cannot be undone), the list on the details page and the lines under the totals on screen and paper.
import { useEffect, useState } from 'react';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { useLanguage } from '../../context/LanguageContext';
import type { Invoice, InvoiceAdjustment } from '../../types/business';
import { Button } from '../../ui';
import { formatFullDate, formatMoneyExact, moneyDir } from '../../utils/format';
import { adjustmentProblem, netTotal, type AdjustmentKind } from '../../utils/invoiceAdjustments';

const KINDS: AdjustmentKind[] = ['credit', 'debit'];

function useNoteText(inv: Invoice) {
  const { t, lang } = useLanguage();
  const money = (n: number) => formatMoneyExact(n, inv.currency, lang, t.dashboard.currency);
  const signed = (note: InvoiceAdjustment) => `${note.kind === 'credit' ? '−' : '+'} ${money(note.amount)}`;
  return { N: t.invoiceDetail.notes, lang, money, signed };
}

export function AdjustmentList({ invoice: inv }: { invoice: Invoice }) {
  const { N, lang, signed } = useNoteText(inv);
  if (!inv.adjustments?.length) return null;
  return (
    <section aria-labelledby="inv-notes" className="flex flex-col gap-[var(--space-3)] max-[599px]:rounded-card max-[599px]:bg-surface-raised max-[599px]:p-[18px]">
      <h3 id="inv-notes" className="font-display text-[15px] font-semibold text-ink">{N.listTitle}</h3>
      <ul className="flex flex-col">
        {inv.adjustments.map((note) => (
          <li key={note.id} className="flex items-start justify-between gap-[var(--space-3)] border-b border-line py-[10px] last:border-b-0">
            <div className="min-w-0 font-body">
              <p className="text-[14px] font-medium text-ink">
                {N.kinds[note.kind]} <bdi dir="ltr">{note.number}</bdi>
              </p>
              <p className="break-words text-[13px] text-ink-muted" dir="auto">{note.reason}</p>
              <p className="text-[12px] text-ink-muted">{formatFullDate(note.date, lang)}</p>
            </div>
            <span className="shrink-0 font-body text-[14px] font-semibold text-ink" dir={moneyDir(lang)}>{signed(note)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Rows of a totals list (`dl`): each note, then what the invoice is worth after them. */
export function AdjustmentLines({ invoice: inv, paper = false }: { invoice: Invoice; paper?: boolean }) {
  const { N, lang, money, signed } = useNoteText(inv);
  if (!inv.adjustments?.length) return null;
  const row = `flex items-center justify-between gap-3 py-1 ${paper ? 'px-3.5' : ''}`;
  return (
    <>
      {inv.adjustments.map((note) => (
        <div key={note.id} className={`${row} break-inside-avoid`}>
          <dt className="text-[13px]">
            {N.kinds[note.kind]} <bdi dir="ltr">{note.number}</bdi>
          </dt>
          <dd className="text-[13px]" dir={moneyDir(lang)}>{signed(note)}</dd>
        </div>
      ))}
      <div className={`${row} break-inside-avoid`}>
        <dt className="text-[14px] font-semibold">{N.net}</dt>
        <dd className="text-[15px] font-bold" dir={moneyDir(lang)}>{money(netTotal(inv))}</dd>
      </div>
    </>
  );
}

export function NoteDialog({ open, invoice: inv, onClose, onIssue }: { open: boolean; invoice: Invoice; onClose: () => void; onIssue: (input: { kind: AdjustmentKind; amount: number; reason: string }) => void }) {
  const { N, money } = useNoteText(inv);
  const [kind, setKind] = useState<AdjustmentKind>('credit');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setKind('credit');
    setAmount('');
    setReason('');
    setConfirming(false);
    setTried(false);
  }, [open, inv.id]);
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const problem = adjustmentProblem(inv, kind, value, reason);
  // Said while typing only for a figure that is already wrong; the rest waits for «review».
  const shown = problem && (tried || (problem === 'overCredit')) ? N.problems[problem] : null;
  const after = netTotal({ total: inv.total, adjustments: [...(inv.adjustments ?? []), { kind, amount: value } as InvoiceAdjustment] });
  const field = 'daab-focus-ring min-h-[var(--size-field)] w-full rounded-field border border-line bg-surface-raised px-[var(--space-4)] font-body text-[15px] text-ink focus:border-brand focus:outline-none';
  return (
    <ResponsiveModal open={open} onClose={onClose} titleId="inv-note-title" title={N.title} closeAriaLabel={N.cancel}>
      <form
        className="flex flex-col gap-[var(--space-4)]"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (problem) return;
          if (confirming) onIssue({ kind, amount: value, reason });
          else setConfirming(true);
        }}
      >
        {confirming ? (
          <p role="status" className="rounded-[16px] bg-tint p-[var(--space-4)] font-body text-[15px] leading-relaxed text-on-tint">
            {N.confirm(N.kinds[kind], money(value), inv.invoiceNumber)}
          </p>
        ) : (
          <>
            <p className="font-body text-[14px] text-ink-muted">{N.locked}</p>
            <fieldset className="grid grid-cols-2 gap-[var(--space-2)]">
              <legend className="sr-only">{N.title}</legend>
              {KINDS.map((k) => (
                <label key={k} className={`flex min-h-[var(--size-control)] cursor-pointer flex-col gap-1 rounded-field border px-[var(--space-4)] py-[var(--space-3)] font-body has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${kind === k ? 'border-brand bg-tint text-on-tint' : 'border-line text-ink'}`}>
                  <input type="radio" name="note-kind" checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                  <span className="text-[14px] font-semibold">{N.kinds[k]}</span>
                  <span className="text-[12px]">{N.hints[k]}</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
              {N.amount}
              <input type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} rtl:text-right`} />
            </label>
            <label className="flex flex-col gap-[var(--space-2)] font-body text-[14px] font-medium text-ink">
              {N.reason}
              <input type="text" dir="auto" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
            </label>
            {shown && <p role="alert" className="font-body text-[13px] text-danger">{shown}</p>}
            {value > 0 && !shown && <p className="font-body text-[14px] text-ink">{N.after(money(after))}</p>}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-[var(--space-2)] pt-[var(--space-2)]">
          <Button variant="secondary" onClick={confirming ? () => setConfirming(false) : onClose}>{confirming ? N.back : N.cancel}</Button>
          <Button type="submit" key={confirming ? 'issue' : 'review'}>{confirming ? N.issue : N.next}</Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
