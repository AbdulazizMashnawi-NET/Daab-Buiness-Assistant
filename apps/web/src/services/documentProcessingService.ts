// Reads files and runs a document through the server's extraction job (/api/documents/*).
import type { CloudProcessingResult } from '../types/business';
import { apiFetch, refusalMessage } from './apiFetch';
import { DOCUMENT_LIMITS } from './documentLimits';
import { TURNSTILE_REFUSED } from './turnstileProtocol';

export async function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read file preview.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Validates file format and size
 */
export function validateDocumentFile(file: File): string | null {
  const allowedTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
      return 'Unsupported file format. Supported formats: PDF, JPG, JPEG, PNG.';
    }
  }

  if (file.size > DOCUMENT_LIMITS.fileBytes) {
    return 'File size exceeds maximum allowed size (15MB).';
  }

  if (file.size === 0) {
    return 'File appears to be empty.';
  }

  return null;
}

export type DocumentErrorCode = 'refused' | 'unavailable' | 'tooLarge' | 'timeout' | 'failed' | 'unrecognized';

/** Why no data came out of a document. `refused` carries words already in the user's language. */
export class DocumentError extends Error {
  constructor(readonly code: DocumentErrorCode, message: string = code) {
    super(message);
    this.name = 'DocumentError';
  }
}

export interface DocumentPart {
  /** Base64, without the data URL prefix. */
  data: string;
  mimeType: string;
}

export interface ExtractOptions {
  fileName: string;
  signal?: AbortSignal;
  onSubmitted?: () => void;
  pollIntervalMs?: number;
  /** The server tries a busy model up to three times, 45 seconds each. */
  maxPollTimeMs?: number;
  fetchFn?: typeof fetch;
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const aborted = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal?.aborted) return aborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      aborted();
    };
    signal?.addEventListener('abort', stop, { once: true });
  });

/** Sends the pages of one document and waits for what the server read in them. */
export async function extractDocument(parts: DocumentPart[], { fileName, signal, onSubmitted, pollIntervalMs = 2000, maxPollTimeMs = 150_000, fetchFn }: ExtractOptions): Promise<CloudProcessingResult> {
  const size = parts.reduce((sum, p) => sum + p.data.length, 0);
  if (parts.length > DOCUMENT_LIMITS.pages || size > DOCUMENT_LIMITS.base64Chars) throw new DocumentError('tooLarge');

  const submitted = await apiFetch(
    '/api/documents/process',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: parts, fileName }), signal },
    fetchFn,
  );
  if (!submitted.ok) {
    const body = (await submitted.json().catch(() => ({}))) as { error?: string; code?: string };
    const words = refusalMessage(submitted.status) ?? (body.code === TURNSTILE_REFUSED ? body.error : undefined);
    if (words) throw new DocumentError('refused', words);
    throw new DocumentError(submitted.status === 413 ? 'tooLarge' : 'unavailable');
  }
  const { jobId } = (await submitted.json()) as { jobId: string };
  onSubmitted?.();

  const started = Date.now();
  while (Date.now() - started < maxPollTimeMs) {
    await wait(pollIntervalMs, signal);
    const res = await apiFetch(`/api/documents/jobs/${jobId}`, { signal }, fetchFn);
    // Jobs live in the server's memory: one that is gone will not come back.
    if (res.status === 404) throw new DocumentError('failed');
    if (!res.ok) continue;
    const job = (await res.json()) as CloudProcessingResult;
    if (job.status === 'completed') return job;
    if (job.status === 'failed') throw new DocumentError('failed');
  }
  throw new DocumentError('timeout');
}
