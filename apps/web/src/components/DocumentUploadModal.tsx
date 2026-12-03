import { useState, useRef, useEffect, type DragEvent } from 'react';
import {
  AlertCircle,
  FileText,
  Upload,
  Camera,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useDauobDraft } from '../hooks/useDauobDraft';
import { analyze, invoiceAmounts, type AnalyzedField, type DocumentAnalysisResponse } from '../services/documentAnalysis';
import { DocumentError, fileToDataUrl } from '../services/documentProcessingService';
import { FileRefused, inspectFile, safeFileName, type FileRefusal, type SafeMime } from '../services/fileSafety';
import { shrinkImage } from '../services/imageShrink';
import { RECORD_FILE_CHARS, toAttachment } from '../services/attachments';
import type {
  ArchivedDocument,
  Contract,
  DocumentAttachment,
  DocumentKind,
  Invoice,
} from '../types/business';
import { BandsLoader } from '../ui/BandsLoader';
import { Button } from '../ui/Button';
import { IconDauob } from '../ui/icons';
import { Seal } from '../ui/Seal';
import { Segmented } from '../ui/Segmented';
import { TextField } from '../ui/TextField';
import { ConfirmDialog } from './ConfirmDialog';
import { ResponsiveModal } from './ResponsiveModal';
import { TASK_PILL } from './TaskFormFields';

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  onArchiveDocuments: (
    docs: Array<Omit<ArchivedDocument, 'id' | 'ownerId' | 'uploadedAt'>>
  ) => ArchivedDocument[];
  onConfirmContract: (contract: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => void;
  onConfirmInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => void;
  onAskDauob?: (query: string) => void;
  /** Opens the empty form, for a document that was refused. */
  onManualEntry: (kind: 'invoice' | 'contract') => void;
}

type ModalStep = 'upload' | 'processing' | 'review' | 'confirmed';
type ImportMethod = 'file' | 'camera';

/** The one document chosen: only after it passed the checks. */
interface Staged {
  file: File;
  name: string;
  mime: SafeMime;
  previewUrl: string;
  fromCamera: boolean;
}

const blockedPdf = (refusal: FileRefusal) => refusal === 'activePdf' || refusal === 'lockedPdf';

const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function DocumentUploadModal({
  open,
  onClose,
  onArchiveDocuments,
  onConfirmContract,
  onConfirmInvoice,
  onAskDauob,
  onManualEntry,
}: DocumentUploadModalProps) {
  const { t } = useLanguage();
  const I = t.business.importer;

  const [importMethod, setImportMethod] = useState<ImportMethod>('file');
  const [step, setStep] = useState<ModalStep>('upload');
  const [staged, setStaged] = useState<Staged | null>(null);
  /** True while a chosen file is being checked. */
  const [checking, setChecking] = useState(false);
  const checkRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const [processStage, setProcessStage] = useState<'uploading' | 'analyzing' | 'structuring'>('uploading');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<DocumentAnalysisResponse | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Files whose content was too large to keep with the saved record. */
  const [notKept, setNotKept] = useState<string[]>([]);

  /** Whether sending the same file again could end differently. */
  const [canRetry, setCanRetry] = useState(false);
  /** A PDF refused for what it carries: a screenshot or typing it in still works. */
  const [offerFallback, setOfferFallback] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  // The document goes to the AI: the same consent as the rest of Dauob.
  const { ensureConsent, consentModal } = useDauobDraft(null);

  // Camera states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Editable review states
  const [reviewKind, setReviewKind] = useState<Exclude<DocumentKind, 'unknown'>>('contract');
  const [editableFields, setEditableFields] = useState<AnalyzedField[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open || importMethod !== 'camera' || step !== 'upload' || staged) {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, importMethod, step, staged]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(I.cameraUnavailable);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError(I.cameraDenied);
    }
  };

  const handleCapturePage = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) void handleAddFiles([new File([blob], 'scan.jpg', { type: 'image/jpeg' })], true);
      },
      'image/jpeg',
      0.9
    );
  };

  /** Takes one file, and only after its content passed the checks. A refused one changes nothing. */
  const handleAddFiles = async (fileList: FileList | File[], fromCamera = false) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setError(null);
    setCanRetry(false);
    setOfferFallback(false);
    if (files.length > 1) {
      setError(I.refusals.oneOnly);
      return;
    }
    const [file] = files;
    const ticket = ++checkRef.current;
    setChecking(true);
    try {
      const mime = await inspectFile(file);
      // A picture is shown redrawn: what the browser cannot open is refused here.
      const previewUrl = mime === 'application/pdf' ? (await fileToDataUrl(file)).replace(/^data:[^,]*,/, 'data:application/pdf;base64,') : await shrinkImage(file, 1_800_000);
      if (!previewUrl) throw new FileRefused('content');
      if (ticket === checkRef.current) setStaged({ file, name: safeFileName(file.name, mime), mime, previewUrl, fromCamera });
    } catch (err) {
      if (ticket !== checkRef.current) return;
      setError(err instanceof FileRefused ? I.refusals[err.refusal] : I.processFailed);
      setOfferFallback(err instanceof FileRefused && blockedPdf(err.refusal));
    } finally {
      if (ticket === checkRef.current) setChecking(false);
    }
  };

  const removeStaged = () => {
    setStaged(null);
    setError(null);
    setCanRetry(false);
    setOfferFallback(false);
  };

  /** Back to choosing: the camera again for a photo, the file dialog for a file. */
  const replaceStaged = () => {
    if (!staged?.fromCamera) {
      fileInputRef.current?.click();
      return;
    }
    removeStaged();
    setImportMethod('camera');
    void startCamera();
  };

  const enterManually = (kind: 'invoice' | 'contract') => {
    removeStaged();
    onClose();
    onManualEntry(kind);
  };

  const handleDrag = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    void handleAddFiles(e.dataTransfer.files);
  };

  const handleStartProcessing = async () => {
    if (!staged || checking) return;
    stopCamera();
    setError(null);
    setCanRetry(false);
    setOfferFallback(false);
    if (!(await ensureConsent())) {
      setError(I.errors.consent);
      return;
    }
    setStep('processing');
    setProcessStage('uploading');
    setUploadProgress(15);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await analyze(staged.file, {
        signal: controller.signal,
        onStage: (stage, pct) => {
          setProcessStage(stage);
          setUploadProgress(pct);
        },
      });

      setAnalysisResult(res);
      setReviewKind(res.documentType);
      setEditableFields(res.fields.map((f) => ({ ...f })));
      setZoomPercent(100);
      setStep('review');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('upload');
        return;
      }
      // A server's own words are English: each kind of failure has ours.
      const code = err instanceof DocumentError ? err.code : null;
      const refused = err instanceof FileRefused ? err.refusal : null;
      setError(refused ? I.refusals[refused] : code === 'refused' ? err.message : code ? I.errors[code] : I.processFailed);
      setCanRetry(!refused && (!code || code === 'unavailable' || code === 'timeout' || code === 'failed'));
      setOfferFallback(refused !== null && blockedPdf(refused));
      setStep('upload');
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelProcessing = () => {
    abortControllerRef.current?.abort();
    setStep('upload');
  };

  const handleUpdateFieldValue = (key: string, nextValue: string | number) => {
    setEditableFields((prev) =>
      prev.map((f) => {
        if (f.key !== key) return f;
        const isEmpty = String(nextValue).trim() === '';
        return {
          ...f,
          value: nextValue,
          isMissing: isEmpty,
        };
      })
    );
  };

  const getFieldVal = (key: string, fallback: string | number = ''): string | number => {
    const found = editableFields.find((f) => f.key === key);
    return found ? found.value : fallback;
  };

  /** The document as it will be kept. */
  const kept = async (): Promise<DocumentAttachment[]> => (staged ? [await toAttachment(staged.file, RECORD_FILE_CHARS)] : []);

  const finish = () => {
    onClose();
    setStep('upload');
    setStaged(null);
    setAnalysisResult(null);
    setNotKept([]);
  };

  const handleConfirmAndSave = async () => {
    if (!analysisResult || saving) return;
    setSaving(true);
    const attachments = await kept();

    // The archive lists the originals; their content is kept once, on the record.
    const archived = onArchiveDocuments(
      attachments.map((a) => ({ fileName: a.name, fileSize: a.size, mimeType: a.mimeType, status: 'linked', linkedRecordType: reviewKind }))
    );

    const sourceDocumentIds = archived.map((a) => a.id);
    const titleOrNumber = String(getFieldVal('titleOrNumber', staged?.name || 'Imported Record'));
    const firstParty = String(getFieldVal('firstParty', 'First Party'));
    const secondParty = String(getFieldVal('secondParty', 'Second Party'));
    const totalValue = Number(getFieldVal('totalValue', 0)) || 0;
    const currency = String(getFieldVal('currency', 'SAR')) || 'SAR';
    const startDate = String(getFieldVal('startDate', new Date().toISOString().slice(0, 10)));
    const endDate = String(getFieldVal('endDate', ''));

    if (reviewKind === 'invoice') {
      const { subtotal: subtotalVal, taxAmount: taxAmountVal, taxRate } = invoiceAmounts(totalValue, analysisResult.amounts);
      onConfirmInvoice({
        invoiceNumber: titleOrNumber || `INV-${Date.now()}`,
        status: 'draft',
        isImported: true,
        sourceDocumentIds,
        vendor: { name: firstParty, role: 'vendor' },
        client: { name: secondParty, role: 'client', taxId: String(getFieldVal('clientTaxId', '')) || undefined },
        issueDate: startDate || new Date().toISOString().slice(0, 10),
        dueDate: endDate || new Date().toISOString().slice(0, 10),
        items: analysisResult.lineItems?.length
          ? analysisResult.lineItems.map((it, idx) => ({ id: `item_${idx}`, ...it, taxRate, amount: it.quantity * it.unitPrice }))
          : [{ id: 'item_1', description: I.importedItem, quantity: 1, unitPrice: subtotalVal, taxRate, amount: subtotalVal }],
        subtotal: subtotalVal,
        discount: 0,
        taxRate,
        taxAmount: taxAmountVal,
        total: totalValue,
        amountPaid: 0,
        remainingBalance: totalValue,
        currency,
        paymentHistory: [],
        attachments,
      });
    } else {
      onConfirmContract({
        title: titleOrNumber,
        contractType: 'service',
        status: 'draft',
        isImported: true,
        sourceDocumentIds,
        firstParty: { name: firstParty, role: 'vendor' },
        secondParty: { name: secondParty, role: 'client' },
        financialTerms: { totalValue, currency },
        startDate: startDate || new Date().toISOString().slice(0, 10),
        endDate: endDate || null,
        obligations: analysisResult.obligations?.map((ob, idx) => ({
          id: `ob_${idx}`,
          description: ob.description,
          responsibleParty: ob.responsibleParty,
          dueDate: ob.dueDate,
          completed: false,
        })) || [],
        clauses: [],
        relatedInvoiceIds: [],
        notes: analysisResult.rawSummary,
        attachments,
      });
    }

    const lost = attachments.filter((a) => !a.dataUrl).map((a) => a.name);
    setNotKept(lost);
    setSaving(false);
    setStep('confirmed');
    // A warning about a file waits to be read.
    if (!lost.length) window.setTimeout(finish, 900);
  };

  const handleRejectConfirmed = async () => {
    // Preserve original files in Document Archive even when extraction is rejected
    if (staged) {
      const originals = await kept();
      onArchiveDocuments(originals.map((a) => ({ fileName: a.name, fileSize: a.size, mimeType: a.mimeType, dataUrl: a.dataUrl, status: 'archived' })));
    }
    setConfirmRejectOpen(false);
    setAnalysisResult(null);
    setStaged(null);
    setStep('upload');
    onClose();
  };

  const uncertainOrMissingFields = editableFields.filter(
    (f) => f.isMissing || String(f.value).trim() === '' || f.isLowConfidence || f.confidence < 0.75
  );

  // Closing while processing also stops the request; closing after a save starts over.
  const handleClose = () => {
    abortControllerRef.current?.abort();
    if (step === 'confirmed') finish();
    else onClose();
  };

  const primaryPill = `${TASK_PILL} bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-50`;
  const outlinePill = `${TASK_PILL} border border-ink text-ink`;
  const toolButton =
    'daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-pill text-ink transition-colors hover:bg-surface-raised disabled:opacity-30 motion-reduce:transition-none';
  const previewFile = analysisResult?.file;
  const thumbnail = staged && (
    <span className="flex size-[88px] shrink-0 items-center justify-center overflow-hidden rounded-field border border-line bg-tint text-on-tint">
      {staged.mime === 'application/pdf' ? <FileText size={32} strokeWidth={1.6} aria-hidden="true" /> : <img src={staged.previewUrl} alt="" className="size-full object-cover" />}
    </span>
  );
  const fieldLabel = (f: AnalyzedField) => I.fieldLabels[reviewKind][f.key] ?? f.label;

  return (
    <>
      <ResponsiveModal
        confirm
        open={open}
        onClose={handleClose}
        disabled={confirmRejectOpen || Boolean(consentModal)}
        titleId="document-import-title"
        title={I.title}
        closeAriaLabel={t.privacyModal.closeAria}
        maxWidthClass={step === 'review' ? 'max-w-5xl' : 'max-w-[640px]'}
        icon={
          <span aria-hidden="true" className="flex size-[52px] items-center justify-center rounded-[16px] bg-tint text-on-tint">
            <Upload size={22} strokeWidth={1.6} />
          </span>
        }
      >
        <div className="flex flex-col gap-[var(--space-4)]">
          <p className="font-body text-[1rem] leading-[1.7] text-ink-muted">{I.subtitle}</p>

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-field bg-danger-bg px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] text-danger">
              <span className="flex min-w-0 items-center gap-[var(--space-2)]">
                <AlertCircle size={18} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{error}</span>
              </span>
              {canRetry && staged && (
                <Button variant="secondary" onClick={() => void handleStartProcessing()}>
                  {I.retry}
                </Button>
              )}
            </div>
          )}

          {step === 'upload' && offerFallback && (
            <div className="flex flex-col gap-[var(--space-2)]">
              <div className="flex flex-wrap gap-[var(--space-2)]">
                <Button variant="secondary" onClick={() => screenshotInputRef.current?.click()} icon={<Upload size={18} strokeWidth={1.6} aria-hidden="true" />}>{I.uploadScreenshot}</Button>
                <Button variant="secondary" onClick={() => enterManually('invoice')}>{I.manualInvoice}</Button>
                <Button variant="secondary" onClick={() => enterManually('contract')}>{I.manualContract}</Button>
              </div>
              <p className="font-body text-[13px] text-ink-muted">{I.fallbackHint}</p>
              {/* No «capture»: a phone must offer its saved screenshots, not only the camera. */}
              <input
                ref={screenshotInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                onChange={(e) => {
                  if (e.target.files) void handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          )}

          {step === 'upload' && (
            <>
              {/* Outside the choosing area, so «replace» works with a file already chosen. */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  if (e.target.files) void handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              {checking && (
                <div role="status" className="flex items-center justify-center gap-[var(--space-3)] rounded-card bg-surface p-[var(--space-5)]">
                  <BandsLoader size={24} />
                  <p className="font-body text-[14px] text-ink">{I.checking}</p>
                </div>
              )}

              {/* The chosen document: that it arrived, what it looks like, and what comes next. */}
              {staged && !checking && (
                <div role="status" className="daab-msg flex flex-col gap-[var(--space-3)] rounded-card border border-success bg-surface p-[var(--space-4)]">
                  <p className="flex items-center gap-[var(--space-2)] font-display text-[17px] font-semibold text-success">
                    <Seal key={staged.name + staged.file.lastModified} size={32} />
                    {staged.fromCamera ? I.captured : I.added}
                  </p>
                  <div className="flex items-center gap-[var(--space-3)]">
                    {thumbnail}
                    <div className="flex min-w-0 flex-col gap-[var(--space-1)]">
                      <bdi className="truncate font-body text-[14px] font-medium text-ink">{staged.name}</bdi>
                      <span dir="ltr" className="self-start font-mono text-[12px] text-ink-muted">{fileSize(staged.file.size)}</span>
                      <span className="font-body text-[13px] text-ink-muted">{I.notSentYet}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-[var(--space-2)]">
                    <Button variant="secondary" onClick={replaceStaged}>{staged.fromCamera ? I.retake : I.replaceFile}</Button>
                    <Button variant="secondary" onClick={removeStaged} icon={<Trash2 size={18} strokeWidth={1.6} aria-hidden="true" />}>{I.removeFile}</Button>
                  </div>
                </div>
              )}

              {!staged && !checking && (
              <>
              <Segmented<ImportMethod>
                fullWidth
                label={I.methodLabel}
                value={importMethod}
                options={[
                  { value: 'file', label: I.tabFile, icon: <Upload size={18} strokeWidth={1.6} aria-hidden="true" /> },
                  { value: 'camera', label: I.tabCamera, icon: <Camera size={18} strokeWidth={1.6} aria-hidden="true" /> },
                ]}
                onChange={(next) => {
                  setImportMethod(next);
                  if (next === 'camera') void startCamera();
                }}
              />

              {importMethod === 'file' && (
                <div
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center gap-[var(--space-4)] rounded-card border-2 border-dashed p-[var(--space-6)] text-center transition-colors motion-reduce:transition-none min-[600px]:flex-row min-[600px]:text-start ${
                    dragActive ? 'border-brand bg-tint' : 'border-ink-muted/50 bg-surface'
                  }`}
                >
                  <span aria-hidden="true" className="flex size-[56px] shrink-0 items-center justify-center rounded-[18px] bg-tint text-on-tint">
                    <Upload size={26} strokeWidth={1.6} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-1)]">
                    <p className="font-display text-[17px] font-semibold text-ink">{I.dropzoneTitle}</p>
                    <p className="font-body text-[13px] text-ink-muted">{I.dropzoneHint}</p>
                  </div>
                  <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                    {I.chooseFile}
                  </Button>
                </div>
              )}

              {importMethod === 'camera' && (
                <div className="flex flex-col gap-[var(--space-3)]">
                  <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-card bg-sidebar dark:border dark:border-line">
                    {cameraActive ? (
                      <>
                        <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" />
                        <div className="pointer-events-none absolute inset-6 flex items-end justify-center rounded-field border-2 border-dashed border-brand pb-[var(--space-2)]">
                          <span className="rounded-pill bg-sidebar px-[var(--space-3)] py-[var(--space-1)] font-body text-[13px] text-on-dark">{I.alignGuide}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-[var(--space-3)] p-[var(--space-6)] text-center">
                        <Camera size={32} strokeWidth={1.6} className="text-on-dark-muted" aria-hidden="true" />
                        <p className="max-w-[340px] font-body text-[14px] text-on-dark">{cameraError || I.alignGuide}</p>
                        <div className="flex flex-wrap justify-center gap-[var(--space-2)]">
                          <Button variant="secondary" onClick={() => void startCamera()}>
                            {I.startCamera}
                          </Button>
                          <Button variant="secondary" onClick={() => cameraFallbackInputRef.current?.click()}>
                            {I.deviceCapture}
                          </Button>
                          <input
                            ref={cameraFallbackInputRef}
                            type="file"
                            accept="image/jpeg,image/png"
                            capture="environment"
                            onChange={(e) => {
                              if (e.target.files) void handleAddFiles(e.target.files, true);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {cameraActive && (
                    <Button variant="dark" className="self-center" icon={<Camera size={18} strokeWidth={1.6} aria-hidden="true" />} onClick={handleCapturePage}>
                      {I.capturePage}
                    </Button>
                  )}
                </div>
              )}

              </>
              )}
            </>
          )}

          {step === 'processing' && (
            <div role="status" className="flex flex-col items-center gap-[var(--space-4)] py-[var(--space-6)] text-center">
              {thumbnail}
              {staged && <bdi className="max-w-full truncate font-body text-[13px] text-ink-muted">{staged.name}</bdi>}
              <BandsLoader size={40} />
              <p className="font-display text-[17px] font-semibold text-ink">{I.stages[processStage]}</p>
              <div className="h-2 w-64 max-w-full overflow-hidden rounded-pill bg-surface">
                <div className="h-full bg-brand transition-[width] duration-[var(--dur-base)] ease-[var(--ease-out)] motion-reduce:transition-none" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}

          {step === 'review' && analysisResult && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
                <p className="font-body text-[14px] text-ink">
                  {I.classified(analysisResult.documentType === 'invoice', Math.round(analysisResult.classificationConfidence * 100))}
                </p>
                <div className="flex items-center gap-[var(--space-2)]">
                  <span className="font-body text-[14px] text-ink-muted">{I.saveAs}</span>
                  <Segmented<'contract' | 'invoice'>
                    label={I.saveAs}
                    value={reviewKind}
                    options={[
                      { value: 'contract', label: I.asContract },
                      { value: 'invoice', label: I.asInvoice },
                    ]}
                    onChange={setReviewKind}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-[var(--space-4)] lg:grid-cols-2">
                {/* Original document preview with zoom and page navigation */}
                <div className="flex max-h-[480px] min-h-[320px] min-w-0 flex-col overflow-hidden rounded-card bg-surface">
                  <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] border-b border-line px-[var(--space-3)] py-[var(--space-1)]">
                    <bdi className="min-w-0 truncate font-body text-[13px] text-ink-muted">{previewFile?.fileName}</bdi>
                    <div className="flex shrink-0 items-center">
                      <button type="button" onClick={() => setZoomPercent((z) => Math.max(50, z - 25))} aria-label={I.zoomOut} className={toolButton}>
                        <ZoomOut size={18} strokeWidth={1.6} aria-hidden="true" />
                      </button>
                      <span dir="ltr" className="font-mono text-[12px] text-ink-muted">{zoomPercent}%</span>
                      <button type="button" onClick={() => setZoomPercent((z) => Math.min(200, z + 25))} aria-label={I.zoomIn} className={toolButton}>
                        <ZoomIn size={18} strokeWidth={1.6} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-1 items-center justify-center overflow-auto p-[var(--space-2)]">
                    {previewFile?.mimeType === 'application/pdf' ? (
                      <iframe src={previewFile.dataUrl} title={previewFile.fileName} className="h-[380px] w-full rounded-[10px] border-0 bg-surface-raised" />
                    ) : (
                      <img src={previewFile?.dataUrl} alt={previewFile?.fileName} style={{ width: `${zoomPercent}%`, maxWidth: 'none' }} className="rounded-[10px] object-contain" />
                    )}
                  </div>
                </div>

                {/* Editable extracted fields and Dauob's note */}
                <div className="flex min-w-0 flex-col gap-[var(--space-3)]">
                  {editableFields.map((field) => {
                    const isEmpty = String(field.value).trim() === '';
                    const isMissing = Boolean(field.isMissing) || isEmpty;
                    const isLow = !isMissing && (Boolean(field.isLowConfidence) || field.confidence < 0.75);
                    const isNumber = typeof field.value === 'number';
                    const isDate = !isNumber && field.key.toLowerCase().includes('date');
                    return (
                      <TextField
                        key={field.key}
                        label={
                          <span className="flex items-center gap-[var(--space-2)]">
                            {fieldLabel(field)}
                            {(isMissing || isLow) && (
                              <span className={`rounded-pill px-[var(--space-2)] text-[12px] ${isMissing ? 'bg-danger-bg text-danger' : 'bg-tint text-on-tint'}`}>
                                {isMissing ? I.missing : I.lowConfidence(Math.round(field.confidence * 100))}
                              </span>
                            )}
                          </span>
                        }
                        error={isMissing ? I.missingHint : undefined}
                        type={isNumber ? 'number' : isDate ? 'date' : 'text'}
                        ltrValue={isNumber || isDate}
                        value={field.value}
                        onChange={(e) => handleUpdateFieldValue(field.key, isNumber ? Number(e.target.value) : e.target.value)}
                      />
                    );
                  })}

                  <div className="flex flex-col items-start gap-[var(--space-2)] rounded-card bg-tint p-[var(--space-4)] text-on-tint">
                    <p className="flex items-center gap-[var(--space-2)] font-display text-[15px] font-semibold">
                      <IconDauob size={18} />
                      {I.dauobExplainTitle}
                    </p>
                    <p className="font-body text-[14px] leading-[1.7]">
                      {uncertainOrMissingFields.length === 0 ? I.allClear : I.checkFields(uncertainOrMissingFields.map(fieldLabel))}
                    </p>
                    {onAskDauob && (
                      <Button variant="secondary" onClick={() => onAskDauob(I.dauobQuery(String(getFieldVal('titleOrNumber', ''))))}>
                        {I.askDauob}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 'confirmed' && (
            <div role="status" className="flex flex-col items-center gap-[var(--space-3)] py-[var(--space-6)] text-center">
              <Seal size={56} />
              <p className="font-display text-[17px] font-semibold text-ink">{I.saved}</p>
              {notKept.length > 0 && (
                <>
                  <p className="max-w-[420px] font-body text-[14px] leading-[1.7] text-danger">{I.originalNotKept(notKept.join('، '))}</p>
                  <Button variant="secondary" onClick={finish}>{t.privacyModal.closeAria}</Button>
                </>
              )}
            </div>
          )}

          {step !== 'confirmed' && (
            <div className="flex flex-col gap-[10px] pt-[var(--space-2)] min-[600px]:flex-row">
              {step === 'upload' && (
                <>
                  <button type="button" disabled={!staged || checking} onClick={() => void handleStartProcessing()} className={primaryPill}>
                    {I.processBtn}
                  </button>
                  <button type="button" onClick={handleClose} className={outlinePill}>
                    {t.header.cancel}
                  </button>
                </>
              )}
              {step === 'processing' && (
                <button type="button" onClick={handleCancelProcessing} className={outlinePill}>
                  {I.cancelProcessing}
                </button>
              )}
              {step === 'review' && (
                <>
                  <button type="button" disabled={saving} onClick={() => void handleConfirmAndSave()} className={primaryPill}>
                    {I.confirmBtn}
                  </button>
                  <button type="button" onClick={() => setConfirmRejectOpen(true)} className={outlinePill}>
                    {I.rejectBtn}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </ResponsiveModal>

      {consentModal}

      <ConfirmDialog
        open={confirmRejectOpen}
        title={I.rejectBtn}
        body={I.rejectConfirm}
        confirmLabel={I.rejectBtn}
        cancelLabel={t.header.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        onConfirm={() => void handleRejectConfirmed()}
        onCancel={() => setConfirmRejectOpen(false)}
      />
    </>
  );
}
