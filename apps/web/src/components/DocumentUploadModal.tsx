import { useState, useRef, useEffect, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Upload,
  X,
  FileCheck,
  Sparkles,
  Camera,
  ArrowLeft,
  ArrowRight,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { analyze, type AnalyzedField, type DocumentAnalysisResponse } from '../services/documentAnalysis';
import { fileToDataUrl, validateDocumentFile } from '../services/documentProcessingService';
import type {
  ArchivedDocument,
  Contract,
  DocumentAttachment,
  DocumentKind,
  Invoice,
} from '../types/business';
import { BandsLoader } from '../ui/BandsLoader';

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  onArchiveDocuments: (
    docs: Array<Omit<ArchivedDocument, 'id' | 'ownerId' | 'uploadedAt'>>
  ) => ArchivedDocument[];
  onConfirmContract: (contract: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => void;
  onConfirmInvoice: (invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => void;
  onAskDauob?: (query: string) => void;
}

type ModalStep = 'upload' | 'processing' | 'review' | 'confirmed';
type ImportMethod = 'file' | 'camera';

interface StagedPage {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
}

export function DocumentUploadModal({
  open,
  onClose,
  onArchiveDocuments,
  onConfirmContract,
  onConfirmInvoice,
  onAskDauob,
}: DocumentUploadModalProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === 'ar';

  const [importMethod, setImportMethod] = useState<ImportMethod>('file');
  const [step, setStep] = useState<ModalStep>('upload');
  const [stagedPages, setStagedPages] = useState<StagedPage[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [processStage, setProcessStage] = useState<'uploading' | 'analyzing' | 'structuring'>('uploading');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<DocumentAnalysisResponse | null>(null);
  const [previewPageIndex, setPreviewPageIndex] = useState(0);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Camera states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Editable review states
  const [reviewKind, setReviewKind] = useState<Exclude<DocumentKind, 'unknown'>>('contract');
  const [editableFields, setEditableFields] = useState<AnalyzedField[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open || importMethod !== 'camera' || step !== 'upload') {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, importMethod, step]);

  if (!open) return null;

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isAr
          ? 'الكاميرا المباشرة غير متاحة. يمكنك استخدام التقاط صورة من الجهاز أدناه.'
          : 'Live camera is unavailable in this browser. Use device capture below.'
      );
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
      setCameraError(
        isAr
          ? 'تم رفض إذن الكاميرا أو لا توجد كاميرا متصلة. استخدم التقاط صورة من الجهاز.'
          : 'Camera permission denied or no camera detected. Use device capture below.'
      );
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
        if (!blob) return;
        const fileName = `scan_page_${stagedPages.length + 1}.jpg`;
        const file = new File([blob], fileName, { type: 'image/jpeg' });
        const previewUrl = canvas.toDataURL('image/jpeg', 0.9);
        setStagedPages((prev) => [
          ...prev,
          { id: `page_${Date.now()}_${Math.random()}`, file, previewUrl, progress: 100 },
        ]);
      },
      'image/jpeg',
      0.9
    );
  };

  const handleAddFiles = async (fileList: FileList | File[]) => {
    setError(null);
    const files = Array.from(fileList);
    const nextPages: StagedPage[] = [];
    for (const f of files) {
      const err = validateDocumentFile(f);
      if (err) {
        setError(`${f.name}: ${err}`);
        continue;
      }
      const previewUrl = await fileToDataUrl(f);
      nextPages.push({
        id: `page_${Date.now()}_${Math.random()}`,
        file: f,
        previewUrl,
        progress: 100,
      });
    }
    if (nextPages.length > 0) {
      setStagedPages((prev) => [...prev, ...nextPages]);
    }
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= stagedPages.length) return;
    setStagedPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemovePage = (idx: number) => {
    setStagedPages((prev) => prev.filter((_, i) => i !== idx));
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
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleAddFiles(e.dataTransfer.files);
    }
  };

  const handleStartProcessing = async () => {
    if (stagedPages.length === 0) return;
    stopCamera();
    setError(null);
    setStep('processing');
    setProcessStage('uploading');
    setUploadProgress(15);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await analyze(
        stagedPages.map((p) => p.file),
        {
          signal: controller.signal,
          onStage: (stage, pct) => {
            setProcessStage(stage);
            setUploadProgress(pct);
          },
        }
      );

      setAnalysisResult(res);
      setReviewKind(res.documentType);
      setEditableFields(res.fields.map((f) => ({ ...f })));
      setPreviewPageIndex(0);
      setZoomPercent(100);
      setStep('review');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('upload');
        return;
      }
      setError(err.message || 'Processing failed.');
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

  const handleConfirmAndSave = () => {
    if (!analysisResult) return;

    // 1. Preserve original files untouched in Document Archive
    const archived = onArchiveDocuments(
      stagedPages.map((p) => ({
        fileName: p.file.name,
        fileSize: p.file.size,
        mimeType: p.file.type || 'application/pdf',
        dataUrl: p.previewUrl,
        status: 'linked',
        linkedRecordType: reviewKind,
      }))
    );

    const attachments: DocumentAttachment[] = stagedPages.map((p, idx) => ({
      id: archived[idx]?.id || `att_${Date.now()}_${idx}`,
      name: p.file.name,
      size: p.file.size,
      mimeType: p.file.type || 'application/pdf',
      dataUrl: p.previewUrl,
      uploadedAt: new Date().toISOString(),
    }));

    const sourceDocumentIds = archived.map((a) => a.id);
    const titleOrNumber = String(getFieldVal('titleOrNumber', stagedPages[0]?.file.name || 'Imported Record'));
    const firstParty = String(getFieldVal('firstParty', 'First Party'));
    const secondParty = String(getFieldVal('secondParty', 'Second Party'));
    const totalValue = Number(getFieldVal('totalValue', 0)) || 0;
    const currency = String(getFieldVal('currency', 'SAR')) || 'SAR';
    const startDate = String(getFieldVal('startDate', new Date().toISOString().slice(0, 10)));
    const endDate = String(getFieldVal('endDate', ''));

    if (reviewKind === 'invoice') {
      const subtotalVal = Math.round((totalValue / 1.15) * 100) / 100;
      const taxAmountVal = Math.round((totalValue - subtotalVal) * 100) / 100;
      onConfirmInvoice({
        invoiceNumber: titleOrNumber || `INV-${Date.now()}`,
        status: 'draft',
        isImported: true,
        sourceDocumentIds,
        vendor: { name: firstParty, role: 'vendor' },
        client: { name: secondParty, role: 'client', taxId: String(getFieldVal('clientTaxId', '')) || undefined },
        issueDate: startDate || new Date().toISOString().slice(0, 10),
        dueDate: endDate || new Date().toISOString().slice(0, 10),
        items: analysisResult.lineItems?.map((it, idx) => ({
          id: `item_${idx}`,
          description: it.description,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discount: it.discount,
          taxRate: it.taxRate,
          amount: it.quantity * it.unitPrice,
        })) || [
          {
            id: 'item_1',
            description: 'Imported invoice item',
            quantity: 1,
            unitPrice: subtotalVal,
            amount: subtotalVal,
          },
        ],
        subtotal: subtotalVal,
        discount: 0,
        taxRate: 15,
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
        financialTerms: {
          totalValue,
          currency,
          vatRate: 15,
        },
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

    setStep('confirmed');
    window.setTimeout(() => {
      onClose();
      setStep('upload');
      setStagedPages([]);
      setAnalysisResult(null);
    }, 900);
  };

  const handleRejectConfirmed = () => {
    // Preserve original files in Document Archive even when extraction is rejected
    if (stagedPages.length > 0) {
      onArchiveDocuments(
        stagedPages.map((p) => ({
          fileName: p.file.name,
          fileSize: p.file.size,
          mimeType: p.file.type || 'application/pdf',
          dataUrl: p.previewUrl,
          status: 'archived',
        }))
      );
    }
    setConfirmRejectOpen(false);
    setAnalysisResult(null);
    setStagedPages([]);
    setStep('upload');
    onClose();
  };

  const uncertainOrMissingFields = editableFields.filter(
    (f) => f.isMissing || String(f.value).trim() === '' || f.isLowConfidence || f.confidence < 0.75
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/75 daab-scrim-in" onClick={onClose} />

      <div className={`relative z-10 w-full ${step === 'review' ? 'max-w-5xl' : 'max-w-2xl'} bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]`}>
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[var(--accent)]/15 text-[var(--accent-text)] flex items-center justify-center font-bold">
              <Upload className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">{t.business.importer.title}</h2>
              <p className="text-xs text-[var(--text-muted)]">{t.business.importer.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="daab-focus-ring min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-600 dark:text-rose-400">
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              {stagedPages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleStartProcessing()}
                  className="px-3 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] font-semibold shrink-0"
                >
                  {t.business.importer.retry}
                </button>
              )}
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              {/* Method Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs">
                <button
                  type="button"
                  onClick={() => setImportMethod('file')}
                  className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-colors ${
                    importMethod === 'file'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.business.importer.tabFile}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMethod('camera');
                    void startCamera();
                  }}
                  className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-colors ${
                    importMethod === 'camera'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  <span>{t.business.importer.tabCamera}</span>
                </button>
              </div>

              {importMethod === 'file' && (
                <div
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
                    dragActive
                      ? 'border-[var(--accent)] bg-[var(--accent)]/5'
                      : 'border-[var(--border-strong)] hover:border-[var(--accent)] hover:bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={(e) => e.target.files && void handleAddFiles(e.target.files)}
                    className="hidden"
                  />
                  <div className="w-12 h-12 mx-auto rounded-full bg-[var(--bg-surface-alt)] flex items-center justify-center text-[var(--text-muted)] mb-3">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{t.business.importer.dropzoneTitle}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{t.business.importer.dropzoneHint}</p>
                </div>
              )}

              {importMethod === 'camera' && (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-[var(--border-subtle)] aspect-[4/3] flex items-center justify-center">
                    {cameraActive ? (
                      <>
                        <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                        <div className="absolute inset-6 border-2 border-dashed border-amber-400/80 rounded-xl pointer-events-none flex items-end justify-center pb-2">
                          <span className="px-2.5 py-0.5 rounded bg-black/60 text-white text-[0.6875rem]">
                            {t.business.importer.alignGuide}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="p-6 text-center space-y-3 text-xs text-slate-300">
                        <Camera className="w-10 h-10 mx-auto text-slate-400" />
                        <p>{cameraError || t.business.importer.subtitle}</p>
                        <div className="flex flex-wrap justify-center gap-2">
                          <button type="button" onClick={() => void startCamera()} className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-semibold">
                            {t.business.importer.startCamera}
                          </button>
                          <button type="button" onClick={() => cameraFallbackInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-slate-800 text-white font-semibold">
                            {t.business.importer.deviceCapture}
                          </button>
                          <input
                            ref={cameraFallbackInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(e) => e.target.files && void handleAddFiles(e.target.files)}
                            className="hidden"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {cameraActive && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={handleCapturePage}
                        className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-bold flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{t.business.importer.capturePage} ({stagedPages.length + 1})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Staged Multi-Page / Multi-File Preview & Reorder */}
              {stagedPages.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--text-primary)]">
                      {isAr ? `الصفحات / الملفات (${stagedPages.length})` : `Staged Pages / Files (${stagedPages.length})`}
                    </span>
                    <button type="button" onClick={() => setStagedPages([])} className="text-rose-500 hover:underline font-medium">
                      {isAr ? 'مسح الكل' : 'Clear All'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {stagedPages.map((pg, idx) => (
                      <div key={pg.id} className="p-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] space-y-1.5">
                        <div className="h-24 rounded-lg overflow-hidden bg-slate-900/5 flex items-center justify-center">
                          {pg.file.type === 'application/pdf' ? (
                            <FileText className="w-8 h-8 text-[var(--accent-text)]" />
                          ) : (
                            <img src={pg.previewUrl} alt={pg.file.name} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <p className="text-[0.6875rem] font-medium truncate">{idx + 1}. {pg.file.name}</p>
                        <div className="w-full h-1 bg-[var(--bg-surface)] rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${pg.progress}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-[0.625rem]">
                          <div className="flex gap-1">
                            <button type="button" disabled={idx === 0} onClick={() => handleMovePage(idx, -1)} className="p-1 rounded bg-[var(--bg-surface)] disabled:opacity-30">
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                            <button type="button" disabled={idx === stagedPages.length - 1} onClick={() => handleMovePage(idx, 1)} className="p-1 rounded bg-[var(--bg-surface)] disabled:opacity-30">
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                          <button type="button" onClick={() => handleRemovePage(idx)} className="p-1 text-rose-500 hover:bg-rose-500/10 rounded">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'processing' && (
            <div className="py-10 text-center space-y-4">
              <BandsLoader size={40} />
              <div className="space-y-1">
                <span className="inline-block px-3 py-1 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-[0.6875rem] font-mono uppercase text-[var(--accent-text)] font-bold">
                  {processStage}
                </span>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {t.business.importer.stages[processStage]}
                </h3>
              </div>
              <div className="w-64 mx-auto h-2 bg-[var(--bg-surface-alt)] rounded-full overflow-hidden">
                <div className="h-full bg-[var(--accent)] transition-[width] duration-[var(--dur-base)] ease-[var(--ease-out)] motion-reduce:transition-none" style={{ width: `${uploadProgress}%` }} />
              </div>
              <div>
                <button
                  type="button"
                  onClick={handleCancelProcessing}
                  className="px-4 py-1.5 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] text-xs font-semibold"
                >
                  {t.business.importer.cancelProcessing}
                </button>
              </div>
            </div>
          )}

          {step === 'review' && analysisResult && (
            <div className="space-y-4">
              {analysisResult.isMock && (
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-between gap-2 text-xs text-sky-700 dark:text-sky-300 font-semibold">
                  <span>{analysisResult.notice || 'Demo extraction — not a real cloud analysis'}</span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[0.625rem] uppercase">{t.business.demoDataBadge}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                <span className="flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {isAr
                      ? `التصنيف المقترح: ${analysisResult.documentType === 'invoice' ? 'فاتورة' : 'عقد'} (${Math.round(analysisResult.classificationConfidence * 100)}%)`
                      : `Classified as: ${analysisResult.documentType.toUpperCase()} (${Math.round(analysisResult.classificationConfidence * 100)}% confidence)`}
                  </span>
                </span>
                <select
                  value={reviewKind}
                  onChange={(e) => setReviewKind(e.target.value as 'contract' | 'invoice')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  <option value="contract">{isAr ? 'حفظ كـ عقد' : 'Save as Contract'}</option>
                  <option value="invoice">{isAr ? 'حفظ كـ فاتورة' : 'Save as Invoice'}</option>
                </select>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Original Document Preview with Zoom + Page Navigation */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] overflow-hidden flex flex-col min-h-[320px] max-h-[460px]">
                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[0.6875rem] font-medium text-[var(--text-muted)]">
                    <span className="truncate">{analysisResult.pages[previewPageIndex]?.fileName}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => setZoomPercent((z) => Math.max(50, z - 25))} className="p-1 rounded bg-[var(--bg-surface)]" title="Zoom out">
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono">{zoomPercent}%</span>
                      <button type="button" onClick={() => setZoomPercent((z) => Math.min(200, z + 25))} className="p-1 rounded bg-[var(--bg-surface)]" title="Zoom in">
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      {analysisResult.pages.length > 1 && (
                        <>
                          <button type="button" disabled={previewPageIndex === 0} onClick={() => setPreviewPageIndex((i) => i - 1)} className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] disabled:opacity-30">
                            ‹
                          </button>
                          <span className="font-mono">{previewPageIndex + 1}/{analysisResult.pages.length}</span>
                          <button type="button" disabled={previewPageIndex === analysisResult.pages.length - 1} onClick={() => setPreviewPageIndex((i) => i + 1)} className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] disabled:opacity-30">
                            ›
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto flex items-center justify-center p-2 bg-slate-900/5 dark:bg-black/20">
                    {analysisResult.pages[previewPageIndex]?.mimeType === 'application/pdf' ? (
                      <iframe
                        src={analysisResult.pages[previewPageIndex].dataUrl}
                        title={analysisResult.pages[previewPageIndex].fileName}
                        className="w-full h-[380px] rounded border-0 bg-white"
                      />
                    ) : (
                      <img
                        src={analysisResult.pages[previewPageIndex]?.dataUrl}
                        alt={analysisResult.pages[previewPageIndex]?.fileName}
                        style={{ width: `${zoomPercent}%`, maxWidth: 'none' }}
                        className="object-contain rounded transition-all"
                      />
                    )}
                  </div>
                </div>

                {/* Editable Extracted Fields + Dauob Plain-Language Explanation */}
                <div className="space-y-3 text-xs">
                  {editableFields.map((field) => {
                    const isEmpty = String(field.value).trim() === '';
                    const isMissing = Boolean(field.isMissing) || isEmpty;
                    const isLow = !isMissing && (Boolean(field.isLowConfidence) || field.confidence < 0.75);
                    return (
                      <div key={field.key}>
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <label className="font-semibold text-[var(--text-secondary)]">{field.label}</label>
                          {isMissing ? (
                            <span className="px-1.5 py-0.5 rounded text-[0.625rem] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                              {isAr ? 'مفقود' : 'Missing'}
                            </span>
                          ) : isLow ? (
                            <span className="px-1.5 py-0.5 rounded text-[0.625rem] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              {isAr ? `ثقة منخفضة (${Math.round(field.confidence * 100)}%)` : `Low (${Math.round(field.confidence * 100)}%)`}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[0.625rem] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20">
                              {Math.round(field.confidence * 100)}%
                            </span>
                          )}
                        </div>
                        <input
                          type={typeof field.value === 'number' ? 'number' : field.key.toLowerCase().includes('date') ? 'date' : 'text'}
                          value={field.value}
                          onChange={(e) =>
                            handleUpdateFieldValue(
                              field.key,
                              typeof field.value === 'number' ? Number(e.target.value) : e.target.value
                            )
                          }
                          className={`w-full px-3 py-2 bg-[var(--bg-input)] border rounded-xl text-sm outline-none ${
                            isMissing
                              ? 'border-rose-500/60 focus:border-rose-500'
                              : isLow
                              ? 'border-amber-500/60 focus:border-amber-500'
                              : 'border-[var(--border-subtle)] focus:border-[var(--accent)]'
                          }`}
                        />
                      </div>
                    );
                  })}

                  {/* Dauob Plain-Language Explanation Panel */}
                  <div className="p-3 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--accent-text)]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t.business.importer.dauobExplainTitle}</span>
                    </div>
                    {uncertainOrMissingFields.length === 0 ? (
                      <p className="text-[0.6875rem] text-[var(--text-secondary)]">
                        {isAr
                          ? 'جميع الحقول الأساسية واضحة وعالية الثقة. يمكنك التأكيد لحفظ المستند كمسودة.'
                          : 'All key fields look clear and high-confidence. Confirm when ready to save as a draft.'}
                      </p>
                    ) : (
                      <p className="text-[0.6875rem] text-[var(--text-secondary)] leading-relaxed">
                        {isAr
                          ? `يرجى مراجعة الحقول التالية قبل الحفظ لأنها مفقودة أو ذات ثقة منخفضة: ${uncertainOrMissingFields.map((f) => f.label).join('، ')}.`
                          : `Please double-check ${uncertainOrMissingFields.map((f) => f.label).join(', ')} before confirming — these fields were missing or had lower OCR confidence in the original scan.`}
                      </p>
                    )}
                    {onAskDauob && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskDauob(
                            isAr
                              ? `اشرح لي الحقول المستخرجة من المستند "${String(getFieldVal('titleOrNumber', ''))}"`
                              : `Explain the extracted fields for imported document "${String(getFieldVal('titleOrNumber', ''))}"`
                          )
                        }
                        className="text-[0.6875rem] font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        {isAr ? 'فتح محادثة دؤوب للمزيد ←' : 'Open Dauob panel for deeper review →'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 'confirmed' && (
            <div className="py-12 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500" />
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {isAr ? 'تم حفظ واعتماد المستند بنجاح' : 'Document Verified & Saved as Draft!'}
              </h3>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]/50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[var(--text-secondary)] rounded-xl hover:bg-[var(--bg-surface-hover)]"
          >
            {t.header.cancel}
          </button>

          {step === 'upload' && (
            <button
              type="button"
              disabled={stagedPages.length === 0}
              onClick={() => void handleStartProcessing()}
              className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] disabled:opacity-40 transition-colors"
            >
              {t.business.importer.processBtn}
            </button>
          )}

          {step === 'review' && (
            <>
              <button
                type="button"
                onClick={() => setConfirmRejectOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 rounded-xl border border-rose-500/30 hover:bg-rose-500/10 transition-colors"
              >
                {t.business.importer.rejectBtn}
              </button>
              <button
                type="button"
                onClick={handleConfirmAndSave}
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
              >
                {t.business.importer.confirmBtn}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Reject Confirmation Dialog */}
      {confirmRejectOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/75 daab-scrim-in" onClick={() => setConfirmRejectOpen(false)} />
          <div className="daab-dialog-in relative z-10 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{t.business.importer.rejectBtn}</h3>
            <p className="text-xs text-[var(--text-muted)]">{t.business.importer.rejectConfirm}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRejectOpen(false)} className="px-3.5 py-1.5 text-xs rounded-xl bg-[var(--bg-surface-alt)]">
                {t.header.cancel}
              </button>
              <button type="button" onClick={handleRejectConfirmed} className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-rose-600 text-white">
                {t.business.importer.rejectBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
