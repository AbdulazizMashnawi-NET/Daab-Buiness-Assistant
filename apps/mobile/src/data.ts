// Guest records on this device: same storage keys, demo data and shapes as the web app
// (useTasks and useBusinessRecords). A missing key means first visit, so the demo shows;
// cleared data is stored as '[]' and stays empty.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../../web/src/fixtures/demo/businessDemo';
import type { Contract, Invoice } from '../../web/src/types/business';
import type { Task } from '../../web/src/types/task';

const CONTRACTS_KEY = 'daab-contracts-data';
const TASKS_KEY = 'daab-guest-tasks';

export type ContractData = Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> & { id?: string };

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

/** records is null while the first read is running. */
export function useGuestRecords() {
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

  const setTasks = useCallback((change: (tasks: Task[]) => Task[]) => {
    setRecords((current) => {
      if (!current) return current;
      const tasks = change(current.tasks);
      AsyncStorage.setItem(TASKS_KEY, JSON.stringify(tasks)).catch(() => {});
      return { ...current, tasks };
    });
  }, []);

  const setContracts = useCallback((change: (contracts: Contract[]) => Contract[]) => {
    setRecords((current) => {
      if (!current) return current;
      const contracts = change(current.contracts);
      AsyncStorage.setItem(CONTRACTS_KEY, JSON.stringify(contracts)).catch(() => {});
      return { ...current, contracts };
    });
  }, []);

  const saveContract = useCallback(
    (data: ContractData) => {
      const now = new Date().toISOString();
      const id = data.id || `cnt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const existing = records?.contracts.find((c) => c.id === id);
      const event = { id: `act_${Date.now()}`, action: `Contract ${existing ? 'updated' : 'created'} (${data.status})`, actor: 'Workspace User', timestamp: now };
      const contract: Contract = JSON.parse(
        JSON.stringify({ ...data, id, ownerId: 'guest', activityHistory: [event, ...(data.activityHistory ?? existing?.activityHistory ?? [])], createdAt: existing?.createdAt ?? now, updatedAt: now }),
      );
      setContracts((list) => (list.some((c) => c.id === id) ? list.map((c) => (c.id === id ? contract : c)) : [contract, ...list]));
      return contract;
    },
    [records, setContracts],
  );

  const deleteContract = useCallback((id: string) => setContracts((list) => list.filter((c) => c.id !== id)), [setContracts]);

  return { records, setTasks, saveContract, deleteContract };
}
