import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useFirebase } from '../context/FirebaseContext';
import type { ArchivedDocument, Contract, Invoice } from '../types/business';
import { GUEST_TASKS_CLEARED_EVENT } from './useTasks';

const CONTRACTS_STORAGE_KEY = 'daab-contracts-data';
const INVOICES_STORAGE_KEY = 'daab-invoices-data';
const ARCHIVE_STORAGE_KEY = 'daab-document-archive';

/** Local keys holding guest contracts, invoices and archived documents. */
export const GUEST_BUSINESS_STORAGE_KEYS = [
  CONTRACTS_STORAGE_KEY,
  INVOICES_STORAGE_KEY,
  ARCHIVE_STORAGE_KEY,
] as const;

/**
 * Wipe guest business data from this device. Writes empty lists (instead of removing
 * the keys) so the demo records are not re-seeded on the next load.
 */
export function clearGuestBusinessStorage() {
  for (const key of GUEST_BUSINESS_STORAGE_KEYS) {
    try {
      window.localStorage.setItem(key, '[]');
    } catch {
      // Ignore storage access failures
    }
  }
  // Onboarding answers (business name etc.) are guest data too. Keep "completed" so the
  // walkthrough doesn't reappear, but drop everything the guest typed or chose.
  try {
    window.localStorage.setItem('daab-onboarding:guest', JSON.stringify({ completed: true }));
  } catch {
    // Ignore storage access failures
  }
}

const INITIAL_SAMPLE_CONTRACTS: Contract[] = [
  {
    id: 'cnt_001',
    ownerId: 'default',
    title: 'Consulting & Software Architecture Agreement',
    contractType: 'consulting',
    description: 'Annual enterprise consulting and cloud architecture agreement.',
    scopeOfWork: 'Design, build, and maintain cloud-native architecture and AI agent integration for Apex Strategic Holdings.',
    status: 'active',
    firstParty: {
      name: 'Daab Technologies Ltd.',
      role: 'vendor',
      taxId: '300123456700003',
      email: 'legal@daab.ai',
      address: 'Digital City, Riyadh, KSA',
    },
    secondParty: {
      name: 'Apex Strategic Holdings',
      role: 'client',
      taxId: '300987654300003',
      email: 'procurement@apexholdings.sa',
      address: 'King Fahd Road, Riyadh, KSA',
    },
    financialTerms: {
      totalValue: 120000,
      currency: 'SAR',
      paymentSchedule: 'Quarterly milestone-based',
      vatRate: 15,
    },
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    obligations: [
      {
        id: 'ob_1',
        description: 'Deliver Phase 1 System Architecture Document',
        responsibleParty: 'Daab Technologies Ltd.',
        dueDate: '2026-03-31',
        completed: true,
      },
      {
        id: 'ob_2',
        description: 'Provide 99.9% Cloud Service Level Guarantee',
        responsibleParty: 'Daab Technologies Ltd.',
        dueDate: '2026-12-31',
        completed: false,
      },
      {
        id: 'ob_3',
        description: 'Approve sprint deliverables within 5 business days',
        responsibleParty: 'Apex Strategic Holdings',
        completed: false,
      },
    ],
    clauses: [
      {
        id: 'cl_1',
        title: 'Payment Terms & Milestone Release',
        content: 'All invoices issued upon verified milestone completion shall be settled within 30 days.',
        clauseType: 'payment',
      },
      {
        id: 'cl_2',
        title: 'Confidentiality & Non-Disclosure',
        content: 'Both parties agree to hold all proprietary source code, operational trade secrets and business algorithms strictly confidential for 3 years.',
        clauseType: 'confidentiality',
      },
    ],
    attachments: [],
    relatedInvoiceIds: ['inv_001'],
    activityHistory: [
      {
        id: 'act_1',
        action: 'Contract created & activated',
        actor: 'Daab Technologies Ltd.',
        timestamp: '2026-01-01T09:00:00Z',
      },
      {
        id: 'act_2',
        action: 'Milestone 1 deliverable completed',
        actor: 'Daab Technologies Ltd.',
        timestamp: '2026-01-15T14:30:00Z',
      },
    ],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-15T00:00:00Z',
    notes: 'Key annual enterprise client. Milestone 1 successfully delivered.',
  },
];

const INITIAL_SAMPLE_INVOICES: Invoice[] = [
  {
    id: 'inv_001',
    ownerId: 'default',
    invoiceNumber: 'INV-2026-0042',
    status: 'pending',
    client: {
      name: 'Apex Strategic Holdings',
      role: 'client',
      taxId: '300987654300003',
      address: 'King Fahd Road, Riyadh, KSA',
    },
    vendor: {
      name: 'Daab Technologies Ltd.',
      role: 'vendor',
      taxId: '300123456700003',
      address: 'Digital City, Riyadh, KSA',
    },
    issueDate: '2026-03-01',
    dueDate: '2026-03-31',
    items: [
      {
        id: 'item_1',
        description: 'Phase 1: Architecture Blueprint & Cloud Infra Specification',
        quantity: 1,
        unitPrice: 30000,
        amount: 30000,
      },
      {
        id: 'item_2',
        description: 'AI Agent Dauob Custom Model Integration & Tuning',
        quantity: 1,
        unitPrice: 15000,
        amount: 15000,
      },
    ],
    subtotal: 45000,
    discount: 0,
    taxRate: 15,
    taxAmount: 6750,
    total: 51750,
    amountPaid: 0,
    remainingBalance: 51750,
    currency: 'SAR',
    paymentHistory: [],
    relatedContractId: 'cnt_001',
    attachments: [],
    activityHistory: [
      {
        id: 'iact_1',
        action: 'Invoice issued',
        actor: 'Daab Technologies Ltd.',
        timestamp: '2026-03-01T10:00:00Z',
      },
    ],
    notes: 'Payment via bank transfer to designated corporate account.',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  },
];

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

// Owner ids that mark a record as guest-local ('default' = built-in demo data).
const GUEST_OWNER_IDS = new Set(['guest', 'default']);

/**
 * Read guest-only records from this device. Signed-in records that older builds
 * cached under the same keys are dropped so they never show up in guest mode.
 */
function readGuestRecords<T extends { ownerId: string }>(key: string, fallback: T[]): T[] {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === null) return fallback;
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((r: T) => GUEST_OWNER_IDS.has(r?.ownerId)) : [];
  } catch {
    return fallback;
  }
}

function writeGuestRecords(key: string, rows: unknown[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    // Ignore storage quota / access failures
  }
}

export function useBusinessRecords() {
  const { user, isGuest } = useFirebase();
  const isAuthenticatedUser = Boolean(user && !isGuest);

  // Which data set is on screen. Only 'guest' data is ever written to this device;
  // signed-in records live in Firestore only.
  const scope: 'guest' | 'user' | 'none' = isAuthenticatedUser ? 'user' : isGuest ? 'guest' : 'none';
  const scopeRef = useRef(scope);

  const [contracts, setContracts] = useState<Contract[]>(() =>
    scope === 'guest' ? readGuestRecords(CONTRACTS_STORAGE_KEY, INITIAL_SAMPLE_CONTRACTS) : []
  );
  const [invoices, setInvoices] = useState<Invoice[]>(() =>
    scope === 'guest' ? readGuestRecords(INVOICES_STORAGE_KEY, INITIAL_SAMPLE_INVOICES) : []
  );
  const [archivedDocuments, setArchivedDocuments] = useState<ArchivedDocument[]>(() =>
    scope === 'guest' ? readGuestRecords<ArchivedDocument>(ARCHIVE_STORAGE_KEY, []) : []
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Swap the visible data set when the session changes, so one account's records never
  // linger on screen (or in storage) for the next guest or account on this device.
  useEffect(() => {
    if (scopeRef.current === scope) return;
    scopeRef.current = scope;
    setError(null);
    if (scope === 'guest') {
      setContracts(readGuestRecords(CONTRACTS_STORAGE_KEY, INITIAL_SAMPLE_CONTRACTS));
      setInvoices(readGuestRecords(INVOICES_STORAGE_KEY, INITIAL_SAMPLE_INVOICES));
      setArchivedDocuments(readGuestRecords<ArchivedDocument>(ARCHIVE_STORAGE_KEY, []));
    } else {
      setContracts([]);
      setInvoices([]);
      setArchivedDocuments([]);
    }
  }, [scope]);

  // Sync with Firestore when signed in
  useEffect(() => {
    if (!isAuthenticatedUser || !user) return;
    setLoading(true);
    setError(null);

    const qContracts = query(collection(db, 'contracts'), where('ownerId', '==', user.uid));
    const unsubContracts = onSnapshot(
      qContracts,
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Contract), id: d.id }));
        rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setContracts(rows);
        setLoading(false);
      },
      (err) => {
        console.warn('Contracts Firestore listener failed:', err.message);
        setError(err.message);
        setLoading(false);
      }
    );

    const qInvoices = query(collection(db, 'invoices'), where('ownerId', '==', user.uid));
    const unsubInvoices = onSnapshot(
      qInvoices,
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Invoice), id: d.id }));
        rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setInvoices(rows);
      },
      (err) => {
        console.warn('Invoices Firestore listener failed:', err.message);
        setError(err.message);
      }
    );

    const qArchive = query(collection(db, 'documentArchive'), where('ownerId', '==', user.uid));
    const unsubArchive = onSnapshot(
      qArchive,
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as ArchivedDocument), id: d.id }));
        rows.sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
        setArchivedDocuments(rows);
      },
      (err) => {
        console.warn('Archive Firestore listener failed:', err.message);
        setError(err.message);
      }
    );

    return () => {
      unsubContracts();
      unsubInvoices();
      unsubArchive();
    };
  }, [isAuthenticatedUser, user]);

  // "Clear local guest data" wipes contracts, invoices and the archive along with tasks.
  useEffect(() => {
    const handleCleared = () => {
      if (scopeRef.current !== 'guest') return;
      setContracts([]);
      setInvoices([]);
      setArchivedDocuments([]);
      setError(null);
    };
    window.addEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
    return () => window.removeEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
  }, []);

  // Persist guest data on this device. Signed-in data is never cached here.
  useEffect(() => {
    if (scopeRef.current === 'guest') writeGuestRecords(CONTRACTS_STORAGE_KEY, contracts);
  }, [contracts]);

  useEffect(() => {
    if (scopeRef.current === 'guest') writeGuestRecords(INVOICES_STORAGE_KEY, invoices);
  }, [invoices]);

  useEffect(() => {
    if (scopeRef.current === 'guest') writeGuestRecords(ARCHIVE_STORAGE_KEY, archivedDocuments);
  }, [archivedDocuments]);

  const saveContract = useCallback(
    (contractData: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }) => {
      const now = new Date().toISOString();
      const id = contractData.id || `cnt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const actor = user?.email || 'Workspace User';
      const ownerId = user?.uid || 'guest';

      const existing = contracts.find((c) => c.id === id);
      const existingHistory = existing?.activityHistory || [];
      const newEvent = {
        id: `act_${Date.now()}`,
        action: existing ? `Contract updated (${contractData.status})` : `Contract created (${contractData.status})`,
        actor,
        timestamp: now,
      };

      const fullContract: Contract = stripUndefined({
        ...contractData,
        id,
        ownerId,
        activityHistory: [newEvent, ...(contractData.activityHistory || existingHistory)],
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });

      setContracts((prev) => {
        const idx = prev.findIndex((c) => c.id === id);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = fullContract;
          return next;
        }
        return [fullContract, ...prev];
      });

      if (isAuthenticatedUser && user) {
        void setDoc(doc(db, 'contracts', id), fullContract).catch((err) => {
          console.error('Failed to sync contract to Firestore:', err);
          setError(err.message);
        });
      }

      return fullContract;
    },
    [contracts, isAuthenticatedUser, user]
  );

  const deleteContract = useCallback(
    (id: string) => {
      setContracts((prev) => prev.filter((c) => c.id !== id));
      if (isAuthenticatedUser && user) {
        void deleteDoc(doc(db, 'contracts', id)).catch((err) => {
          console.error('Failed to delete contract from Firestore:', err);
          setError(err.message);
        });
      }
    },
    [isAuthenticatedUser, user]
  );

  const saveInvoice = useCallback(
    (invoiceData: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }) => {
      const now = new Date().toISOString();
      const id = invoiceData.id || `inv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const actor = user?.email || 'Workspace User';
      const ownerId = user?.uid || 'guest';
      const paid = invoiceData.amountPaid ?? (invoiceData.status === 'paid' ? invoiceData.total : 0);
      const remaining = invoiceData.remainingBalance ?? Math.max(0, invoiceData.total - paid);

      const existing = invoices.find((inv) => inv.id === id);
      const existingHistory = existing?.activityHistory || [];
      const newEvent = {
        id: `iact_${Date.now()}`,
        action: existing ? `Invoice updated (${invoiceData.status})` : `Invoice created (${invoiceData.status})`,
        actor,
        timestamp: now,
      };

      const fullInvoice: Invoice = stripUndefined({
        ...invoiceData,
        id,
        ownerId,
        amountPaid: paid,
        remainingBalance: remaining,
        activityHistory: [newEvent, ...(invoiceData.activityHistory || existingHistory)],
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });

      setInvoices((prev) => {
        const idx = prev.findIndex((inv) => inv.id === id);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = fullInvoice;
          return next;
        }
        return [fullInvoice, ...prev];
      });

      if (isAuthenticatedUser && user) {
        void setDoc(doc(db, 'invoices', id), fullInvoice).catch((err) => {
          console.error('Failed to sync invoice to Firestore:', err);
          setError(err.message);
        });
      }

      return fullInvoice;
    },
    [invoices, isAuthenticatedUser, user]
  );

  const deleteInvoice = useCallback(
    (id: string) => {
      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      if (isAuthenticatedUser && user) {
        void deleteDoc(doc(db, 'invoices', id)).catch((err) => {
          console.error('Failed to delete invoice from Firestore:', err);
          setError(err.message);
        });
      }
    },
    [isAuthenticatedUser, user]
  );

  const archiveDocuments = useCallback(
    (
      docs: Array<Omit<ArchivedDocument, 'id' | 'ownerId' | 'uploadedAt'>>
    ): ArchivedDocument[] => {
      const now = new Date().toISOString();
      const ownerId = user?.uid || 'guest';
      const created: ArchivedDocument[] = docs.map((d, idx) =>
        stripUndefined({
          ...d,
          id: `doc_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          ownerId,
          uploadedAt: now,
        })
      );

      setArchivedDocuments((prev) => [...created, ...prev]);

      if (isAuthenticatedUser && user) {
        for (const item of created) {
          void setDoc(doc(db, 'documentArchive', item.id), item).catch((err) => {
            console.error('Failed to archive document to Firestore:', err);
          });
        }
      }

      return created;
    },
    [isAuthenticatedUser, user]
  );

  return {
    contracts,
    invoices,
    archivedDocuments,
    loading,
    error,
    saveContract,
    deleteContract,
    saveInvoice,
    deleteInvoice,
    archiveDocuments,
  };
}
