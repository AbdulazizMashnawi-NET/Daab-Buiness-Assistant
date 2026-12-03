// Types for Contracts, Invoices, and Cloud Document Processing in Daab

export type ContractStatus = 'draft' | 'active' | 'under_review' | 'completed' | 'terminated';
export type ContractType = 'service' | 'consulting' | 'supply' | 'nda' | 'employment' | 'partnership' | 'other';
export type InvoiceStatus = 'draft' | 'pending' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
export type DocumentProcessingStatus = 'queued' | 'processing' | 'completed' | 'failed';
export type DocumentKind = 'contract' | 'invoice' | 'unknown';

export interface ActivityHistoryItem {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  note?: string;
}

export interface DocumentParty {
  name: string;
  role: 'client' | 'vendor' | 'partner' | 'employer' | 'contractor' | 'other';
  taxId?: string;
  email?: string;
  phone?: string;
  address?: string;
}

export interface ContractFinancialTerms {
  totalValue: number;
  currency: string;
  paymentSchedule?: string;
  vatRate?: number;
}

export interface ContractObligation {
  id: string;
  description: string;
  responsibleParty: string;
  dueDate?: string;
  completed?: boolean;
}

export interface ContractClause {
  id: string;
  title: string;
  content: string;
  clauseType?: 'payment' | 'confidentiality' | 'termination' | 'warranty' | 'liability' | 'general';
}

export interface DocumentAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl?: string; // Local preview or storage URL
  uploadedAt: string;
}

export interface Contract {
  id: string;
  ownerId: string;
  title: string;
  contractType?: ContractType;
  description?: string;
  scopeOfWork?: string;
  status: ContractStatus;
  firstParty: DocumentParty;
  secondParty: DocumentParty;
  financialTerms: ContractFinancialTerms;
  startDate: string;
  endDate?: string | null;
  /** Days before the end by which either side must say it will not renew. */
  nonRenewalNoticeDays?: number;
  obligations: ContractObligation[];
  clauses: ContractClause[];
  attachments: DocumentAttachment[];
  relatedInvoiceIds: string[];
  isImported?: boolean;
  sourceDocumentIds?: string[];
  activityHistory?: ActivityHistoryItem[];
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  taxRate?: number;
}

export interface InvoicePaymentRecord {
  id: string;
  amount: number;
  date: string;
  method: string;
  reference?: string;
  note?: string;
}

/** A credit or debit note against an approved invoice. `amount` includes VAT. */
export interface InvoiceAdjustment {
  id: string;
  kind: 'credit' | 'debit';
  number: string;
  date: string;
  originalNumber: string;
  net: number;
  vat: number;
  amount: number;
  reason: string;
}

export interface Invoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  client: DocumentParty;
  vendor: DocumentParty;
  issueDate: string;
  dueDate: string;
  items: InvoiceLineItem[];
  subtotal: number;
  discount: number;
  taxRate: number; // e.g. 15 for 15% VAT
  taxAmount: number;
  total: number;
  amountPaid?: number;
  remainingBalance?: number;
  currency: string;
  paymentHistory: InvoicePaymentRecord[];
  /** Corrections made after approval. The invoice's own figures never change. */
  adjustments?: InvoiceAdjustment[];
  relatedContractId?: string | null;
  attachments: DocumentAttachment[];
  isImported?: boolean;
  sourceDocumentIds?: string[];
  activityHistory?: ActivityHistoryItem[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedField<T = string | number | null> {
  value: T;
  confidence: number; // 0.0 - 1.0
  isLowConfidence?: boolean;
  isMissing?: boolean;
  editedValue?: T;
}

export interface ExtractedContractData {
  title: ExtractedField<string>;
  firstPartyName: ExtractedField<string>;
  secondPartyName: ExtractedField<string>;
  totalValue: ExtractedField<number>;
  currency: ExtractedField<string>;
  startDate: ExtractedField<string>;
  endDate: ExtractedField<string | null>;
  obligations: Array<{
    description: ExtractedField<string>;
    responsibleParty: ExtractedField<string>;
    dueDate?: ExtractedField<string | null>;
  }>;
  summary: ExtractedField<string>;
}

export interface ExtractedInvoiceData {
  invoiceNumber: ExtractedField<string>;
  clientName: ExtractedField<string>;
  vendorName: ExtractedField<string>;
  issueDate: ExtractedField<string>;
  dueDate: ExtractedField<string>;
  subtotal: ExtractedField<number>;
  taxRate: ExtractedField<number>;
  taxAmount: ExtractedField<number>;
  total: ExtractedField<number>;
  currency: ExtractedField<string>;
  lineItems: Array<{
    description: ExtractedField<string>;
    quantity: ExtractedField<number>;
    unitPrice: ExtractedField<number>;
    amount: ExtractedField<number>;
  }>;
}

export interface CloudProcessingResult {
  jobId: string;
  status: DocumentProcessingStatus;
  kind: DocumentKind;
  classificationConfidence: number;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileDataUrl?: string;
  contractData?: ExtractedContractData;
  invoiceData?: ExtractedInvoiceData;
  rawTextPreview?: string;
  error?: string;
  submittedAt: string;
  completedAt?: string;
}

export interface ArchivedDocument {
  id: string;
  ownerId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  dataUrl?: string;
  status: 'archived' | 'linked';
  linkedRecordType?: 'contract' | 'invoice';
  linkedRecordId?: string;
  uploadedAt: string;
}
