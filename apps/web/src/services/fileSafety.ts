// What Daab accepts as a document, checked in the browser and again on the server. The content decides,
// never the name or the type the sender claims: a PDF, JPEG or PNG that is what it says it is, of a
// sane size, and a PDF with nothing in it that runs, opens, sends or hides. This is not a virus scan.
import { DOCUMENT_LIMITS } from './documentLimits';

export type SafeMime = 'application/pdf' | 'image/jpeg' | 'image/png';
export type FileRefusal = 'type' | 'size' | 'empty' | 'content' | 'dimensions' | 'activePdf' | 'lockedPdf';

export class FileRefused extends Error {
  constructor(readonly refusal: FileRefusal) {
    super(refusal);
    this.name = 'FileRefused';
  }
}

const BY_EXTENSION: Record<string, SafeMime> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((b, i) => bytes[i] === b);

export function sniffType(bytes: Uint8Array): SafeMime | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  return null;
}

/** Width and height as the file's own header states them, without unpacking it. */
export function imageSize(bytes: Uint8Array, mime: SafeMime): [number, number] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png') return bytes.length >= 24 ? [view.getUint32(16), view.getUint32(20)] : null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Start-of-frame markers; C4, C8 and CC mean something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [view.getUint16(at + 7), view.getUint16(at + 5)];
    if (marker === 0xda) return null;
    at += marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8) ? 2 : 2 + view.getUint16(at + 2);
  }
  return null;
}

/** PDF names may spell any letter as #xx. */
const plainNames = (text: string) => text.replace(/#([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

const ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFiles?|XFA|RichMedia|SubmitForm|ImportData|GoToE|GoToR)(?![A-Za-z0-9])/;
const UNPACKED_MAX = 20 * 1024 * 1024;

async function inflate(data: Uint8Array, room: number): Promise<string> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > room) {
      await reader.cancel();
      throw new FileRefused('content');
    }
    chunks.push(value);
  }
  return new TextDecoder('latin1').decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

async function pdfRefusal(bytes: Uint8Array): Promise<FileRefusal | null> {
  // One character per byte, so positions in the text are positions in the file.
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  if (!text.slice(-4096).includes('%%EOF')) return 'content';
  // Stream bodies are packed bytes that spell anything by chance: only what is outside them is read,
  // plus the object streams, which hide dictionaries and so are unpacked.
  let outside = '';
  let from = 0;
  let room = UNPACKED_MAX;
  const opening = /stream\r?\n/g;
  for (let found = opening.exec(text); found; found = opening.exec(text)) {
    const body = found.index + found[0].length;
    const end = text.indexOf('endstream', body);
    if (end < 0) return 'content';
    const before = text.slice(from, found.index);
    outside += `${before}\n`;
    const dictionary = plainNames(before.slice(before.lastIndexOf(' obj') + 1));
    if (/\/ObjStm(?![A-Za-z])/.test(dictionary)) {
      if (!/\/FlateDecode/.test(dictionary) || /\/DecodeParms|\/ASCII|\/LZW/.test(dictionary)) return 'content';
      // The end of line before «endstream» is not part of the packed bytes.
      let inner: string | null = null;
      for (let cut = 0; cut <= 2 && inner === null; cut += 1) inner = await inflate(bytes.subarray(body, end - cut), room).catch(() => null);
      if (inner === null) return 'content';
      room -= inner.length;
      outside += `${inner}\n`;
    }
    from = end + 'endstream'.length;
    opening.lastIndex = from;
  }
  const names = plainNames(outside + text.slice(from));
  if (/\/Encrypt(?![A-Za-z])/.test(names)) return 'lockedPdf';
  return ACTIVE.test(names) ? 'activePdf' : null;
}

/** Why these bytes are refused, or null. `mime` is what they claim to be. */
export async function contentRefusal(bytes: Uint8Array, mime: SafeMime): Promise<FileRefusal | null> {
  if (!bytes.length) return 'empty';
  if (bytes.length > DOCUMENT_LIMITS.fileBytes) return 'size';
  if (sniffType(bytes) !== mime) return 'content';
  if (mime === 'application/pdf') return pdfRefusal(bytes);
  const size = imageSize(bytes, mime);
  if (!size || !size[0] || !size[1]) return 'content';
  return size[0] * size[1] > DOCUMENT_LIMITS.imagePixels ? 'dimensions' : null;
}

/** A chosen file's real type, or FileRefused. */
export async function inspectFile(file: File): Promise<SafeMime> {
  const mime = BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mime || (file.type && file.type.toLowerCase().replace('image/jpg', 'image/jpeg') !== mime)) throw new FileRefused('type');
  // Size first: a huge file is not read into memory.
  if (file.size > DOCUMENT_LIMITS.fileBytes) throw new FileRefused('size');
  const refusal = await contentRefusal(new Uint8Array(await file.arrayBuffer()), mime);
  if (refusal) throw new FileRefused(refusal);
  return mime;
}

/** A name safe to show and to download: no paths, control or direction characters. */
export function safeFileName(name: string, mime: SafeMime): string {
  const extension = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg';
  const stem = name
    .replace(/\.[^.]*$/, '')
    .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 80);
  return `${stem || 'document'}.${extension}`;
}

/** A stored file is offered for download only if it is one of the accepted kinds, inline. */
export const safeFileUrl = (url: string | undefined) =>
  url && /^data:(application\/pdf|image\/jpeg|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) ? url : undefined;
