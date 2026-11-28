// The paper version of a contract: what «طباعة / حفظ PDF» prints. It is portalled to <body> and only
// shown by the print stylesheet (.daab-contract-doc in index.css), so no app chrome reaches the page.
// Colours are currentColor only: the paper stays black on white even when the app is in dark mode.
import { Fragment, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../context/LanguageContext';
import type { Contract, ContractObligation, DocumentParty } from '../../types/business';
import { formatFullDate, formatMoney } from '../../utils/format';
import { contractRef, paymentRowsOf, scopeClauseId, splitOpenTerms } from './contractFormModel';

const BOX = 'rounded-field border border-current/20 px-4 py-3';

/** Free text, with every open «[يُحدد]» drawn as a line to fill in by hand. */
function Filled({ text }: { text: string }) {
  return splitOpenTerms(text).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <span className="mx-1 inline-block w-20 border-b border-dotted border-current" />}
      {part}
    </Fragment>
  ));
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-2 flex break-after-avoid items-center gap-3 font-display text-[14px] font-semibold">
      {children}
      <span className="flex-1 border-b border-current/20" />
    </h2>
  );
}

export function ContractPaper({ contract: c }: { contract: Contract }) {
  const { t, lang } = useLanguage();
  const D = t.contractsUi.doc;
  const money = (n: number) => formatMoney(n, c.financialTerms.currency, lang, t.dashboard.currency);
  const vat = c.financialTerms.vatRate ?? 15;
  const tax = Math.round(c.financialTerms.totalValue * vat) / 100;
  const total = c.financialTerms.totalValue + tax;
  const { payments, others } = paymentRowsOf(c);
  const parties: [string, DocumentParty][] = [[D.firstParty, c.firstParty], [D.secondParty, c.secondParty]];

  const day = c.createdAt.slice(0, 10);
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA' : 'en-GB', { weekday: 'long' }).format(new Date(y, m - 1, d));
  const date = formatFullDate(day, lang);

  // A scope clause and the scope field say the same thing: one heading carries both texts.
  const scopeId = c.scopeOfWork ? scopeClauseId(c.clauses) : undefined;
  const clauses = [
    ...(c.scopeOfWork && !scopeId ? [{ id: 'scope', title: D.scope, content: c.scopeOfWork }] : []),
    ...c.clauses,
  ];

  const duties = new Map<string, ContractObligation[]>();
  for (const o of others) duties.set(o.responsibleParty, [...(duties.get(o.responsibleParty) ?? []), o]);

  const clause = (cl: (typeof clauses)[number], i: number) => (
    <li key={cl.id} className="pb-3">
      <h3 className="break-after-avoid font-semibold" dir="auto">{i + 1}. {cl.title}</h3>
      {cl.id === scopeId && !cl.content.includes(c.scopeOfWork!.trim()) && <p className="whitespace-pre-wrap" dir="auto"><Filled text={c.scopeOfWork!} /></p>}
      <p className="whitespace-pre-wrap" dir="auto"><Filled text={cl.content} /></p>
    </li>
  );
  const last = clauses.length - 1;

  return (
    <article className="daab-contract-doc hidden font-body text-[12.5px] leading-[1.85]" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-current pb-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-bold leading-[1.5]" dir="auto">{c.title}</h1>
          <p className="font-semibold" dir="auto">{c.firstParty.name}</p>
        </div>
        <dl className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 pt-1 text-[12px]">
          <dt>{D.ref}</dt>
          <dd className="font-semibold"><bdi dir="ltr">{contractRef(c)}</bdi></dd>
          <dt>{D.date}</dt>
          <dd className="font-semibold">{date}</dd>
        </dl>
      </header>

      <p className="py-3">{D.opening(weekday, date)}</p>

      <div className="grid grid-cols-2 gap-6">
        {parties.map(([label, p]) => (
          <section key={label} className={`break-inside-avoid ${BOX}`}>
            <h2 className="text-[11px]">{label}</h2>
            <p className="font-display text-[14px] font-semibold" dir="auto">{p.name}</p>
            <dl>
              {([[D.taxId, p.taxId], [D.phone, p.phone], [D.email, p.email], [D.address, p.address]] as const).map(([k, v]) =>
                v ? <div key={k} className="flex gap-1"><dt>{k}:</dt><dd><bdi>{v}</bdi></dd></div> : null,
              )}
            </dl>
          </section>
        ))}
      </div>

      {c.description && (
        <section className="pt-4">
          <Heading>{D.subject}</Heading>
          <p dir="auto"><Filled text={c.description} /></p>
        </section>
      )}

      <p className="pt-3 font-semibold">{D.agreed}</p>

      <section className="pt-3">
        <Heading>{D.terms}</Heading>
        <dl className="grid break-inside-avoid grid-cols-3 rounded-field border border-current/20 text-center">
          {([[D.value, c.financialTerms.totalValue], [D.vat(vat), tax], [D.total, total]] as const).map(([k, v]) => (
            <div key={k} className="p-2">
              <dt className="text-[11px]">{k}</dt>
              <dd className="font-display text-[15px] font-semibold">{money(v)}</dd>
            </div>
          ))}
        </dl>
        <p className="pt-2">{D.start}: {formatFullDate(c.startDate, lang)}{c.endDate ? ` · ${D.end}: ${formatFullDate(c.endDate, lang)}` : ''}</p>
        {payments.length > 0 && (
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="border-b border-current/20 text-[11px]">
                {[D.payment, D.share, D.amount, D.due].map((h) => <th key={h} scope="col" className="py-1 text-start font-normal">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="break-inside-avoid border-b border-current/20">
                  <td className="py-1" dir="auto">{p.name}</td>
                  <td className="py-1"><bdi>{p.percent}%</bdi></td>
                  <td className="py-1">{money((total * p.percent) / 100)}</td>
                  <td className="py-1">{formatFullDate(p.dueDate, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {duties.size > 0 && (
        <section className="pt-4">
          <Heading>{t.contractsUi.obligationsTitle}</Heading>
          {[...duties].map(([party, list]) => (
            <div key={party} className="break-inside-avoid pb-1">
              <h3 className="font-semibold" dir="auto">{party}</h3>
              <ul className="list-disc ps-5">
                {list.map((o) => <li key={o.id} dir="auto"><Filled text={o.description} /></li>)}
              </ul>
            </div>
          ))}
        </section>
      )}

      {last > 0 && (
        <section className="pt-4">
          <Heading>{D.clauses}</Heading>
          <ol>{clauses.slice(0, last).map(clause)}</ol>
        </section>
      )}

      {/* The last clause stays on the page of the signatures, so they never stand alone. */}
      <div className={`break-inside-avoid ${last > 0 ? '' : 'pt-4'}`}>
        {last === 0 && <Heading>{D.clauses}</Heading>}
        {last >= 0 && <ol start={last + 1}>{clause(clauses[last], last)}</ol>}
        <p className="pt-1 text-center font-semibold">{D.closing}</p>
        <section className="pt-4">
          <Heading>{D.signatures}</Heading>
          <div className="grid grid-cols-2 gap-6">
            {parties.map(([label, p]) => (
              <div key={label} className={`flex flex-col gap-3 ${BOX}`}>
                <p className="font-semibold">{label}: <bdi>{p.name}</bdi></p>
                {[D.signName, D.signId, D.signPhone, D.signature, D.signDate, D.stamp].map((field) => (
                  <p key={field} className="flex items-end gap-2">
                    <span>{field}:</span>
                    <span className="flex-1 border-b border-dotted border-current/60" />
                  </p>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </article>
  );
}

export function ContractDocument({ contract }: { contract: Contract }) {
  return createPortal(<ContractPaper contract={contract} />, document.body);
}
