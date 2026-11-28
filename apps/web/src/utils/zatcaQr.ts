// The e-invoice QR on a tax invoice (ZATCA phase 1): five TLV fields, base64, drawn as a QR code.
import qrcode from 'qrcode-generator';
import type { Invoice } from '../types/business';

export interface ZatcaFields {
  sellerName: string;
  vatNumber: string;
  /** ISO 8601 date-time. */
  timestamp: string;
  /** Total including VAT. */
  total: number;
  vatAmount: number;
}

/** Tag (1 byte), length in UTF-8 bytes (1 byte), value — for tags 1 to 5, then base64. */
export function zatcaPayload({ sellerName, vatNumber, timestamp, total, vatAmount }: ZatcaFields): string {
  const encoder = new TextEncoder();
  const values = [sellerName, vatNumber, timestamp, total.toFixed(2), vatAmount.toFixed(2)];
  const bytes: number[] = [];
  values.forEach((value, i) => {
    // A length is one byte: shorten by whole characters, never in the middle of one.
    const chars = Array.from(value);
    let encoded = encoder.encode(value);
    while (encoded.length > 255) {
      chars.pop();
      encoded = encoder.encode(chars.join(''));
    }
    bytes.push(i + 1, encoded.length, ...encoded);
  });
  return btoa(String.fromCharCode(...bytes));
}

/** The payload for an invoice, or null when it isn't a tax invoice with a seller VAT number. */
export function invoiceQrPayload(inv: Invoice): string | null {
  const vatNumber = inv.vendor.taxId?.trim();
  if (!(inv.taxRate > 0) || !vatNumber) return null;
  return zatcaPayload({
    sellerName: inv.vendor.name.trim(),
    vatNumber,
    timestamp: `${inv.issueDate.slice(0, 10)}T00:00:00Z`,
    total: inv.total,
    vatAmount: inv.taxAmount,
  });
}

/** QR modules as one SVG path on a square grid of `size` units (no quiet zone). */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let d = '';
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (!qr.isDark(row, col)) continue;
      let width = 1;
      while (col + width < size && qr.isDark(row, col + width)) width += 1;
      d += `M${col} ${row}h${width}v1h-${width}z`;
      col += width - 1;
    }
  }
  return { size, d };
}
