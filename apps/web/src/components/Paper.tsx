// The A4 sheet shared by the printed invoice and contract (Figma «07 — PDF»). It is portalled to
// <body> and only shown by the print stylesheet (.daab-paper in index.css), so no app chrome reaches
// the page. Colours are currentColor only: the paper stays black on white even when the app is dark.
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../context/LanguageContext';
import { BrandMark } from '../ui/BrandMark';

export const PAPER_BOX = 'rounded-field border border-current/15 px-4 py-3';
export const PAPER_FILL = 'bg-current/5';
export const PAPER_MUTED = 'opacity-60';
/** A cell of a table's head band; the band's outer corners are round. */
export const PAPER_TH = `${PAPER_FILL} px-3 py-2 text-start font-normal first:rounded-s-[10px] last:rounded-e-[10px]`;

export function PaperSheet({ className = '', children }: { className?: string; children: ReactNode }) {
  const { lang } = useLanguage();
  return createPortal(
    <article className={`daab-paper hidden font-body text-[12.5px] leading-[1.85] ${className}`} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {children}
    </article>,
    document.body,
  );
}

export function PartyBox({ label, name, children }: { label: string; name: string; children?: ReactNode }) {
  return (
    <section className={`min-w-0 break-inside-avoid ${PAPER_BOX}`}>
      <h2 className={`text-[11px] ${PAPER_MUTED}`}>{label}</h2>
      <p className="font-display text-[14px] font-semibold"><bdi>{name}</bdi></p>
      <div className={`text-[12px] break-words ${PAPER_MUTED}`}>{children}</div>
    </section>
  );
}

/** The دأب mark in solid black at the foot of a printed document. */
export function PaperLogo() {
  return (
    <div className="flex break-inside-avoid justify-center pt-6">
      <BrandMark width={56} solid />
    </div>
  );
}
