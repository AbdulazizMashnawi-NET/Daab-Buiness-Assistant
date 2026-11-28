// The paper version of a contract: what «طباعة / حفظ PDF» prints. It is portalled to <body> and only
// shown by the print stylesheet (.daab-contract-doc in index.css), so no app chrome reaches the page.
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../context/LanguageContext';
import type { Contract, DocumentParty } from '../../types/business';
import { formatFullDate, formatMoney } from '../../utils/format';
import { paymentRowsOf } from './contractFormModel';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="break-after-avoid border-b border-current pb-1 font-display text-[15px] font-semibold">{title}</h2>
      <div className="pt-2">{children}</div>
    </section>
  );
}

export function ContractDocument({ contract: c }: { contract: Contract }) {
  const { t, lang } = useLanguage();
  const D = t.contractsUi.doc;
  const money = (n: number) => formatMoney(n, c.financialTerms.currency, lang, t.dashboard.currency);
  const vat = c.financialTerms.vatRate ?? 15;
  const tax = Math.round(c.financialTerms.totalValue * vat) / 100;
  const { payments, others } = paymentRowsOf(c);
  const parties: [string, DocumentParty][] = [[D.firstParty, c.firstParty], [D.secondParty, c.secondParty]];

  return createPortal(
    <article className="daab-contract-doc hidden px-8 py-6 font-body text-[13px] leading-[1.9]" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <h1 className="text-center font-display text-[22px] font-bold" dir="auto">{c.title}</h1>
      {c.description && <p className="pt-1 text-center" dir="auto">{c.description}</p>}

      <Block title={D.parties}>
        <div className="grid grid-cols-2 gap-6">
          {parties.map(([label, p]) => (
            <dl key={label} className="break-inside-avoid">
              <dt className="font-semibold">{label}</dt>
              <dd dir="auto">{p.name}</dd>
              {([[D.taxId, p.taxId], [D.phone, p.phone], [D.email, p.email], [D.address, p.address]] as const).map(([k, v]) =>
                v ? <dd key={k}>{k}: <bdi>{v}</bdi></dd> : null,
              )}
            </dl>
          ))}
        </div>
      </Block>

      <Block title={D.terms}>
        <p>{D.value}: {money(c.financialTerms.totalValue)} · {D.vat(vat)}: {money(tax)} · {D.total}: {money(c.financialTerms.totalValue + tax)}</p>
        <p>{D.start}: {formatFullDate(c.startDate, lang)}{c.endDate ? ` · ${D.end}: ${formatFullDate(c.endDate, lang)}` : ''}</p>
        {payments.length > 0 && (
          <ul>
            {payments.map((p) => (
              <li key={p.id}><bdi>{p.percent}%</bdi> — {p.name} — {money(((c.financialTerms.totalValue + tax) * p.percent) / 100)} — {formatFullDate(p.dueDate, lang)}</li>
            ))}
          </ul>
        )}
      </Block>

      {c.scopeOfWork && (
        <Block title={t.contractsUi.scope}>
          <p className="whitespace-pre-wrap" dir="auto">{c.scopeOfWork}</p>
        </Block>
      )}

      {c.clauses.length > 0 && (
        <Block title={D.clauses}>
          <ol>
            {c.clauses.map((cl, i) => (
              <li key={cl.id} className="pb-3">
                <h3 className="break-after-avoid font-semibold" dir="auto">{i + 1}. {cl.title}</h3>
                <p className="whitespace-pre-wrap" dir="auto">{cl.content}</p>
              </li>
            ))}
          </ol>
        </Block>
      )}

      {others.length > 0 && (
        <Block title={t.contractsUi.obligationsTitle}>
          <ul className="list-disc ps-5">
            {others.map((o) => (
              <li key={o.id} dir="auto">{o.responsibleParty}: {o.description}</li>
            ))}
          </ul>
        </Block>
      )}

      <section className="mt-8 break-inside-avoid">
        <h2 className="font-display text-[15px] font-semibold">{D.signatures}</h2>
        <div className="grid grid-cols-2 gap-8 pt-3">
          {parties.map(([label, p]) => (
            <div key={label} className="flex flex-col gap-6">
              <p className="font-semibold" dir="auto">{label}: {p.name}</p>
              {[D.signName, D.signId, D.signPhone, D.signature, D.signDate, D.stamp].map((field) => (
                <p key={field} className="flex items-end gap-2">
                  <span>{field}:</span>
                  <span className="flex-1 border-b border-dotted border-current" />
                </p>
              ))}
            </div>
          ))}
        </div>
      </section>
    </article>,
    document.body,
  );
}
