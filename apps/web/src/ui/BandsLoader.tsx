export interface BandsLoaderProps {
  /** Rendered height in px; the width follows. */
  size?: number;
  /** Colour class: the bars use currentColor (brand by default). */
  className?: string;
}

/**
 * «أشرطة دأب», the brand guide's activity indicator, used instead of a spinner: five bars that fill in
 * sequence. Decorative: put a status text next to it. Still when motion is reduced.
 */
export function BandsLoader({ size = 16, className = 'text-brand' }: BandsLoaderProps) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-stretch ${className}`} style={{ height: size, gap: size / 10 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="daab-band rounded-pill bg-current motion-reduce:animate-none"
          style={{ width: Math.max(2, size / 6), animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </span>
  );
}
