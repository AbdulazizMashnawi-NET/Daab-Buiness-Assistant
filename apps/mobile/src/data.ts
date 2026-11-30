// Guest records on this device: same storage keys, demo data and shapes as the web app
// (useTasks and useBusinessRecords). A missing key means first visit, so the demo shows;
// cleared data is stored as '[]' and stays empty.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../../web/src/fixtures/demo/businessDemo';
import type { Contract, Invoice } from '../../web/src/types/business';
import type { Task } from '../../web/src/types/task';

export interface Records {
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
}

async function read<T>(key: string, demo: () => T[]): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return demo();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** null while the first read is running. */
export function useGuestRecords(): Records | null {
  const [records, setRecords] = useState<Records | null>(null);
  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    Promise.all([
      read('daab-guest-tasks', () => buildDemoTasks(now)),
      read('daab-contracts-data', () => buildDemoContracts(now)),
      read('daab-invoices-data', () => buildDemoInvoices(now)),
    ]).then(([tasks, contracts, invoices]) => {
      if (!cancelled) setRecords({ tasks, contracts, invoices });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return records;
}
