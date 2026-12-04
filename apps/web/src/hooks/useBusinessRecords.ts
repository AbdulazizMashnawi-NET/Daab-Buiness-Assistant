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
import type { FileRefusal } from '../services/fileSafety';
import { buildDemoContracts, buildDemoInvoices } from '../fixtures/demo/businessDemo';
import { GUEST_TASKS_CLEARED_EVENT } from './useTasks';

import { clearStore } from '../screens/dauob/chatStore';
import { balanceOf, lockedChange } from '../utils/invoiceAdjustments';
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
  clearStore('guest');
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

// Guest demo data lives in fixtures/demo; it's built with dates relative to today.
const INITIAL_SAMPLE_CONTRACTS: Contract[] = buildDemoContracts(new Date());
const INITIAL_SAMPLE_INVOICES: Invoice[] = buildDemoInvoices(new Date());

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

/** False when this device refused the write: full, or storage turned off. */
function writeGuestRecords(key: string, rows: unknown[]): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

/** Why something the user saved was not kept. */
export type SaveFailure = 'device' | 'cloud' | 'attachment' | FileRefusal;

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
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null);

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
    // The uid, not the user object: renaming the account must not resubscribe and flash the skeleton.
  }, [isAuthenticatedUser, user?.uid]);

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
    if (scopeRef.current === 'guest' && !writeGuestRecords(CONTRACTS_STORAGE_KEY, contracts)) setSaveFailure('device');
  }, [contracts]);

  useEffect(() => {
    if (scopeRef.current === 'guest' && !writeGuestRecords(INVOICES_STORAGE_KEY, invoices)) setSaveFailure('device');
  }, [invoices]);

  useEffect(() => {
    if (scopeRef.current === 'guest' && !writeGuestRecords(ARCHIVE_STORAGE_KEY, archivedDocuments)) setSaveFailure('device');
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
          setSaveFailure('cloud');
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
    /** `restore` puts back an earlier copy when the user undoes the step that approved or changed it. */
    (invoiceData: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string }, options?: { restore?: boolean }) => {
      const now = new Date().toISOString();
      const id = invoiceData.id || `inv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const actor = user?.email || 'Workspace User';
      const ownerId = user?.uid || 'guest';
      const paid = invoiceData.amountPaid ?? (invoiceData.status === 'paid' ? invoiceData.total : 0);
      const remaining = invoiceData.remainingBalance ?? balanceOf(invoiceData, paid);

      const existing = invoices.find((inv) => inv.id === id);
      // The screens offer no such edit; this keeps any other path from rewriting an approved invoice.
      const locked = existing && !options?.restore ? lockedChange(existing, invoiceData) : null;
      if (existing && locked) {
        console.warn(`Approved invoice not changed: ${locked}`);
        return existing;
      }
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
          setSaveFailure('cloud');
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
            setSaveFailure('cloud');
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
    saveFailure,
    setSaveFailure,
    saveContract,
    deleteContract,
    saveInvoice,
    deleteInvoice,
    archiveDocuments,
  };
}
