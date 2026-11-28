/** «الختم»: the check that draws once when a payment or an approval is confirmed. Decorative. */
export function Seal({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" className="shrink-0 text-success">
      <circle cx="28" cy="28" r="26" fill="var(--success-bg)" />
      <path className="daab-seal" d="M17 29l7 7 15-16" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
