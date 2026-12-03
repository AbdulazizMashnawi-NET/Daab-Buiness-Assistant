// Files kept with a contract or invoice live inside the record itself: a Firestore document stops at
// 1 MiB and a guest's whole device storage at about 5 MB. Pictures are shrunk to fit; a larger PDF
// cannot be kept.
import type { DocumentAttachment } from '../types/business';
import { fileToDataUrl } from './documentProcessingService';
import { shrinkImage } from './imageShrink';

/** Characters of file content one record may hold. */
export const RECORD_FILE_CHARS = 700_000;

/** One picture stays readable well under this, and leaves room for a second. */
const IMAGE_CHARS = 350_000;

export const fileCharsLeft = (attachments: DocumentAttachment[]) =>
  Math.max(0, RECORD_FILE_CHARS - attachments.reduce((sum, a) => sum + (a.dataUrl?.length ?? 0), 0));

/** The file as an attachment of at most `maxChars`; without `dataUrl` when its content cannot fit. */
export async function toAttachment(
  file: File,
  maxChars: number,
  { read = fileToDataUrl, shrink = shrinkImage } = {},
): Promise<DocumentAttachment> {
  const base = {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    size: file.size,
    mimeType: file.type || 'application/octet-stream',
    uploadedAt: new Date().toISOString(),
  };
  // Encoding grows a file by a third: do not read one that cannot fit.
  if (file.size * 1.34 <= maxChars) {
    const dataUrl = await read(file);
    if (dataUrl.length <= maxChars) return { ...base, dataUrl };
  }
  const isImage = base.mimeType.startsWith('image/') || /\.(jpe?g|png)$/i.test(file.name);
  const dataUrl = isImage ? await shrink(file, Math.min(maxChars, IMAGE_CHARS)) : null;
  if (!dataUrl) return base;
  return { ...base, dataUrl, mimeType: 'image/jpeg', name: file.name.replace(/\.[^.]*$/, '') + '.jpg', size: Math.round((dataUrl.length * 3) / 4) };
}
