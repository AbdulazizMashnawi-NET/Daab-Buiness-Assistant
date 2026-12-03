// Turns an uploaded contract or invoice into fields to review. Only what the model read in the
// document comes out: when it cannot be read there is an error, never sample data.
import type { CloudProcessingResult, DocumentKind } from '../types/business';
import { DocumentError, extractDocument, fileToDataUrl, type DocumentPart } from './documentProcessingService';
import { FileRefused, inspectFile, safeFileName, type SafeMime } from './fileSafety';
import { shrinkImage } from './imageShrink';

export interface AnalyzedField {
  key: string;
  label: string;
  value: string | number;
  confidence: number;
  isMissing?: boolean;
  isLowConfidence?: boolean;
}

export interface AnalyzedFile {
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

/** The invoice's own sums, where the document shows them. */
export interface ExtractedAmounts {
  taxRate?: number;
  taxAmount?: number;
}

export interface DocumentAnalysisResponse {
  documentType: Exclude<DocumentKind, 'unknown'>;
  classificationConfidence: number;
  fields: AnalyzedField[];
  file: AnalyzedFile;
  amounts?: ExtractedAmounts;
  rawSummary?: string;
  obligations?: Array<{ description: string; responsibleParty: string; dueDate?: string }>;
  lineItems?: Array<{ description: string; quantity: number; unitPrice: number }>;
}

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onStage?: (stage: 'uploading' | 'analyzing' | 'structuring', progress: number) => void;
}

/** A picture sent to be read: sharp enough for small print, far smaller than a phone photo. */
const SENT_IMAGE_CHARS = 1_800_000;

type Read = { value?: unknown; confidence?: unknown; isMissing?: boolean; isLowConfidence?: boolean } | undefined;

/** What comes back from reading someone else's document is kept short. */
const text = (read: Read): string => {
  const value = String(read?.value ?? '').trim().slice(0, 500);
  return read?.isMissing || value === 'null' ? '' : value;
};

const amount = (read: Read): number | undefined => {
  const raw = text(read).replace(/,/g, '');
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : undefined;
};

const date = (read: Read): string => (/^\d{4}-\d{2}-\d{2}$/.test(text(read)) ? text(read) : '');

function field(key: string, read: Read, value: string | number | undefined): AnalyzedField {
  const missing = value === undefined || value === '';
  const confidence = missing ? 0 : Number(read?.confidence) || 0;
  return { key, label: key, value: value ?? 0, confidence, isMissing: missing, isLowConfidence: !missing && (read?.isLowConfidence === true || confidence < 0.75) };
}

/** The server's job result as the fields the review screen shows. */
export function toAnalysis(job: CloudProcessingResult, file: AnalyzedFile): DocumentAnalysisResponse {
  const invoice = job.kind === 'invoice';
  const data = (invoice ? job.invoiceData : job.contractData) as Record<string, any> | undefined;
  if ((!invoice && job.kind !== 'contract') || !data) throw new DocumentError('unrecognized');
  const words = (key: string, from: string) => field(key, data[from], text(data[from]));
  const day = (key: string, from: string) => field(key, data[from], date(data[from]));
  const total = invoice ? 'total' : 'totalValue';
  const fields = [
    words('titleOrNumber', invoice ? 'invoiceNumber' : 'title'),
    words('firstParty', invoice ? 'vendorName' : 'firstPartyName'),
    words('secondParty', invoice ? 'clientName' : 'secondPartyName'),
    ...(invoice ? [words('clientTaxId', 'clientTaxId')] : []),
    field('totalValue', data[total], amount(data[total])),
    words('currency', 'currency'),
    day('startDate', invoice ? 'issueDate' : 'startDate'),
    day('endDate', invoice ? 'dueDate' : 'endDate'),
  ];
  // A document with nothing readable in it is not a result.
  if (fields.every((f) => f.isMissing)) throw new DocumentError('unrecognized');
  const list = (value: unknown): Record<string, any>[] => (Array.isArray(value) ? value.slice(0, 100) : []);
  return {
    documentType: invoice ? 'invoice' : 'contract',
    classificationConfidence: Number(job.classificationConfidence) || 0,
    fields,
    file,
    rawSummary: String((job as { rawTextPreview?: unknown }).rawTextPreview ?? data.summary?.value ?? '') || undefined,
    ...(invoice
      ? {
          amounts: { taxRate: amount(data.taxRate), taxAmount: amount(data.taxAmount) },
          lineItems: list(data.lineItems)
            .map((item) => ({ description: text(item.description), quantity: amount(item.quantity) ?? 1, unitPrice: amount(item.unitPrice) ?? amount(item.amount) ?? 0 }))
            .filter((item) => item.description),
        }
      : {
          obligations: list(data.obligations)
            .map((o) => ({ description: text(o.description), responsibleParty: text(o.responsibleParty), dueDate: date(o.dueDate) || undefined }))
            .filter((o) => o.description),
        }),
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** An imported invoice's total split by the VAT the document shows; none is assumed. */
export function invoiceAmounts(total: number, found: ExtractedAmounts = {}) {
  let rate = found.taxRate ?? 0;
  if (rate > 0 && rate < 1) rate *= 100;
  if (found.taxRate === undefined && found.taxAmount && total > found.taxAmount) rate = (found.taxAmount / (total - found.taxAmount)) * 100;
  rate = round2(Math.max(0, rate));
  const subtotal = round2(total / (1 + rate / 100));
  return { taxRate: rate, subtotal, taxAmount: round2(total - subtotal) };
}

/** A picture is always redrawn before it leaves: only its pixels go, none of what else the file carried. */
async function toPart(file: File, mime: SafeMime): Promise<DocumentPart & { url: string }> {
  const url = mime === 'application/pdf' ? await fileToDataUrl(file) : await shrinkImage(file, SENT_IMAGE_CHARS);
  if (!url) throw new FileRefused('content');
  const data = url.slice(url.indexOf(',') + 1);
  const mimeType = mime === 'application/pdf' ? mime : 'image/jpeg';
  return { data, mimeType, url: `data:${mimeType};base64,${data}` };
}

export async function analyze(file: File, options: AnalyzeOptions = {}): Promise<DocumentAnalysisResponse> {
  options.onStage?.('uploading', 20);
  const mime = await inspectFile(file);
  const { url, ...part } = await toPart(file, mime);
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const fileName = safeFileName(file.name, part.mimeType as SafeMime);
  const job = await extractDocument(part, { fileName, signal: options.signal, onSubmitted: () => options.onStage?.('analyzing', 60) });
  options.onStage?.('structuring', 95);
  return toAnalysis(job, { fileName, mimeType: part.mimeType, size: file.size, dataUrl: url });
}
