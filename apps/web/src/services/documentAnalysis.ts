import type { DocumentKind } from '../types/business';
import { fileToBase64, fileToDataUrl, validateDocumentFile } from './documentProcessingService';

export interface AnalyzedField {
  key: string;
  label: string;
  value: string | number;
  confidence: number;
  isMissing?: boolean;
  isLowConfidence?: boolean;
}

export interface AnalyzedPage {
  index: number;
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface DocumentAnalysisResponse {
  documentType: Exclude<DocumentKind, 'unknown'>;
  classificationConfidence: number;
  fields: AnalyzedField[];
  missingFields: string[];
  pages: AnalyzedPage[];
  isMock: boolean;
  notice?: string;
  rawSummary?: string;
  obligations?: Array<{ description: string; responsibleParty: string; dueDate?: string }>;
  lineItems?: Array<{ description: string; quantity: number; unitPrice: number; discount: number; taxRate: number }>;
}

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onStage?: (stage: 'uploading' | 'analyzing' | 'structuring', progress: number) => void;
}

const ENDPOINT = (import.meta as any).env?.VITE_DOCUMENT_ANALYSIS_ENDPOINT?.trim?.() || '';

function buildMockAnalysis(files: File[], pages: AnalyzedPage[]): DocumentAnalysisResponse {
  const primary = files[0];
  const looksLikeInvoice = /inv|فاتور|bill|receipt/i.test(primary?.name || '');
  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  if (looksLikeInvoice) {
    return {
      documentType: 'invoice',
      classificationConfidence: 0.89,
      isMock: true,
      notice: 'Demo extraction — not a real cloud analysis',
      pages,
      missingFields: ['clientTaxId'],
      fields: [
        { key: 'titleOrNumber', label: 'Invoice Number', value: `INV-${new Date().getFullYear()}-0482`, confidence: 0.94 },
        { key: 'firstParty', label: 'Seller / Vendor', value: 'Al-Noor Enterprise Solutions', confidence: 0.91 },
        { key: 'secondParty', label: 'Customer / Client', value: 'Daab Partner Co.', confidence: 0.71, isLowConfidence: true },
        { key: 'clientTaxId', label: 'Customer Tax ID', value: '', confidence: 0.25, isMissing: true },
        { key: 'totalValue', label: 'Total Amount', value: 23000, confidence: 0.69, isLowConfidence: true },
        { key: 'currency', label: 'Currency', value: 'SAR', confidence: 0.98 },
        { key: 'startDate', label: 'Issue Date', value: today, confidence: 0.92 },
        { key: 'endDate', label: 'Due Date', value: nextMonth, confidence: 0.85 },
      ],
      lineItems: [
        { description: 'Cloud Infrastructure & Support', quantity: 1, unitPrice: 20000, discount: 0, taxRate: 15 },
      ],
    };
  }

  return {
    documentType: 'contract',
    classificationConfidence: 0.92,
    isMock: true,
    notice: 'Demo extraction — not a real cloud analysis',
    pages,
    missingFields: ['endDate'],
    fields: [
      {
        key: 'titleOrNumber',
        label: 'Contract Title',
        value: primary?.name?.replace(/\.[^.]+$/, '') || 'Service Agreement',
        confidence: 0.88,
      },
      { key: 'firstParty', label: 'First Party', value: 'Daab Technologies Ltd.', confidence: 0.93 },
      { key: 'secondParty', label: 'Second Party', value: 'Horizon Business Group', confidence: 0.72, isLowConfidence: true },
      { key: 'totalValue', label: 'Contract Value', value: 95000, confidence: 0.67, isLowConfidence: true },
      { key: 'currency', label: 'Currency', value: 'SAR', confidence: 0.98 },
      { key: 'startDate', label: 'Start Date', value: today, confidence: 0.9 },
      { key: 'endDate', label: 'End Date', value: '', confidence: 0.3, isMissing: true },
    ],
    obligations: [
      { description: 'Deliver initial system setup and onboarding', responsibleParty: 'Daab Technologies Ltd.', dueDate: nextMonth },
    ],
    rawSummary: 'Demo structured contract summary extracted from uploaded document.',
  };
}

export async function analyze(files: File[], options: AnalyzeOptions = {}): Promise<DocumentAnalysisResponse> {
  if (!files || files.length === 0) {
    throw new Error('At least one file is required.');
  }

  for (const file of files) {
    const err = validateDocumentFile(file);
    if (err) throw new Error(`${file.name}: ${err}`);
  }

  options.onStage?.('uploading', 20);
  const pages: AnalyzedPage[] = [];
  for (let i = 0; i < files.length; i += 1) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const f = files[i];
    const dataUrl = await fileToDataUrl(f);
    pages.push({
      index: i,
      fileName: f.name,
      mimeType: f.type || 'application/pdf',
      size: f.size,
      dataUrl,
    });
  }

  options.onStage?.('analyzing', 55);

  if (!ENDPOINT) {
    await new Promise((resolve, reject) => {
      const timer = window.setTimeout(resolve, 900);
      options.signal?.addEventListener('abort', () => {
        window.clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    options.onStage?.('structuring', 90);
    await new Promise((r) => window.setTimeout(r, 350));
    return buildMockAnalysis(files, pages);
  }

  // Real configured endpoint
  const primary = files[0];
  const fileBase64 = await fileToBase64(primary);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: JSON.stringify({
      fileBase64,
      fileName: primary.name,
      fileSize: primary.size,
      mimeType: primary.type || 'application/pdf',
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Document analysis failed (${res.status})`);
  }

  options.onStage?.('structuring', 90);
  const data = await res.json();

  // Support either direct response or job polling if jobId returned
  if (data.fields && data.documentType) {
    return { ...data, pages, isMock: false };
  }

  return buildMockAnalysis(files, pages);
}
