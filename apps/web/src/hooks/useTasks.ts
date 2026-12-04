import { buildDemoTasks } from '../fixtures/demo/businessDemo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebase } from '../context/FirebaseContext';
import {
  getTodayIsoDate,
  isDueToday,
  isUpcoming,
  sanitizeTaskLink,
  sanitizeTaskTitle,
  type TaskLink,
  TASK_CONSTRAINTS,
  validateTaskInput,
  type CategoryFilter,
  type PriorityFilter,
  type Task,
  type TaskCategory,
  type TaskInput,
  type TaskPriority,
  type TaskViewFilter,
} from '../types/task';

export const GUEST_TASKS_STORAGE_KEY = 'daab-guest-tasks';
export const GUEST_TASKS_CLEARED_EVENT = 'daab-guest-tasks-cleared';
const GUEST_OWNER_ID = 'guest-local-user';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  return Date.now();
}

function normalizeCategory(raw: unknown): TaskCategory {
  if (raw === 'work' || raw === 'finance' || raw === 'health' || raw === 'personal') {
    return raw;
  }
  return 'personal';
}

function normalizePriority(raw: unknown): TaskPriority {
  if (raw === 'high' || raw === 'medium' || raw === 'low') {
    return raw;
  }
  return 'medium';
}

function normalizeDueTime(raw: unknown): string | null {
  if (typeof raw === 'string' && TASK_CONSTRAINTS.DUE_TIME_PATTERN.test(raw)) {
    return raw;
  }
  return null;
}

function sortTasks(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (!a.completed) {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) {
        return pDiff;
      }
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) {
        return -1;
      }
      if (!a.dueDate && b.dueDate) {
        return 1;
      }
      if (a.dueTime && b.dueTime && a.dueTime !== b.dueTime) {
        return a.dueTime.localeCompare(b.dueTime);
      }
      return b.createdAtMs - a.createdAtMs;
    }
    return b.updatedAtMs - a.updatedAtMs;
  });
}

function readGuestTasks(): Task[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_TASKS_STORAGE_KEY);
    // First visit on this device: show the demo tasks. Cleared data is stored as '[]' and stays empty.
    if (raw === null) return sortTasks(buildDemoTasks(new Date()));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const normalized: Task[] = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item): Task => ({
        id: typeof item.id === 'string' ? item.id : `guest-${Math.random().toString(36).slice(2)}`,
        ownerId: GUEST_OWNER_ID,
        title: typeof item.title === 'string' ? item.title : '',
        completed: Boolean(item.completed),
        priority: normalizePriority(item.priority),
        dueDate: typeof item.dueDate === 'string' ? item.dueDate : null,
        dueTime: normalizeDueTime(item.dueTime),
        category: normalizeCategory(item.category),
        link: sanitizeTaskLink(item.link as TaskLink | null | undefined),
        createdAtMs: typeof item.createdAtMs === 'number' ? item.createdAtMs : Date.now(),
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : Date.now(),
      }))
      .filter((t) => t.title.trim().length > 0);
    return sortTasks(normalized);
  } catch {
    return [];
  }
}

function writeGuestTasks(tasks: Task[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage quota errors
  }
}

function makeGuestTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `guest-${crypto.randomUUID()}`;
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useTasks() {
  const { user, isGuest, authReady } = useFirebase();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    if (isGuest && !user) {
      setTasks(readGuestTasks());
      setLoading(false);
      setActionError(null);

      const handleCleared = () => {
        setTasks([]);
      };
      window.addEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
      return () => {
        window.removeEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
      };
    }

    if (!authReady) {
      return;
    }

    if (!user) {
      setTasks([]);
      setLoading(false);
      setActionError(null);
      return;
    }

    setLoading(true);
    setActionError(null);

    const tasksQuery = query(
      collection(db, 'tasks'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      tasksQuery,
      (snapshot) => {
        const nextTasks: Task[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const rawPriority = data.priority;
          const priority: TaskPriority =
            rawPriority === 'high' || rawPriority === 'medium' || rawPriority === 'low'
              ? rawPriority
              : 'medium';

          return {
            id: docSnap.id,
            ownerId: typeof data.ownerId === 'string' ? data.ownerId : user.uid,
            title: typeof data.title === 'string' ? data.title : '',
            completed: Boolean(data.completed),
            priority,
            dueDate: typeof data.dueDate === 'string' ? data.dueDate : null,
            dueTime: normalizeDueTime(data.dueTime),
            category: normalizeCategory(data.category),
            link: sanitizeTaskLink(data.link as TaskLink | null | undefined),
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });

        setTasks(sortTasks(nextTasks));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'tasks');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => unsubscribe();
    // The uid, not the user object: renaming the account must not resubscribe and flash the skeleton.
  }, [authReady, user?.uid, isGuest]);

  const setPending = (id: string, isPending: boolean) => {
    setPendingIds((prev) => {
      if (isPending) {
        return { ...prev, [id]: true };
      }
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const addTask = useCallback(
    async (input: TaskInput): Promise<string | null> => {
      const validationError = validateTaskInput(input);
      if (validationError) {
        setActionError(validationError);
        return null;
      }

      if (isGuest && !user) {
        setActionError(null);
        const now = Date.now();
        const newId = makeGuestTaskId();
        const newTask: Task = {
          id: newId,
          ownerId: GUEST_OWNER_ID,
          title: sanitizeTaskTitle(input.title),
          completed: false,
          priority: input.priority,
          dueDate: input.dueDate ? input.dueDate : null,
          dueTime: input.dueTime ? input.dueTime : null,
          category: input.category,
          link: sanitizeTaskLink(input.link),
          createdAtMs: now,
          updatedAtMs: now,
        };
        setTasks((prev) => {
          const next = sortTasks([newTask, ...prev]);
          writeGuestTasks(next);
          return next;
        });
        return newId;
      }

      if (!user) {
        setActionError('You must be signed in to add tasks.');
        return null;
      }
      if (!TASK_CONSTRAINTS.OWNER_ID_PATTERN.test(user.uid)) {
        setActionError('Invalid account identifier.');
        return null;
      }

      setActionError(null);
      try {
        const ref = await addDoc(collection(db, 'tasks'), {
          ownerId: user.uid,
          title: sanitizeTaskTitle(input.title),
          completed: false,
          priority: input.priority,
          dueDate: input.dueDate ? input.dueDate : null,
          dueTime: input.dueTime ? input.dueTime : null,
          category: input.category,
          ...(sanitizeTaskLink(input.link) ? { link: sanitizeTaskLink(input.link) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return ref.id;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, 'tasks');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
        return null;
      }
    },
    [user, isGuest]
  );

  const addTasksBatch = useCallback(
    async (inputs: TaskInput[]): Promise<string[] | null> => {
      if (inputs.length === 0) {
        return null;
      }

      for (const item of inputs) {
        const err = validateTaskInput(item);
        if (err) {
          setActionError(err);
          return null;
        }
      }

      if (isGuest && !user) {
        setActionError(null);
        const now = Date.now();
        const created: Task[] = inputs.map((item, idx) => ({
          id: makeGuestTaskId(),
          ownerId: GUEST_OWNER_ID,
          title: sanitizeTaskTitle(item.title),
          completed: false,
          priority: item.priority,
          dueDate: item.dueDate ? item.dueDate : null,
          dueTime: item.dueTime ? item.dueTime : null,
          category: item.category,
          link: sanitizeTaskLink(item.link),
          createdAtMs: now + idx,
          updatedAtMs: now + idx,
        }));
        setTasks((prev) => {
          const next = sortTasks([...created, ...prev]);
          writeGuestTasks(next);
          return next;
        });
        return created.map((item) => item.id);
      }

      if (!user) {
        setActionError('You must be signed in to add tasks.');
        return null;
      }
      if (!TASK_CONSTRAINTS.OWNER_ID_PATTERN.test(user.uid)) {
        setActionError('Invalid account identifier.');
        return null;
      }

      setActionError(null);
      try {
        const batch = writeBatch(db);
        const tasksCol = collection(db, 'tasks');
        const createdIds: string[] = [];
        for (const item of inputs) {
          const newRef = doc(tasksCol);
          createdIds.push(newRef.id);
          batch.set(newRef, {
            ownerId: user.uid,
            title: sanitizeTaskTitle(item.title),
            completed: false,
            priority: item.priority,
            dueDate: item.dueDate ? item.dueDate : null,
            dueTime: item.dueTime ? item.dueTime : null,
            category: item.category,
            ...(sanitizeTaskLink(item.link) ? { link: sanitizeTaskLink(item.link) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        return createdIds;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, 'tasks');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
        return null;
      }
    },
    [user, isGuest]
  );

  const toggleTask = useCallback(
    async (task: Task): Promise<void> => {
      if (isGuest && !user) {
        setActionError(null);
        setTasks((prev) => {
          const next = sortTasks(
            prev.map((item) =>
              item.id === task.id
                ? { ...item, completed: !item.completed, updatedAtMs: Date.now() }
                : item
            )
          );
          writeGuestTasks(next);
          return next;
        });
        return;
      }

      if (!user || task.ownerId !== user.uid) {
        return;
      }
      setActionError(null);
      setPending(task.id, true);
      const path = `tasks/${task.id}`;
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          completed: !task.completed,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, path);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      } finally {
        setPending(task.id, false);
      }
    },
    [user, isGuest]
  );

  const updateTask = useCallback(
    async (task: Task, input: TaskInput): Promise<boolean> => {
      const validationError = validateTaskInput(input);
      if (validationError) {
        setActionError(validationError);
        return false;
      }

      if (isGuest && !user) {
        setActionError(null);
        setTasks((prev) => {
          const next = sortTasks(
            prev.map((item) =>
              item.id === task.id
                ? {
                    ...item,
                    title: sanitizeTaskTitle(input.title),
                    priority: input.priority,
                    dueDate: input.dueDate ? input.dueDate : null,
                    dueTime: input.dueTime ? input.dueTime : null,
                    category: input.category,
                    link: sanitizeTaskLink(input.link),
                    updatedAtMs: Date.now(),
                  }
                : item
            )
          );
          writeGuestTasks(next);
          return next;
        });
        return true;
      }

      if (!user || task.ownerId !== user.uid) {
        return false;
      }

      setActionError(null);
      setPending(task.id, true);
      const path = `tasks/${task.id}`;
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          title: sanitizeTaskTitle(input.title),
          priority: input.priority,
          dueDate: input.dueDate ? input.dueDate : null,
          dueTime: input.dueTime ? input.dueTime : null,
          category: input.category,
          ...(sanitizeTaskLink(input.link) || task.link ? { link: sanitizeTaskLink(input.link) } : {}),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, path);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
        return false;
      } finally {
        setPending(task.id, false);
      }
    },
    [user, isGuest]
  );

  const deleteTask = useCallback(
    async (task: Task): Promise<void> => {
      if (isGuest && !user) {
        setActionError(null);
        setTasks((prev) => {
          const next = prev.filter((item) => item.id !== task.id);
          writeGuestTasks(next);
          return next;
        });
        return;
      }

      if (!user || task.ownerId !== user.uid) {
        return;
      }
      setActionError(null);
      setPending(task.id, true);
      const path = `tasks/${task.id}`;
      try {
        await deleteDoc(doc(db, 'tasks', task.id));
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.DELETE, path);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      } finally {
        setPending(task.id, false);
      }
    },
    [user, isGuest]
  );

  const counts = useMemo(() => {
    const todayIso = getTodayIsoDate();
    let active = 0;
    let today = 0;
    let upcoming = 0;
    let completed = 0;
    let high = 0;
    let medium = 0;
    let low = 0;
    let work = 0;
    let finance = 0;
    let health = 0;
    let personal = 0;
    let completedWork = 0;
    let completedFinance = 0;
    let completedHealth = 0;
    let completedPersonal = 0;

    for (const task of tasks) {
      if (task.completed) {
        completed += 1;
        if (task.category === 'work') completedWork += 1;
        if (task.category === 'finance') completedFinance += 1;
        if (task.category === 'health') completedHealth += 1;
        if (task.category === 'personal') completedPersonal += 1;
      } else {
        active += 1;
        if (isDueToday(task.dueDate, todayIso) || (task.dueDate !== null && task.dueDate < todayIso)) {
          today += 1;
        }
        if (isUpcoming(task.dueDate, todayIso)) {
          upcoming += 1;
        }
        if (task.priority === 'high') high += 1;
        if (task.priority === 'medium') medium += 1;
        if (task.priority === 'low') low += 1;
        if (task.category === 'work') work += 1;
        if (task.category === 'finance') finance += 1;
        if (task.category === 'health') health += 1;
        if (task.category === 'personal') personal += 1;
      }
    }

    return {
      all: tasks.length,
      active,
      today,
      upcoming,
      completed,
      priority: {
        high,
        medium,
        low,
      },
      category: {
        work,
        finance,
        health,
        personal,
      },
      completedCategory: {
        work: completedWork,
        finance: completedFinance,
        health: completedHealth,
        personal: completedPersonal,
      },
    };
  }, [tasks]);

  const filterTasks = useCallback(
    (
      view: TaskViewFilter,
      priorityFilter: PriorityFilter,
      categoryFilter: CategoryFilter,
      searchQuery: string
    ) => {
      const todayIso = getTodayIsoDate();
      const needle = searchQuery.trim().toLowerCase();

      return tasks.filter((task) => {
        if (view === 'today') {
          if (task.completed) return false;
          const dueTodayOrOverdue =
            isDueToday(task.dueDate, todayIso) || (task.dueDate !== null && task.dueDate < todayIso);
          if (!dueTodayOrOverdue) return false;
        } else if (view === 'upcoming') {
          if (task.completed) return false;
          if (!isUpcoming(task.dueDate, todayIso)) return false;
        } else if (view === 'completed') {
          if (!task.completed) return false;
        }

        if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
          return false;
        }

        if (categoryFilter !== 'all' && task.category !== categoryFilter) {
          return false;
        }

        if (needle.length > 0 && !task.title.toLowerCase().includes(needle)) {
          return false;
        }

        return true;
      });
    },
    [tasks]
  );

  const restoreTask = useCallback(
    async (task: Task): Promise<string | null> => {
      if (isGuest && !user) {
        setActionError(null);
        const restoredId = makeGuestTaskId();
        setTasks((prev) => {
          const restored: Task = {
            ...task,
            id: restoredId,
            ownerId: GUEST_OWNER_ID,
            updatedAtMs: Date.now(),
          };
          const next = sortTasks([restored, ...prev]);
          writeGuestTasks(next);
          return next;
        });
        return restoredId;
      }

      if (!user || task.ownerId !== user.uid) {
        return null;
      }
      setActionError(null);
      try {
        const ref = await addDoc(collection(db, 'tasks'), {
          ownerId: user.uid,
          title: sanitizeTaskTitle(task.title),
          completed: task.completed,
          priority: task.priority,
          dueDate: task.dueDate ?? null,
          dueTime: task.dueTime ?? null,
          category: task.category ?? 'personal',
          ...(task.link ? { link: task.link } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return ref.id;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, 'tasks');
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
        return null;
      }
    },
    [user, isGuest]
  );

  return {
    tasks,
    loading,
    actionError,
    clearActionError: () => setActionError(null),
    pendingIds,
    counts,
    filterTasks,
    addTask,
    addTasksBatch,
    toggleTask,
    updateTask,
    deleteTask,
    restoreTask,
  };
}
