// Files kept with a contract or invoice live inside the record itself: a Firestore document stops at
// 1 MiB and a guest's whole device storage at about 5 MB. Only files that pass fileSafety are kept;
// a picture is always redrawn and shrunk to fit; a larger PDF cannot be kept.
import type { DocumentAttachment } from '../types/business';
import { fileToDataUrl } from './documentProcessingService';
import { inspectFile, safeFileName } from './fileSafety';
import { shrinkImage } from './imageShrink';

/** Characters of file content one record may hold. */
export const RECORD_FILE_CHARS = 700_000;

/** One picture stays readable well under this, and leaves room for a second. */
const IMAGE_CHARS = 350_000;

export const fileCharsLeft = (attachments: DocumentAttachment[]) =>
  Math.max(0, RECORD_FILE_CHARS - attachments.reduce((sum, a) => sum + (a.dataUrl?.length ?? 0), 0));

/** The file as an attachment of at most `maxChars`, or FileRefused; without `dataUrl` when its content cannot fit. */
export async function toAttachment(
  file: File,
  maxChars: number,
  { inspect = inspectFile, read = fileToDataUrl, shrink = shrinkImage } = {},
): Promise<DocumentAttachment> {
  const found = await inspect(file);
  const mimeType = found === 'application/pdf' ? found : 'image/jpeg';
  const base = {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: safeFileName(file.name, mimeType),
    size: file.size,
    mimeType,
    uploadedAt: new Date().toISOString(),
  };
  if (found !== 'application/pdf') {
    const dataUrl = await shrink(file, Math.min(maxChars, IMAGE_CHARS));
    return dataUrl ? { ...base, dataUrl, size: Math.round((dataUrl.length * 3) / 4) } : base;
  }
  // Encoding grows a file by a third: do not read one that cannot fit.
  if (file.size * 1.34 > maxChars) return base;
  const url = await read(file);
  const dataUrl = `data:${mimeType};base64,${url.slice(url.indexOf(',') + 1)}`;
  return dataUrl.length <= maxChars ? { ...base, dataUrl } : base;
}
