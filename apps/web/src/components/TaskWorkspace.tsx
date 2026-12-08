import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Inbox,
  Info,
  Menu,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { usePreferences } from '../context/PreferencesContext';
import { useTasks, GUEST_TASKS_CLEARED_EVENT } from '../hooks/useTasks';
import { parseTasksWithAI } from '../services/taskParser';
import {
  formatDueDateLabel,
  formatDueTimeLabel,
  getTodayIsoDate,
  isDueToday,
  TASK_CONSTRAINTS,
  type CategoryFilter,
  type Task,
  type TaskInput,
  type TaskViewFilter,
} from '../types/task';
import { clientFacingName } from '../screens/settings/settingsModel';
import { AiConsentModal } from './AiConsentModal';
import { TaskComposer } from './TaskComposer';
import { TaskRow, type TaskCompletionPhase } from './TaskRow';
import { CompletionAnalyticsCard } from './CompletionAnalyticsCard';
import { ContractsView } from './ContractsView';
import { InvoicesView } from './InvoicesView';
import { DocumentUploadModal } from './DocumentUploadModal';
import { QuickAddMenu, type QuickAddKind } from './QuickAddMenu';
import { HomeScreen } from '../screens/home/HomeScreen';
import { DauobScreen, type ContractDraft } from '../screens/dauob/DauobScreen';
import { withIdentity } from '../services/dauobExternal';
import { claimedInvoice, NEEDS_OWNER, type ExternalProfile } from '../services/dauobInbox';
import { useDauobExternal } from '../hooks/useDauobExternal';
import { useMailAutoReply } from '../hooks/useMailAutoReply';
import { useChatSync } from '../hooks/useChatSync';
import { ClientBrief } from '../screens/notifications/ClientBrief';
import { formatFullDate } from '../utils/format';
import { invoiceFromAction, invoiceWithPayment, renewedContract, verifyPaymentAction, type DauobAction } from '../services/dauobActions';
import { withOwnerParty } from '../services/dauobDraftShape';
import type { MailInvoicePrefill } from '../screens/invoices/invoiceFormModel';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { readGoogleReturn, withoutGoogleReturn } from '../services/googleLink';
import type { SettingsSection } from '../screens/settings/settingsModel';
import { isDauobEnabled } from '../services/dauob';
import { invoiceRemaining, isOpenInvoice, isoDay } from '../screens/home/homeModel';
import { AppNavigation } from '../shell/AppNavigation';
import { PhoneTabBar } from '../shell/PhoneTabBar';
import { PhoneHomeHeader } from '../screens/home/PhoneHomeHeader';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { buildNotifications, buildView, pruneState } from '../screens/notifications/notificationsModel';
import { useNotificationState } from '../hooks/useNotificationState';
import { logDauobActivity, removeDauobActivity, useDauobActivity } from '../hooks/useDauobActivity';
import { useOutboundSend } from '../hooks/useOutboundSend';
import { SunsetUndoBar } from '../ui/SunsetUndoBar';
import { TaskGroupsCard, TasksControls, TasksHeader, TasksSidePanel } from '../screens/tasks/TasksScreen';
import { applyLinkFilter, groupTasks, linkedPlan, type LinkFilter, type TaskRange } from '../screens/tasks/tasksModel';
import type { TaskLinkOption } from './TaskLinkSelect';
import type { TaskLink } from '../types/task';
import { BrandMark, Chip, TopBar, type AppSection } from '../ui';
import { useBusinessRecords } from '../hooks/useBusinessRecords';
import { saveFailureText, UploadStatusBar, useAttachFile } from './UploadStatus';
import { useFlipList } from '../hooks/useFlipList';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { thresholdsOf, useOnboardingProfile } from '../hooks/useOnboardingProfile';

const VIEW_ORDER: TaskViewFilter[] = ['today', 'upcoming', 'all', 'completed', 'contracts', 'invoices'];
const CELEBRATION_STORAGE_KEY = 'daab-celebration-date';

type PendingAiAction = { text: string; onDeclineFallback?: () => void };

export function TaskWorkspace() {
  const { user, isGuest, exitGuestMode, updateDisplayName } = useFirebase();
  const { lang, t } = useLanguage();
  const {
    calendarType,
    clockFormat,
    aiConsent,
    setAiConsent,
  } = usePreferences();
  const {
    tasks,
    loading,
    actionError,
    clearActionError,
    pendingIds,
    counts,
    filterTasks,
    addTask,
    addTasksBatch,
    toggleTask,
    updateTask,
    deleteTask,
    restoreTask,
  } = useTasks();

  const {
    contracts,
    invoices,
    loading: businessLoading,
    error: businessError,
    saveFailure,
    setSaveFailure,
    saveContract,
    deleteContract,
    saveInvoice,
    deleteInvoice,
    archiveDocuments,
  } = useBusinessRecords();

  const [documentUploadOpen, setDocumentUploadOpen] = useState(false);
  const { status: uploadStatus, attachFile } = useAttachFile(setSaveFailure);
  const [focusedContractId, setFocusedContractId] = useState<string | null>(null);
  const [focusedInvoiceId, setFocusedInvoiceId] = useState<string | null>(null);
  const [contractCreateRequest, setContractCreateRequest] = useState(0);
  const [invoiceCreateRequest, setInvoiceCreateRequest] = useState(0);
  // Steps taken from Home's suggestions: renew a contract, or invoice one.
  const [renewRequest, setRenewRequest] = useState<{ contractId: string; key: number } | null>(null);
  const [invoiceForContract, setInvoiceForContract] = useState<{ contractId: string; key: number } | null>(null);
  const clearRenewRequest = useCallback(() => setRenewRequest(null), []);
  const clearInvoiceForContract = useCallback(() => setInvoiceForContract(null), []);
  const [invoiceFromMail, setInvoiceFromMail] = useState<(MailInvoicePrefill & { cardId: string; key: number }) | null>(null);
  const clearInvoiceFromMail = useCallback(() => setInvoiceFromMail(null), []);
  const clearContractCreateRequest = useCallback(() => setContractCreateRequest(0), []);
  const clearInvoiceCreateRequest = useCallback(() => setInvoiceCreateRequest(0), []);
  const [activeView, setActiveView] = useState<TaskViewFilter>('today');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // Tasks screen (Figma 02): day / week / month range and the day picked in the week strip.
  const [taskRange, setTaskRange] = useState<TaskRange>('week');
  const [selectedDay, setSelectedDay] = useState(() => getTodayIsoDate());
  const [linkFilter, setLinkFilter] = useState<LinkFilter>('all');
  // «اجمعها»: show one record's linked tasks as a single date-ordered plan.
  const [linkFocus, setLinkFocus] = useState<TaskLink | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Settings (Figma 10 / M12) is a page of its own like Dauob; `settingsSection` opens it at a section.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<{ section: SettingsSection; key: number } | null>(null);
  // Google sent the browser back after the consent page.
  const [googleReturn, setGoogleReturn] = useState(() => readGoogleReturn(window.location.search));
  const [aiConsentOpen, setAiConsentOpen] = useState(false);
  const [lastDeletedTask, setLastDeletedTask] = useState<Task | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [completionPhase, setCompletionPhase] = useState<TaskCompletionPhase | null>(null);
  const [newlyAddedIds, setNewlyAddedIds] = useState<Set<string>>(() => new Set());
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [animatedPercent, setAnimatedPercent] = useState(0);
  const [celebrationActive, setCelebrationActive] = useState(false);
  const [viewDirection, setViewDirection] = useState<'forward' | 'back'>('forward');

  const prevViewIndexRef = useRef(VIEW_ORDER.indexOf('today'));
  const completionTimerRef = useRef<number | null>(null);
  const collapseTimerRef = useRef<number | null>(null);
  const prevPercentRef = useRef<number>(0);
  const celebratedTodayRef = useRef<boolean>(false);

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedDrafts, setParsedDrafts] = useState<TaskInput[]>([]);
  // Dauob is a page of its own (Figma 06 / M11) shown in place of the active view.
  const [dauobOpen, setDauobOpen] = useState(false);
  // Invoice details / form (M14, M15) fill the phone screen like Dauob: no app header, top bar or FAB.
  const [invoiceSubpage, setInvoiceSubpage] = useState(false);
  // Notifications (Figma 14 / M16) is a page of its own like Dauob and Settings, opened from the bell.
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const fullScreenOnPhone = dauobOpen || settingsOpen || notificationsOpen || (activeView === 'invoices' && invoiceSubpage);
  // Dauob, Settings and Notifications replace the active view while open.
  const pageOpen = dauobOpen || settingsOpen || notificationsOpen;
  const [dauobPrompt, setDauobPrompt] = useState<{ text: string; key: number } | null>(null);
  const [dauobProposal, setDauobProposal] = useState<{ action: DauobAction; key: number } | null>(null);
  const [contractDraftRequest, setContractDraftRequest] = useState<{ draft: ContractDraft; key: number } | null>(null);

  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileOpenRef = useRef(false);
  const pendingAiActionRef = useRef<PendingAiAction | null>(null);

  const guestActive = isGuest && !user;

  // Figma navigation: Home / Tasks / Contracts / Invoices / Dauob / Settings mapped onto the existing views.
  const TASK_VIEWS: TaskViewFilter[] = ['all', 'upcoming', 'completed'];
  const activeSection: AppSection | null = notificationsOpen
    ? null
    : settingsOpen
    ? 'settings'
    : dauobOpen
      ? 'dauob'
      : activeView === 'today'
      ? 'home'
      : activeView === 'contracts' || activeView === 'invoices'
        ? activeView
        : 'tasks';
  const firstName = user?.displayName?.trim().split(/\s+/)[0];
  const ownerKey = user?.uid ?? (guestActive ? 'guest' : null);
  // Once opened, Dauob stays mounted behind the other pages, so a reply still being written is not lost.
  const [dauobOwner, setDauobOwner] = useState<string | null | undefined>(undefined);
  if (dauobOpen && dauobOwner !== ownerKey) setDauobOwner(ownerKey);
  const dauobMounted = dauobOpen || dauobOwner === ownerKey;
  // Clearing guest data also drops the chat held in memory, so it is not written back.
  useEffect(() => {
    const forget = () => {
      setDauobOwner(undefined);
      setDauobPrompt(null);
      setDauobProposal(null);
    };
    window.addEventListener(GUEST_TASKS_CLEARED_EVENT, forget);
    return () => window.removeEventListener(GUEST_TASKS_CLEARED_EVENT, forget);
  }, []);
  useChatSync(user?.uid);
  const { profile: onboardingProfile, save: saveProfile } = useOnboardingProfile(ownerKey);
  const contractDays = thresholdsOf(onboardingProfile).endingDays;
  // Your side of a new contract: your latest contract's first party, else the onboarding business name.
  const ownerParty = useMemo(() => {
    const latest = [...contracts].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]?.firstParty;
    if (latest?.name) return latest;
    return { name: onboardingProfile.businessName || user?.displayName || '', email: user?.email ?? '' };
  }, [contracts, onboardingProfile.businessName, user]);
  useDocumentTitle(
    notificationsOpen ? t.notifications.title : settingsOpen ? t.settings.title : dauobOpen ? t.dauob.title : activeView === 'today' ? t.dashboard.pageTitle : TASK_VIEWS.includes(activeView) ? t.ui.nav.tasks : t.views[activeView],
  );
  // Contracts and invoices a task can be linked to (composer + row editor).
  const linkOptions = useMemo<TaskLinkOption[]>(
    () => [
      ...contracts.map((c) => ({ link: { type: 'contract' as const, id: c.id, label: c.secondParty.name || c.title }, text: `${c.title} · ${c.secondParty.name}` })),
      ...invoices.map((i) => ({ link: { type: 'invoice' as const, id: i.id, label: i.client.name || i.invoiceNumber }, text: `${i.invoiceNumber} · ${i.client.name}` })),
    ],
    [contracts, invoices],
  );
  const openTaskLink = (link: TaskLink) => (link.type === 'contract' ? handleOpenContractFromHome(link.id) : handleOpenInvoiceFromHome(link.id));
  // Notifications are rebuilt once a minute (task reminders appear an hour before their time).
  const nowMinute = Math.floor(now.getTime() / 60_000);
  const notificationsNow = useMemo(() => new Date(nowMinute * 60_000), [nowMinute]);
  const { entries: dauobActivity } = useDauobActivity(ownerKey);
  const notificationState = useNotificationState(ownerKey);
  // Client conversations: the server answers with these settings and returns its brief.
  const externalProfile = useMemo<ExternalProfile | null>(() => {
    const ownerName = clientFacingName(onboardingProfile.introName, onboardingProfile.businessName, user?.displayName);
    if (!user || !ownerName || businessLoading) return null;
    const parties = [...contracts.map((c) => c.secondParty), ...invoices.map((i) => i.client)];
    const contacts = new Map(parties.filter((p) => p.email || p.phone).map((p) => [`${p.email ?? ''}|${p.phone ?? ''}`, { name: p.name, email: p.email, phone: p.phone }]));
    return {
      ownerName,
      autoReply: onboardingProfile.autoReply,
      contacts: [...contacts.values()].slice(0, 500),
      channel: onboardingProfile.contactChannel,
      unavailable: onboardingProfile.unavailable && { ...onboardingProfile.unavailable, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      excluded: onboardingProfile.excluded,
    };
  }, [user, onboardingProfile, contracts, invoices, businessLoading]);
  const getToken = useMemo(() => (user ? () => user.getIdToken() : null), [user]);
  const external = useDauobExternal(getToken, externalProfile);
  // «Dauob answers client mail»: the same name and client addresses, sent to the server only while it is on.
  const mailAutoProfile = useMemo(
    () =>
      externalProfile
        ? {
            ownerName: externalProfile.ownerName,
            contacts: externalProfile.contacts.flatMap((c) => (c.email ? [{ email: c.email, name: c.name }] : [])),
            // What Dauob may tell a client about the business.
            business: { name: onboardingProfile.businessName.trim() || undefined, type: onboardingProfile.businessType ?? undefined },
          }
        : null,
    [externalProfile, onboardingProfile.businessName, onboardingProfile.businessType],
  );
  const mailAuto = useMailAutoReply(Boolean(user), mailAutoProfile);
  const notifications = useMemo(
    () => buildNotifications(tasks, contracts, invoices, dauobActivity, notificationsNow, contractDays, { channel: onboardingProfile.contactChannel, optedOut: external.optedOut }),
    [tasks, contracts, invoices, dauobActivity, notificationsNow, contractDays, onboardingProfile.contactChannel, external.optedOut],
  );
  const openClaims = external.events.filter((e) => NEEDS_OWNER.has(e.kind) && !notificationState.state.dismissed.includes(e.id)).length;
  const unreadNotifications = useMemo(
    () => buildView(notifications, notificationState.state, 'all', true, notificationsNow).unreadCount + openClaims,
    [notifications, notificationState.state, notificationsNow, openClaims],
  );
  // Forget read / dismissed ids of notifications that no longer exist, once the records have loaded.
  const recordsLoaded = !loading && !businessLoading;
  const { state: notifState, replace: replaceNotifState } = notificationState;
  useEffect(() => {
    if (!recordsLoaded || !ownerKey) return;
    const pruned = pruneState(notifState, new Set([...notifications.map((n) => n.id), ...external.events.map((e) => e.id)]), isoDay(notificationsNow));
    if (
      pruned.read.length !== notifState.read.length ||
      pruned.dismissed.length !== notifState.dismissed.length ||
      Object.keys(pruned.snoozed).length !== Object.keys(notifState.snoozed).length
    ) {
      replaceNotifState(pruned);
    }
  }, [recordsLoaded, ownerKey, notifications, notifState, notificationsNow, replaceNotifState]);

  useEffect(() => {
    const minute = (date: Date) => Math.floor(date.getTime() / 60_000);
    // Only a new minute re-renders: nothing on screen counts seconds.
    const interval = window.setInterval(() => {
      setNow((prev) => (minute(new Date()) === minute(prev) ? prev : new Date()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (wasMobileOpenRef.current && !mobileMenuOpen) {
      menuButtonRef.current?.focus();
    }
    wasMobileOpenRef.current = mobileMenuOpen;
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!lastDeletedTask) {
      return;
    }
    const timer = window.setTimeout(() => {
      setLastDeletedTask(null);
    }, 5000); // the guide's undo window; .daab-undo-bar shows it shrinking
    return () => window.clearTimeout(timer);
  }, [lastDeletedTask]);

  const executeSmartParse = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) {
        setParseError(t.composer.emptyParseError);
        return;
      }

      setParsing(true);
      setParseError(null);
      try {
        const extracted = await parseTasksWithAI(cleaned);
        setParsedDrafts(extracted);
      } catch (err) {
        setParseError(
          err instanceof Error ? err.message : t.composer.parseFallbackError
        );
      } finally {
        setParsing(false);
      }
    },
    [t.composer.emptyParseError, t.composer.parseFallbackError]
  );

  const runSmartParse = useCallback(
    async (rawText: string, onDeclineFallback?: () => void) => {
      if (aiConsent !== 'granted') {
        if (aiConsent === 'declined') {
          onDeclineFallback?.();
          return;
        }
        pendingAiActionRef.current = { text: rawText, onDeclineFallback };
        setAiConsentOpen(true);
        return;
      }
      await executeSmartParse(rawText);
    },
    [aiConsent, executeSmartParse]
  );

  const handleAllowAiConsent = () => {
    setAiConsent('granted');
    setAiConsentOpen(false);
    const pending = pendingAiActionRef.current;
    pendingAiActionRef.current = null;
    if (!pending) return;
    void executeSmartParse(pending.text);
  };

  const handleDeclineAiConsent = () => {
    setAiConsent('declined');
    setAiConsentOpen(false);
    const pending = pendingAiActionRef.current;
    pendingAiActionRef.current = null;
    pending?.onDeclineFallback?.();
  };

  const handleOpenComposer = () => {
    setComposerOpen(true);
    window.setTimeout(() => {
      composerInputRef.current?.focus();
    }, 0);
  };

  const handleQuickAdd = (kind: QuickAddKind) => {
    setMobileMenuOpen(false);
    if (kind === 'task') {
      handleOpenComposer();
      return;
    }
    setComposerOpen(false);
    if (kind === 'import') {
      setDocumentUploadOpen(true);
      return;
    }
    if (kind === 'contract') {
      setFocusedContractId(null);
      setContractCreateRequest((n) => n + 1);
      setActiveView('contracts');
    } else {
      setFocusedInvoiceId(null);
      setInvoiceCreateRequest((n) => n + 1);
      setActiveView('invoices');
    }
  };

  const handleUpdateDraft = (index: number, patch: Partial<TaskInput>) => {
    setParsedDrafts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const handleCycleDraftCategory = (index: number) => {
    const order = TASK_CONSTRAINTS.CATEGORIES;
    setParsedDrafts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const nextIdx = (order.indexOf(item.category) + 1) % order.length;
        return { ...item, category: order[nextIdx] };
      })
    );
  };

  const handleRemoveDraft = (index: number) => {
    setParsedDrafts((prev) => prev.filter((_, idx) => idx !== index));
  };

  const visibleTasks = filterTasks(activeView, 'all', categoryFilter, searchQuery);
  const hasActiveFilters = categoryFilter !== 'all' || searchQuery.trim().length > 0;
  const emptyState = t.workspace.emptyCopy[activeView];
  const hasAnyTasks = tasks.length > 0;

  const { highPriorityTasks, secondaryTasks } = useMemo(() => {
    if (activeView === 'completed') {
      return { highPriorityTasks: [] as Task[], secondaryTasks: visibleTasks };
    }
    const high: Task[] = [];
    const rest: Task[] = [];
    for (const task of visibleTasks) {
      if (task.priority === 'high') {
        high.push(task);
      } else {
        rest.push(task);
      }
    }
    return { highPriorityTasks: high, secondaryTasks: rest };
  }, [activeView, visibleTasks]);

  const summaryStats = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayDueTasks = tasks.filter(
      (task) =>
        isDueToday(task.dueDate, todayIso) ||
        (task.dueDate !== null && task.dueDate < todayIso)
    );
    const total = todayDueTasks.length > 0 ? todayDueTasks.length : tasks.length;
    const done =
      todayDueTasks.length > 0
        ? todayDueTasks.filter((tItem) => tItem.completed).length
        : counts.completed;
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;

    const nextTask = tasks.find((tItem) => !tItem.completed) ?? null;
    return { total, done, percent, nextTask, todayIso };
  }, [tasks, counts.completed]);

  const resetFilters = () => {
    setCategoryFilter('all');
    setSearchQuery('');
  };

  const handleSelectView = useCallback((nextView: TaskViewFilter) => {
    const prevIdx = prevViewIndexRef.current;
    const nextIdx = VIEW_ORDER.indexOf(nextView);
    setViewDirection(nextIdx >= prevIdx ? 'forward' : 'back');
    prevViewIndexRef.current = nextIdx;
    setActiveView(nextView);
    // An open task form must not follow the user to another page (its typed text is kept).
    setComposerOpen(false);
    setDauobOpen(false);
    setSettingsOpen(false);
    setNotificationsOpen(false);
    // Reset category + search filters whenever the user switches views
    setCategoryFilter('all');
    setSearchQuery('');
  }, []);

  const hasAnyRecords = tasks.length + contracts.length + invoices.length > 0;

  const openDauob = useCallback((prompt?: string) => {
    if (prompt?.trim()) setDauobPrompt({ text: prompt, key: Date.now() });
    setDauobOpen(true);
    setSettingsOpen(false);
    setNotificationsOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const openSettings = useCallback((section?: SettingsSection) => {
    setSettingsOpen(true);
    setDauobOpen(false);
    setNotificationsOpen(false);
    setSettingsSection(section ? { section, key: Date.now() } : null);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    if (!googleReturn) return;
    window.history.replaceState(null, '', withoutGoogleReturn(window.location));
    openSettings('integrations');
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNotifications = useCallback(() => {
    setNotificationsOpen(true);
    setDauobOpen(false);
    setSettingsOpen(false);
    window.scrollTo({ top: 0 });
  }, []);
  const askDauob = isDauobEnabled ? openDauob : undefined;

  const handleOpenContractFromHome = useCallback(
    (id: string) => {
      setFocusedContractId(id);
      handleSelectView('contracts');
    },
    [handleSelectView]
  );
  const handleOpenInvoiceFromHome = useCallback(
    (id: string) => {
      setFocusedInvoiceId(id);
      handleSelectView('invoices');
    },
    [handleSelectView]
  );

  useEffect(() => {
    if (!loading) {
      setShowSkeleton(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowSkeleton(true);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    return () => {
      if (completionTimerRef.current) window.clearTimeout(completionTimerRef.current);
      if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current);
    };
  }, []);

  const handleToggleTask = useCallback(
    (task: Task) => {
      if (task.completed) {
        void toggleTask(task);
        return;
      }

      if (completingTaskId === task.id) {
        return;
      }

      if (completingTaskId) {
        const prevTask = tasks.find((t) => t.id === completingTaskId);
        if (prevTask) void toggleTask(prevTask);
        if (completionTimerRef.current) window.clearTimeout(completionTimerRef.current);
        if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current);
      }

      const isReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (isReduced) {
        void toggleTask(task);
        return;
      }

      setCompletingTaskId(task.id);
      setCompletionPhase('holding');

      completionTimerRef.current = window.setTimeout(() => {
        setCompletionPhase('collapsing');
        collapseTimerRef.current = window.setTimeout(() => {
          void toggleTask(task);
          setCompletingTaskId(null);
          setCompletionPhase(null);
        }, 250);
      }, 600);
    },
    [completingTaskId, tasks, toggleTask],
  );

  const handleUndoComplete = useCallback(() => {
    if (completionTimerRef.current) window.clearTimeout(completionTimerRef.current);
    if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current);
    setCompletingTaskId(null);
    setCompletionPhase(null);
  }, []);

  const handleAddTask = useCallback(
    async (input: TaskInput) => {
      const id = await addTask(input);
      if (id) {
        setNewlyAddedIds((prev) => new Set(prev).add(id));
        window.setTimeout(() => {
          setNewlyAddedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, 800);
      }
      return id;
    },
    [addTask],
  );

  const handleAddTasksBatch = useCallback(
    async (inputs: TaskInput[]) => {
      const ids = await addTasksBatch(inputs);
      if (ids && ids.length > 0) {
        setNewlyAddedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        });
        window.setTimeout(() => {
          setNewlyAddedIds((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => next.delete(id));
            return next;
          });
        }, 800);
      }
      return ids;
    },
    [addTasksBatch],
  );

  useEffect(() => {
    const start = prevPercentRef.current;
    const target = summaryStats.percent;
    prevPercentRef.current = target;
    if (start === target) {
      setAnimatedPercent(target);
      return;
    }

    const isReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReduced) {
      setAnimatedPercent(target);
      return;
    }

    const startTime = performance.now();
    const duration = 400;

    let rafId: number;
    const step = (currentTime: number) => {
      const elapsed = Math.min(currentTime - startTime, duration);
      const progress = elapsed / duration;
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + (target - start) * easeOut);
      setAnimatedPercent(current);

      if (elapsed < duration) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setAnimatedPercent(target);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [summaryStats.percent]);

  const allTodayDone = summaryStats.total > 0 && summaryStats.done === summaryStats.total;

  useEffect(() => {
    if (allTodayDone) {
      try {
        const recorded = localStorage.getItem(CELEBRATION_STORAGE_KEY);
        if (recorded !== summaryStats.todayIso && !celebratedTodayRef.current) {
          celebratedTodayRef.current = true;
          localStorage.setItem(CELEBRATION_STORAGE_KEY, summaryStats.todayIso);
          setCelebrationActive(true);
          const timer = window.setTimeout(() => {
            setCelebrationActive(false);
          }, 800);
          return () => window.clearTimeout(timer);
        }
      } catch {
        // ignore storage error
      }
    }
  }, [allTodayDone, summaryStats.todayIso]);

  const orderKey = useMemo(() => visibleTasks.map((t) => t.id).join(','), [visibleTasks]);
  const skipFlipIds = useMemo(() => {
    const set = new Set<string>(newlyAddedIds);
    if (completingTaskId) set.add(completingTaskId);
    return set;
  }, [newlyAddedIds, completingTaskId]);
  const { setItemRef } = useFlipList(orderKey, skipFlipIds);
  const completingTask = completingTaskId ? tasks.find((t) => t.id === completingTaskId) ?? null : null;

  const handleDeleteWithUndo = async (task: Task) => {
    await deleteTask(task);
    setLastDeletedTask(task);
  };

  const handleUndoDelete = async () => {
    if (!lastDeletedTask || restoring) {
      return;
    }
    setRestoring(true);
    const ok = await restoreTask(lastDeletedTask);
    setRestoring(false);
    if (ok) {
      setLastDeletedTask(null);
    }
  };

  const nextTaskMeta = useMemo(() => {
    const next = summaryStats.nextTask;
    if (!next) return null;
    const timeLabel = formatDueTimeLabel(next.dueTime, lang, clockFormat);
    const dateLabel = formatDueDateLabel(next.dueDate, summaryStats.todayIso, lang, calendarType);
    const parts = [t.categories[next.category], timeLabel || dateLabel].filter(Boolean);
    return parts.join(' · ');
  }, [summaryStats.nextTask, summaryStats.todayIso, lang, t.categories, clockFormat, calendarType]);

  const navigateSection = (section: AppSection) => {
    if (section === 'settings') openSettings();
    else if (section === 'dauob') openDauob();
    else if (section === 'home') handleSelectView('today');
    else if (section === 'tasks') handleSelectView('all');
    else handleSelectView(section);
  };
  const accountName = guestActive ? t.header.guestName : user?.displayName || user?.email || t.header.accountFallback;

  // Outbound sends and their five-second undo (the bar stays across page changes).
  /** Carries out what the owner approved on a Dauob card. Undo goes through the same save paths. */
  const handleDauobAct = (action: DauobAction, draft?: ContractDraft): { undo?: () => void; saved?: Promise<boolean> } | null => {
    const today = getTodayIsoDate();
    switch (action.type) {
      case 'createTask': {
        const created = handleAddTasksBatch([action.input]);
        return { undo: () => send.api.removeTasks(created) };
      }
      case 'updateTask': {
        const task = tasks.find((item) => item.id === action.taskId);
        if (!task) return null;
        const input = { title: task.title, priority: task.priority, dueDate: task.dueDate, dueTime: task.dueTime, category: task.category, link: task.link ?? null };
        const edits = Boolean(action.dueDate || action.priority || action.newTitle);
        if (edits) {
          void updateTask(task, { ...input, title: action.newTitle ?? task.title, dueDate: action.dueDate ?? task.dueDate, priority: action.priority ?? task.priority });
        }
        if (action.completed !== undefined) void toggleTask(task);
        return {
          undo: () => {
            if (edits) void updateTask(task, input);
            if (action.completed !== undefined) void toggleTask({ ...task, completed: action.completed! });
          },
        };
      }
      case 'createInvoice': {
        const saved = saveInvoice(invoiceFromAction(action, { invoices, contracts }, ownerParty, today));
        return { undo: () => deleteInvoice(saved.id) };
      }
      case 'recordPayment':
      case 'setInvoiceDue': {
        const invoice = invoices.find((item) => item.id === action.invoiceId);
        if (!invoice) return null;
        saveInvoice(action.type === 'recordPayment' ? invoiceWithPayment(invoice, action.amount, today) : { ...invoice, dueDate: action.dueDate });
        return { undo: () => send.api.saveInvoice(invoice) };
      }
      case 'verifyPayment':
      case 'setInvoiceStatus': {
        // The owner's approval is the confirmation: nothing else ever marks a claimed payment as received.
        const invoice = invoices.find((item) => item.id === action.invoiceId);
        if (!invoice) return null;
        if (action.type === 'setInvoiceStatus') saveInvoice({ ...invoice, status: action.status });
        else {
          const amount = Math.min(action.amount, invoiceRemaining(invoice));
          if (!isOpenInvoice(invoice) || amount <= 0) return null;
          saveInvoice(invoiceWithPayment(invoice, amount, today, action.reference));
        }
        return { undo: () => send.api.saveInvoice(invoice) };
      }
      case 'renewContract': {
        const contract = contracts.find((item) => item.id === action.contractId);
        if (!contract) return null;
        const saved = saveContract(renewedContract(contract, { startDate: action.startDate, endDate: action.endDate }));
        return { undo: () => deleteContract(saved.id) };
      }
      case 'notify': {
        const id = logDauobActivity(ownerKey, 'note', action.message);
        return { undo: () => removeDauobActivity(ownerKey, id) };
      }
      case 'appearance':
        return null; // Applied by the Dauob screen itself.
      case 'setNames': {
        const before = onboardingProfile;
        const { account, client, previousAccount } = action;
        if (account && !user) return null;
        if (client) saveProfile({ ...before, introName: client });
        const saved = account ? updateDisplayName(account) : undefined;
        return {
          saved,
          undo: () => {
            if (client) saveProfile(before);
            if (account && previousAccount) void updateDisplayName(previousAccount);
          },
        };
      }
      case 'saveDraft': {
        if (!draft) return null;
        const { dauobCardId: _card, ...contract } = draft;
        const saved = saveContract({ ...withOwnerParty(contract, ownerParty), status: 'draft' });
        return { undo: () => deleteContract(saved.id) };
      }
      case 'open': {
        if (action.id && action.screen === 'invoices') handleOpenInvoiceFromHome(action.id);
        else if (action.id && action.screen === 'contracts') handleOpenContractFromHome(action.id);
        else if (action.screen === 'settings') openSettings('notifications');
        else handleSelectView(action.screen === 'home' ? 'today' : action.screen === 'tasks' ? 'all' : action.screen);
        return {};
      }
      // Printed from its card in the chat (screens/dauob/PrintCard): nothing to carry out.
      case 'print':
        return {};
    }
  };

  const send = useOutboundSend({
    invoices,
    saveInvoice,
    createTasks: handleAddTasksBatch,
    deleteTask,
    taskOwnerId: user?.uid ?? '',
    activityOwner: ownerKey,
  });

  return (
    <div className="min-h-dvh bg-surface text-ink flex transition-colors motion-reduce:transition-none">
      {send.pending && (
        <SunsetUndoBar
          key={send.pending.key}
          message={send.pending.message}
          undoLabel={t.workspace.undo}
          onUndo={() => {
            send.pending?.undo();
            send.dismiss();
          }}
          onExpire={send.dismiss}
        />
      )}
      <AppNavigation
        active={activeSection}
        hiddenSections={isDauobEnabled ? [] : ['dauob']}
        onNavigate={navigateSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenPrivacyAccount={() => openSettings('security')}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="max-[599px]:hidden lg:hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pt-[max(0.625rem,env(safe-area-inset-top))] border-b border-line bg-surface">
          <div className="flex items-center gap-2 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.shell.openMenu}
              aria-expanded={mobileMenuOpen}
              className="daab-focus-ring w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <BrandMark width={40} className="text-ink dark:text-logo-cream" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <QuickAddMenu variant="compact" onSelect={handleQuickAdd} />
          </div>
        </div>
        </div>

        <main
          className={`flex-1 px-4 sm:px-8 py-4 sm:py-7 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pb-[max(7.5rem,calc(env(safe-area-inset-bottom)+6.5rem))] min-[600px]:pb-[max(2rem,env(safe-area-inset-bottom))] ${
            fullScreenOnPhone ? 'max-[599px]:pt-[max(1.5rem,env(safe-area-inset-top))]' : ''
          } ${
            // Dauob fills the phone screen itself, composer at the bottom (M11): no room kept below it.
            dauobOpen ? 'max-[599px]:!pb-[max(1rem,env(safe-area-inset-bottom))]' : ''
          }`}
        >
          <div className="daab-page max-w-[1400px] mx-auto space-y-4 min-[600px]:space-y-6">
            {!pageOpen && activeView === 'today' && (
              <PhoneHomeHeader
                firstName={firstName}
                initial={Array.from(accountName.trim())[0] ?? ''}
                hasUnread={unreadNotifications > 0}
                onOpenNotifications={openNotifications}
                onOpenAccount={() => openSettings()}
                quickAdd={<QuickAddMenu variant="sheet" onSelect={handleQuickAdd} />}
              />
            )}

            <TopBar
              className={fullScreenOnPhone ? 'max-[599px]:hidden' : ''}
              searchValue={searchQuery}
              onSearchChange={setSearchQuery}
              onAskDauob={isDauobEnabled ? () => openDauob() : undefined}
              hasUnread={unreadNotifications > 0}
              onOpenNotifications={openNotifications}
              notificationsActive={notificationsOpen}
              actions={<QuickAddMenu variant="compact" onSelect={handleQuickAdd} />}
            />

            {notificationsOpen && (
              <NotificationsScreen
                notifications={notifications}
                state={notificationState.state}
                now={notificationsNow}
                onMarkRead={notificationState.markRead}
                onDismiss={notificationState.dismiss}
                onSnooze={notificationState.snooze}
                onSetAlert={notificationState.setAlert}
                onBack={() => handleSelectView('today')}
                onOpenInvoice={handleOpenInvoiceFromHome}
                onOpenContract={handleOpenContractFromHome}
                onOpenTasks={() => handleSelectView('all')}
                callsOnly={onboardingProfile.contactChannel === 'calls'}
                onReviewReminder={(client, invoiceNumber) => openDauob(t.notifications.reminderPrompt(client, invoiceNumber))}
                brief={
                  <ClientBrief
                    events={external.events}
                    held={external.held}
                    optedOut={external.optedOut}
                    channel={onboardingProfile.contactChannel ?? 'messages'}
                    contacts={externalProfile?.contacts ?? []}
                    onHold={external.hold}
                    onSchedule={async (title, dueDate, dueTime) => Boolean(await handleAddTask({ title, dueDate, dueTime, priority: 'medium', category: 'work', link: null }))}
                    dismissed={notificationState.state.dismissed}
                    onDismiss={notificationState.dismiss}
                    onVerifyPayment={(event) => {
                      // The claim only builds a card; the invoice changes when the owner approves it.
                      const invoice = claimedInvoice(invoices, event);
                      if (!invoice) return false;
                      setDauobProposal({ action: verifyPaymentAction(invoice, event.claim ?? {}), key: Date.now() });
                      openDauob();
                      return true;
                    }}
                  />
                }
                onPrepareOutreach={(n) => {
                  // Opens in the owner's own mail app: he reads it and sends it himself.
                  const O = t.notifications.outreach;
                  const owner = clientFacingName(onboardingProfile.introName, onboardingProfile.businessName, user?.displayName);
                  const text = O.body(n.party, n.title, formatFullDate(n.endDate, lang));
                  const body = owner ? withIdentity(text, owner, lang) : text;
                  window.location.href = `mailto:${encodeURIComponent(n.email ?? '')}?subject=${encodeURIComponent(O.subject(n.title))}&body=${encodeURIComponent(body)}`;
                }}
                onOpenSettings={() => openSettings('notifications')}
              />
            )}

            {settingsOpen && (
              <SettingsScreen
                ownerKey={ownerKey}
                initialSection={settingsSection}
                onBack={() => handleSelectView('today')}
                googleReturn={googleReturn}
                onGoogleReturnShown={() => setGoogleReturn(null)}
                mailAuto={user ? mailAuto : undefined}
              />
            )}

            {dauobMounted && (
              <div key={ownerKey ?? 'guest'} hidden={!dauobOpen} className={dauobOpen ? 'contents' : undefined}>
                <DauobScreen
                  visible={dauobOpen}
                  onAct={handleDauobAct}
                  outbound={send.api}
                  tasks={tasks}
                  contracts={contracts}
                  invoices={invoices}
                  firstName={firstName}
                  fullName={user?.displayName?.trim() || undefined}
                  ownerKey={ownerKey}
                  initialPrompt={dauobPrompt}
                  proposal={dauobProposal}
                  external={external}
                  mailAuto={mailAuto}
                  onBack={() => handleSelectView('today')}
                  onCreateTasks={handleAddTasksBatch}
                  onOpenInvoice={handleOpenInvoiceFromHome}
                  onOpenInvoiceDraft={(prefill) => {
                    setInvoiceFromMail({ ...prefill, key: Date.now() });
                    handleSelectView('invoices');
                  }}
                  onOpenContractDraft={(draft) => {
                    setContractDraftRequest({ draft, key: Date.now() });
                    handleSelectView('contracts');
                  }}
                />
              </div>
            )}

            {!pageOpen && TASK_VIEWS.includes(activeView) && (
              <>
                <TasksHeader tasks={tasks} todayIso={getTodayIsoDate()} onNewTask={handleOpenComposer} />
                <TasksControls
                  range={taskRange}
                  onRange={(range) => {
                    setTaskRange(range);
                    setSelectedDay(getTodayIsoDate());
                  }}
                  category={categoryFilter}
                  onCategory={(c) => {
                    setLinkFocus(null);
                    setCategoryFilter(c);
                  }}
                  linkFilter={linkFilter}
                  onLinkFilter={(f) => {
                    setLinkFocus(null);
                    setLinkFilter(f);
                  }}
                />
                {linkFocus && (
                  <div role="status" className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-field bg-tint px-[var(--space-4)] py-[var(--space-2)]">
                    <p className="font-body text-[14px] font-medium text-on-tint">{t.tasks.showingLinked(linkFocus.type, linkFocus.label)}</p>
                    <button type="button" onClick={() => setLinkFocus(null)} className="daab-focus-ring min-h-[44px] rounded-field px-[var(--space-2)] font-body text-[14px] font-medium text-on-tint underline">
                      {t.tasks.clearLinked}
                    </button>
                  </div>
                )}
              </>
            )}

            {!pageOpen && activeView === 'today' && (
              <HomeScreen
                ownerKey={ownerKey}
                clientEvents={external.events}
                mailAuto={user ? mailAuto : undefined}
                clientChannels={external.channels}
                optedOut={external.optedOut}
                clearedEvents={notificationState.state.dismissed}
                onRenewContract={(contractId) => {
                  setRenewRequest({ contractId, key: Date.now() });
                  handleSelectView('contracts');
                }}
                onInvoiceContract={(contractId) => {
                  setInvoiceForContract({ contractId, key: Date.now() });
                  handleSelectView('invoices');
                }}
                onOpenNotifications={openNotifications}
                onNewContract={() => handleQuickAdd('contract')}
                send={send.api}
                tasks={tasks}
                contracts={contracts}
                invoices={invoices}
                firstName={firstName}
                searchQuery={searchQuery}
                onOpenInvoice={handleOpenInvoiceFromHome}
                onOpenContract={handleOpenContractFromHome}
                onOpenInvoices={() => handleSelectView('invoices')}
                onOpenTasks={() => handleSelectView('all')}
                onAddTask={handleAddTask}
              />
            )}

            <div className={`grid grid-cols-1 xl:grid-cols-12 gap-4 min-[600px]:gap-6 items-start ${activeView === 'today' || pageOpen ? 'hidden' : ''}`}>
              {/* Contracts (Figma 03/04) use the full width; other views keep the 8 + 4 grid. */}
              <div className={`${activeView === 'contracts' || activeView === 'invoices' ? 'xl:col-span-12' : 'xl:col-span-8'} space-y-4 min-[600px]:space-y-5`}>
                <TaskComposer
                  open={composerOpen}
                  onClose={() => setComposerOpen(false)}
                  onAddTask={handleAddTask}
                  onAddTasksBatch={handleAddTasksBatch}
                  inputRef={composerInputRef}
                  defaultDueDate={TASK_VIEWS.includes(activeView) && taskRange === 'day' ? selectedDay : null}
                  parsing={parsing}
                  parseError={parseError}
                  parsedDrafts={parsedDrafts}
                  onSmartParse={runSmartParse}
                  onUpdateDraft={handleUpdateDraft}
                  onCycleDraftCategory={handleCycleDraftCategory}
                  onRemoveDraft={handleRemoveDraft}
                  onDiscardAllDrafts={() => setParsedDrafts([])}
                  onClearParseError={() => setParseError(null)}
                  linkOptions={linkOptions}
                />

                {actionError && (
                  <div
                    role="alert"
                    className="px-4 py-3 text-[0.875rem] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 rounded-xl flex items-center justify-between gap-4"
                  >
                    <span>{actionError}</span>
                    <button
                      type="button"
                      onClick={clearActionError}
                      className="daab-focus-ring px-3 py-1.5 text-[0.75rem] font-medium underline shrink-0 min-h-[44px]"
                    >
                      {t.workspace.dismiss}
                    </button>
                  </div>
                )}

                {completingTask && completionPhase && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="daab-snackbar-in px-4 py-2.5 text-[0.875rem] text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-4"
                  >
                    <span className="truncate">
                      {t.taskRow.markCompletedAria(completingTask.title)}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleUndoComplete}
                        className="daab-focus-ring inline-flex items-center gap-1.5 px-3 py-1.5 text-[0.75rem] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)]/10 rounded-lg min-h-[44px] whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" />
                        <span>{t.workspace.undo}</span>
                      </button>
                    </div>
                  </div>
                )}

                {lastDeletedTask && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="daab-snackbar-in relative overflow-hidden px-4 py-2.5 text-[0.875rem] text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-4"
                  >
                    <span key={lastDeletedTask.id} aria-hidden="true" className="daab-undo-bar absolute inset-x-0 bottom-0 h-1 bg-brand" />
                    <span className="truncate">
                      {t.workspace.deletedPrefix}{' '}
                      <span className="font-medium">&ldquo;{lastDeletedTask.title}&rdquo;</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleUndoDelete}
                        disabled={restoring}
                        className="daab-focus-ring inline-flex items-center gap-1.5 px-3 py-1.5 text-[0.75rem] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)]/10 rounded-lg min-h-[44px] whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" />
                        <span>{restoring ? t.workspace.restoring : t.workspace.undo}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLastDeletedTask(null)}
                        aria-label={t.workspace.dismissUndoAria}
                        className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {hasActiveFilters && !TASK_VIEWS.includes(activeView) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[0.8125rem]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-[var(--text-muted)] text-[0.75rem] font-medium">
                        {t.sidebar.categoryHeading}:
                      </span>
                      {categoryFilter !== 'all' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] text-[var(--text-primary)] font-medium text-[0.75rem]">
                          <span
                            aria-hidden="true"
                            style={{ backgroundColor: `var(--category-${categoryFilter})` }}
                            className="w-2 h-2 rounded-full shrink-0"
                          />
                          <span>{t.categories[categoryFilter]}</span>
                          <button
                            type="button"
                            onClick={() => setCategoryFilter('all')}
                            aria-label={t.workspace.clearFilters}
                            className="daab-focus-ring -me-1 ms-1 p-0.5 hover:text-red-500 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                      {searchQuery.trim().length > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] text-[var(--text-primary)] font-medium text-[0.75rem]">
                          <span className="truncate max-w-[150px]">
                            &ldquo;{searchQuery.trim()}&rdquo;
                          </span>
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label={t.workspace.clearSearchAria}
                            className="daab-focus-ring -me-1 ms-1 p-0.5 hover:text-red-500 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="daab-focus-ring px-2.5 py-1 text-[0.75rem] font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
                    >
                      {t.workspace.clearFilters}
                    </button>
                  </div>
                )}

                {activeView === 'today' && !loading && hasAnyRecords && (
                  <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] px-1">
                    {t.home.todayTasksHeading}
                  </h2>
                )}

                {TASK_VIEWS.includes(activeView) && !loading ? (
                  <TaskGroupsCard
                    groups={
                      linkFocus
                        ? linkedPlan(filterTasks('all', 'all', 'all', searchQuery), linkFocus)
                        : groupTasks(applyLinkFilter(filterTasks('all', 'all', categoryFilter, searchQuery), linkFilter), taskRange, getTodayIsoDate(), selectedDay)
                    }
                    emptyAction={
                      <button type="button" onClick={handleOpenComposer} className="daab-focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-pill bg-brand px-[var(--space-5)] font-body text-[14px] font-medium text-on-brand">
                        <Plus className="size-4" aria-hidden="true" />
                        {t.tasks.newTask}
                      </button>
                    }
                    renderTask={(task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        rowRef={setItemRef(task.id)}
                        isNew={newlyAddedIds.has(task.id)}
                        completionPhase={task.id === completingTaskId ? completionPhase ?? undefined : undefined}
                        pending={Boolean(pendingIds[task.id])}
                        onToggle={handleToggleTask}
                        onUpdate={updateTask}
                        onDelete={handleDeleteWithUndo}
                        linkOptions={linkOptions}
                        onOpenLink={openTaskLink}
                      />
                    )}
                  />
                ) : activeView === 'contracts' ? (
                  <ContractsView
                    send={send.api}
                    attachFile={attachFile}
                    contracts={contracts}
                    invoices={invoices}
                    loading={businessLoading}
                    error={businessError}
                    initialSelectedId={focusedContractId}
                    onSaveContract={saveContract}
                    onDeleteContract={deleteContract}
                    createRequest={contractCreateRequest}
                    renewRequest={renewRequest}
                    onRenewRequestHandled={clearRenewRequest}
                    onCreateRequestHandled={clearContractCreateRequest}
                    ownerParty={ownerParty}
                    ownerKey={ownerKey}
                    onCreateTasks={handleAddTasksBatch}
                    draftRequest={contractDraftRequest}
                    onDraftRequestHandled={() => setContractDraftRequest(null)}
                    onOpenUploadModal={() => setDocumentUploadOpen(true)}
                    onOpenInvoice={(invoiceId) => {
                      setFocusedInvoiceId(invoiceId);
                      setActiveView('invoices');
                    }}
                    onAskDauob={askDauob}
                  />
                ) : activeView === 'invoices' ? (
                  <InvoicesView
                    send={send.api}
                    attachFile={attachFile}
                    invoices={invoices}
                    contracts={contracts}
                    loading={businessLoading}
                    error={businessError}
                    initialSelectedId={focusedInvoiceId}
                    onSaveInvoice={saveInvoice}
                    onDeleteInvoice={deleteInvoice}
                    createRequest={invoiceCreateRequest}
                    contractRequest={invoiceForContract}
                    onContractRequestHandled={clearInvoiceForContract}
                    mailRequest={invoiceFromMail}
                    onMailRequestHandled={clearInvoiceFromMail}
                    onCreateRequestHandled={clearInvoiceCreateRequest}
                    searchQuery={searchQuery}
                    ownerParty={ownerParty}
                    onOpenContract={(contractId) => {
                      setFocusedContractId(contractId);
                      setActiveView('contracts');
                    }}
                    ownerKey={ownerKey}
                    onSubpageChange={setInvoiceSubpage}
                  />
                ) : loading ? (
                  showSkeleton ? (
                    <div
                      className="space-y-2.5 daab-app-enter"
                      aria-busy="true"
                      aria-label={t.workspace.loadingTasksAria}
                    >
                      {[0, 1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="px-4 py-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center gap-3.5"
                        >
                          <div className="w-5 h-5 rounded-full bg-[var(--bg-surface-alt)] shrink-0" />
                          <div className="flex-1 h-4 bg-[var(--bg-surface-alt)] rounded w-2/3" />
                          <div className="w-16 h-5 bg-[var(--bg-surface-alt)] rounded" />
                        </div>
                      ))}
                    </div>
                  ) : null
                ) : (
                  <div
                    key={activeView}
                    className={
                      viewDirection === 'forward'
                        ? 'daab-view-enter-forward'
                        : 'daab-view-enter-back'
                    }
                  >
                    {activeView === 'today' && !hasAnyRecords ? null : visibleTasks.length === 0 &&
                      activeView === 'today' &&
                      !hasActiveFilters ? (
                      // Home already shows the big picture; keep today's empty state to one quiet row.
                      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <span className="inline-flex items-center gap-2.5 text-[0.875rem] text-[var(--text-muted)]">
                          <Inbox className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                          {t.home.todayEmpty}
                        </span>
                        <button
                          type="button"
                          onClick={handleOpenComposer}
                          className="daab-focus-ring inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg text-[0.8125rem] font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>{t.workspace.createTask}</span>
                        </button>
                      </div>
                    ) : visibleTasks.length === 0 ? (
                      <div className="px-4 py-5 min-[600px]:px-6 min-[600px]:py-14 text-center rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <div className="w-9 h-9 min-[600px]:w-11 min-[600px]:h-11 mx-auto rounded-xl bg-[var(--bg-surface-alt)] flex items-center justify-center text-[var(--accent-text)]">
                          <Inbox className="w-4 h-4 min-[600px]:w-5 min-[600px]:h-5" aria-hidden="true" />
                        </div>
                        <h2 className="mt-2.5 min-[600px]:mt-4 text-[1rem] font-semibold text-[var(--text-primary)]">
                          {hasActiveFilters ? t.workspace.noMatchingTitle : emptyState.title}
                        </h2>
                        <p className="mt-1 min-[600px]:mt-1.5 text-[0.875rem] text-[var(--text-muted)] max-w-md mx-auto">
                          {hasActiveFilters ? t.workspace.noMatchingBody : emptyState.body}
                        </p>
                        <div
                          className={
                            hasActiveFilters
                              ? 'mt-4 min-[600px]:mt-5 flex justify-center'
                              : 'hidden min-[600px]:flex mt-5 justify-center'
                          }
                        >
                          {hasActiveFilters ? (
                            <button
                              type="button"
                              onClick={resetFilters}
                              className="daab-focus-ring px-4 py-2 text-[0.875rem] font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] rounded-xl whitespace-nowrap min-h-[44px]"
                            >
                              {t.workspace.resetFilters}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleOpenComposer}
                              className="daab-focus-ring inline-flex items-center gap-2 px-4 py-2 text-[0.875rem] font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl whitespace-nowrap min-h-[44px] transition-colors motion-reduce:transition-none"
                            >
                              <Plus className="w-4 h-4" aria-hidden="true" />
                              <span>{t.workspace.createTask}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {highPriorityTasks.length > 0 && (
                          <section aria-label={t.workspace.highPrioritySection} className="space-y-2.5">
                            <h2 className="text-[0.75rem] font-semibold text-[var(--text-muted)] px-1">
                              {t.workspace.highPrioritySection}
                            </h2>
                            <ul className="space-y-2.5">
                              {highPriorityTasks.map((task) => (
                                <TaskRow
                                  key={task.id}
                                  task={task}
                                  rowRef={setItemRef(task.id)}
                                  isNew={newlyAddedIds.has(task.id)}
                                  completionPhase={
                                    task.id === completingTaskId
                                      ? completionPhase ?? undefined
                                      : undefined
                                  }
                                  pending={Boolean(pendingIds[task.id])}
                                  onToggle={handleToggleTask}
                                  onUpdate={updateTask}
                                  onDelete={handleDeleteWithUndo}
                                />
                              ))}
                            </ul>
                          </section>
                        )}

                        {secondaryTasks.length > 0 && (
                          <section
                            aria-label={
                              activeView === 'today'
                                ? t.workspace.laterTodaySection
                                : t.workspace.otherTasksSection
                            }
                            className="space-y-2.5"
                          >
                            {activeView !== 'completed' && (
                              <h2 className="text-[0.75rem] font-semibold text-[var(--text-muted)] px-1">
                                {activeView === 'today'
                                  ? t.workspace.laterTodaySection
                                  : t.workspace.otherTasksSection}
                              </h2>
                            )}
                            <ul className="space-y-2.5">
                              {secondaryTasks.map((task) => (
                                <TaskRow
                                  key={task.id}
                                  task={task}
                                  rowRef={setItemRef(task.id)}
                                  isNew={newlyAddedIds.has(task.id)}
                                  completionPhase={
                                    task.id === completingTaskId
                                      ? completionPhase ?? undefined
                                      : undefined
                                  }
                                  pending={Boolean(pendingIds[task.id])}
                                  onToggle={handleToggleTask}
                                  onUpdate={updateTask}
                                  onDelete={handleDeleteWithUndo}
                                />
                              ))}
                            </ul>
                          </section>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activeView === 'contracts' || activeView === 'invoices' ? null : TASK_VIEWS.includes(activeView) ? (
                <div className="xl:col-span-4">
                  <TasksSidePanel
                    tasks={tasks}
                    todayIso={getTodayIsoDate()}
                    selectedDay={selectedDay}
                    range={taskRange}
                    onSelectDay={(day) => {
                      setTaskRange('day');
                      setSelectedDay(day);
                    }}
                    onShowOverdue={() => {
                      setLinkFocus(null);
                      setTaskRange('day');
                      setSelectedDay(getTodayIsoDate());
                    }}
                    onShowLinked={(link) => {
                      setLinkFilter('all');
                      setCategoryFilter('all');
                      setLinkFocus(link);
                    }}
                  />
                </div>
              ) : (
                <aside className="xl:col-span-4 space-y-4">
                {hasAnyTasks && (
                  <>
                    <CompletionAnalyticsCard tasks={tasks} animatedPercent={animatedPercent} />

                    {allTodayDone && (
                      <div className="relative flex items-center gap-3 p-3.5 rounded-2xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 daab-task-enter">
                        <div className="relative flex items-center justify-center shrink-0">
                          {celebrationActive && (
                            <span
                              aria-hidden="true"
                              className="daab-celebration-ring absolute inset-0 rounded-full bg-[var(--accent)]/40 pointer-events-none"
                            />
                          )}
                          <span className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-bold text-sm shrink-0">
                            ✓
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[0.875rem] font-semibold text-[var(--text-primary)]">
                            {lang === 'ar' ? 'أنجزت جميع مهام اليوم' : 'All done for today'}
                          </p>
                          <p className="text-[0.75rem] text-[var(--text-muted)]">
                            {lang === 'ar' ? 'عمل رائع! استمتع ببقية يومك.' : 'Great job! Enjoy the rest of your day.'}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-2">
                      <h2 className="text-[0.75rem] font-medium text-[var(--text-muted)]">
                        {t.workspace.nextTaskHeading}
                      </h2>
                      {summaryStats.nextTask ? (
                        <>
                          <p
                            dir="auto"
                            className="text-[1.125rem] font-bold text-[var(--text-primary)] leading-snug break-words"
                          >
                            {summaryStats.nextTask.title}
                          </p>
                          {nextTaskMeta && (
                            <p className="text-[0.75rem] font-mono tabular-nums text-[var(--text-muted)]">
                              {nextTaskMeta}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-[0.875rem] font-medium text-[var(--text-muted)]">
                          {t.workspace.noNextTask}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {guestActive ? (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 min-[600px]:p-5 space-y-2.5 min-[600px]:space-y-3">
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="w-7 h-7 rounded-lg bg-[var(--bg-surface-alt)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                      >
                        <Info className="w-4 h-4" />
                      </span>
                      <p className="text-[0.875rem] font-medium text-[var(--text-secondary)] leading-relaxed">
                        {t.workspace.guestNotice}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={exitGuestMode}
                      className="daab-focus-ring w-full px-3.5 py-2 rounded-xl bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[0.8125rem] font-semibold text-[var(--accent-text)] transition-colors motion-reduce:transition-none min-h-[44px]"
                    >
                      {t.workspace.signInToSync}
                    </button>
                  </div>
                ) : (
                  <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-lg bg-[var(--bg-surface-alt)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                    >
                      <Cloud className="w-4 h-4" />
                    </span>
                    <span className="text-[0.875rem] font-medium text-[var(--text-secondary)]">
                      {t.workspace.syncedDevices}
                    </span>
                  </div>
                )}
                </aside>
              )}
            </div>
          </div>
        </main>
      </div>

      {!composerOpen && !fullScreenOnPhone && (
        <PhoneTabBar active={activeSection} hiddenSections={isDauobEnabled ? [] : ['dauob']} onNavigate={navigateSection} />
      )}

      {saveFailure && (
        <div role="alert" className="fixed inset-x-[var(--space-4)] top-[var(--space-4)] z-[100] mx-auto flex max-w-[560px] items-center justify-between gap-[var(--space-3)] rounded-field border border-danger bg-danger-bg px-[var(--space-4)] py-[var(--space-2)] font-body text-[14px] leading-[1.7] text-danger">
          <span>{saveFailureText(t.business.importer, saveFailure)}</span>
          <button type="button" onClick={() => setSaveFailure(null)} aria-label={t.workspace.dismiss} className="daab-focus-ring flex size-[44px] shrink-0 items-center justify-center rounded-field">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <UploadStatusBar status={saveFailure ? null : uploadStatus} />

      <DocumentUploadModal
        open={documentUploadOpen}
        onClose={() => setDocumentUploadOpen(false)}
        onArchiveDocuments={archiveDocuments}
        onConfirmContract={(cnt) => {
          const saved = saveContract(cnt);
          setFocusedContractId(saved.id);
          setActiveView('contracts');
        }}
        onConfirmInvoice={(inv) => {
          const saved = saveInvoice(inv);
          setFocusedInvoiceId(saved.id);
          setActiveView('invoices');
        }}
        onAskDauob={askDauob}
        onManualEntry={handleQuickAdd}
      />

      <AiConsentModal
        open={aiConsentOpen}
        onAllow={handleAllowAiConsent}
        onDecline={handleDeclineAiConsent}
      />

    </div>
  );
}
