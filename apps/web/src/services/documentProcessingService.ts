import type { CloudProcessingResult, DocumentProcessingStatus } from '../types/business';
import { apiFetch, refusalMessage } from './apiFetch';

export interface DocumentUploadOptions {
  file: File;
  onProgress?: (progressPercent: number) => void;
  onStatusChange?: (status: DocumentProcessingStatus, jobId?: string) => void;
  pollIntervalMs?: number;
  maxPollTimeMs?: number;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        resolve(result.slice(commaIdx + 1));
      } else {
        resolve(result);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function fileToDataUrl(file: File): Promise<string> {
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

  const maxBytes = 15 * 1024 * 1024; // 15MB
  if (file.size > maxBytes) {
    return 'File size exceeds maximum allowed size (15MB).';
  }

  if (file.size === 0) {
    return 'File appears to be empty.';
  }

  return null;
}

/**
 * Submits document to the Cloud Document Processing API and polls until job finishes
 */
export async function submitDocumentForProcessing({
  file,
  onProgress,
  onStatusChange,
  pollIntervalMs = 2000,
  maxPollTimeMs = 60000,
}: DocumentUploadOptions): Promise<CloudProcessingResult> {
  const validationError = validateDocumentFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(10);
  const fileBase64 = await fileToBase64(file);
  const fileDataUrl = await fileToDataUrl(file);

  onProgress?.(25);

  // Submit job to Cloud API
  const submitRes = await apiFetch('/api/documents/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileBase64,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/pdf',
    }),
  });

  if (!submitRes.ok) {
    const errData = await submitRes.json().catch(() => ({}));
    throw new Error(refusalMessage(submitRes.status) || errData.error || `Upload failed with status ${submitRes.status}`);
  }

  const { jobId } = (await submitRes.json()) as { jobId: string };
  onStatusChange?.('queued', jobId);
  onProgress?.(45);

  // Poll for completion
  const startTime = Date.now();
  let progressStep = 45;

  while (Date.now() - startTime < maxPollTimeMs) {
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    progressStep = Math.min(progressStep + 10, 92);
    onProgress?.(progressStep);

    const pollRes = await apiFetch(`/api/documents/jobs/${jobId}`);
    if (!pollRes.ok) {
      continue;
    }

    const jobData: CloudProcessingResult = await pollRes.json();
    onStatusChange?.(jobData.status, jobId);

    if (jobData.status === 'completed') {
      onProgress?.(100);
      return {
        ...jobData,
        fileDataUrl,
      };
    }

    if (jobData.status === 'failed') {
      throw new Error(jobData.error || 'Cloud document processing failed.');
    }
  }

  onStatusChange?.('failed', jobId);
  throw new Error('Document processing timed out. Please try again.');
}
