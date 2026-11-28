// The e-invoice QR (Figma 12 «QR code»). Dark modules on a light tile in both themes so it scans;
// the colours are SVG fills, so they also survive printing to PDF.
import { useMemo } from 'react';
import { qrPath } from '../../utils/zatcaQr';

const QUIET = 4;

export function InvoiceQr({ payload, label, className = '' }: { payload: string; label: string; className?: string }) {
  const { size, d } = useMemo(() => qrPath(payload), [payload]);
  const box = size + QUIET * 2;
  return (
    <svg role="img" aria-label={label} viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} shapeRendering="crispEdges" className={`rounded-field ${className}`}>
      <rect x={-QUIET} y={-QUIET} width={box} height={box} fill="var(--on-dark)" />
      <path d={d} fill="var(--sidebar)" />
    </svg>
  );
}
