// Dauob screen (Figma «06 — دؤوب», phone «M11 — دؤوب»): a conversation with the agent beside its limits
// and activity log. Typed questions go to the read-only Gemini agent (services/dauobChat) once allowed,
// and to the rules in dauobModel.ts otherwise; a question the agent fails to answer shows an error
// with a retry, never a rule's guess. Nothing is sent to anyone without approval: an approved reminder opens in the user's own email app and adds a follow-up task.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { cleanBusiness } from '../../services/dauobPolicy';
import { useLanguage } from '../../context/LanguageContext';
import { removeDauobActivity, useDauobActivity, type DauobActivity } from '../../hooks/useDauobActivity';
import type { OutboundSend } from '../../hooks/useOutboundSend';
import type { AppLanguage, Translations } from '../../i18n/translations';
import { useContractLibrary } from '../../hooks/useContractLibrary';
import { useDauobDraft } from '../../hooks/useDauobDraft';
import { useGoogleLink } from '../settings/useGoogleLink';
import { thresholdsOf, useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import { planDay, type PlanStep } from '../home/dayPlan';
import { askDauob, chatHistory, suggestReplies } from '../../services/dauobChat';
import { clientFacingName } from '../settings/settingsModel';
import { usePreferences } from '../../context/PreferencesContext';
import { useTheme } from '../../context/ThemeContext';
import { editContractWithDauob, type DauobContractDraftResult } from '../../services/dauob';
import { draftSummary, withMailTerms, withSenderParty, type DraftChange, type DraftRole } from '../../services/dauobDraftShape';
import type { ShownMail } from '../../services/googleToolsProtocol';
import { mailFacts, mailTerms } from '../../services/mailFacts';
import type { MailInvoicePrefill } from '../invoices/invoiceFormModel';
import { MailCard, MailDialog, useMails, type MailCreate } from './MailView';
import { MeetingCard } from './MeetingCard';
import { meetingDraft, type MeetingDraft } from '../../services/meetingModel';
import { DigestCard } from './DigestCard';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import { FollowUpDraftCard, FollowUpList, FollowUpStatus, personTask, useFollowUps, type FollowUpDraft } from './FollowUpCard';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import { BandsLoader, Button, Chip, IconBack, IconDauob, IconSend } from '../../ui';
import { CircleAlert, List, Plus, RotateCcw } from 'lucide-react';
import { LimitsCard } from './LimitsCard';
import { ResponsiveModal } from '../../components/ResponsiveModal';
import { activeSession, keepRunning, openNewSession, readStore, removeSession, updateEntries, writeStore, type ChatSession } from './chatStore';
import { mergeCloud, type CloudChat } from './chatSync';
import { CHAT_CLOUD_EVENT } from '../../hooks/useChatSync';
import { Conversations } from './Conversations';
import { ActionCard, type ActionStatus } from './ActionCard';
import { PrintCard } from './PrintCard';
import type { DauobAction } from '../../services/dauobActions';
import type { Channel } from '../../services/dauobExternal';
import { contractTypeLabel } from '../../utils/businessLabels';
import { formatDayMonth, formatMoney, formatMonth, formatTime, moneyDir } from '../../utils/format';
import { isoDay, periodOfDay } from '../home/homeModel';
import { addDays, answer, buildGreeting,
  dailySummary,
  type ClientNews, followUpTask, isDigestAsk, isPlainReminder, mailtoHref, type DauobReply, type ReminderDraft } from './dauobModel';

/** `dauobCardId` ties the draft to its chat card, so saving it locks that card. */
export type ContractDraft = DauobContractDraftResult['draft'] & { dauobCardId?: string };

type CardStatus = 'pending' | 'editing' | 'approved' | 'dismissed';

interface ReminderCardState {
  status: CardStatus;
  deadline: string;
  /** Set once the user edits the message; otherwise the text follows the deadline. */
  body?: string;
  approvedAt?: string;
}

/** The agent did not answer `question` (the owner's entry `userId`); `reason` when the server said why. */
type NoReplyEntry = { id: string; role: 'dauob'; event: 'noReply'; question: string; userId: string; reason?: 'signIn' | 'limit' };

type ChatEntry =
  | { id: string; role: 'user'; text: string }
  | NoReplyEntry
  | { id: string; role: 'dauob'; reply: DauobReply; card?: ReminderCardState; offline?: boolean }
  /** `offline`: a rule's reply shown for an unanswered question, only in conversations saved earlier. */
  /** The agent's own words; `question` is kept so the next one has context. */
  /** `hidden` when a draft card speaks for itself: the words are kept for context only. */
  | { id: string; role: 'dauob'; ai: string; question: string; hidden?: boolean; suggestions?: string[] }
  | { id: string; role: 'dauob'; event: 'thinking' }
  /** A mail Dauob read: only its id is kept, the text is fetched when shown. */
  | { id: string; role: 'dauob'; event: 'mail'; mailId: string }
  | { id: string; role: 'dauob'; event: 'reminderApproved'; deadline: string; followUp: string; at: string }
  | { id: string; role: 'dauob'; event: 'reminderDismissed' }
  | { id: string; role: 'dauob'; event: 'drafting' }
  | { id: string; role: 'dauob'; event: 'draftReady'; draft: ContractDraft; notice?: string; changed?: DraftChange[]; saved?: boolean }
  | { id: string; role: 'dauob'; event: 'editFailed' }
  | { id: string; role: 'dauob'; event: 'action'; action: DauobAction; status: ActionStatus }
  /** An invoice proposed from a mail: only the mail's id is kept, the form is filled when opened. */
  | { id: string; role: 'dauob'; event: 'invoiceReady'; mailId: string; saved?: boolean; failed?: boolean }
  | ({ id: string; role: 'dauob'; event: 'followUp' } & FollowUpDraft)
  | { id: string; role: 'dauob'; event: 'meeting'; meeting: MeetingDraft }
  | { id: string; role: 'dauob'; event: 'draftFailed' }
  /** «وش عندي؟»: only when it was asked is kept; the card reads the mail lists live. */
  | { id: string; role: 'dauob'; event: 'digest'; at: string };

export interface DauobScreenProps {
  /** False while another page is shown: the conversation stays mounted so a reply in progress still arrives. */
  visible?: boolean;
  /** Client conversations: which channels are connected and the brief. */
  external?: { channels: Channel[]; events: ClientNews[]; optedOut: string[] };
  /** Dauob's own mail replies, for the «وش عندي؟» card. */
  mailAuto?: MailAutoHook;
  /** A card raised outside the chat (a client's payment claim), waiting for approval here. */
  proposal?: { action: DauobAction; key: number } | null;
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
  firstName?: string;
  /** The whole account name, which is what Dauob is told; a greeting uses only the first. */
  fullName?: string;
  /** 'guest' or the Firebase uid; keys the limits, activity log and this session's conversation. */
  ownerKey: string | null;
  /** A question asked from elsewhere (Home, Contracts…); each new `key` sends it once. */
  initialPrompt?: { text: string; key: number } | null;
  onBack: () => void;
  onCreateTasks: (tasks: TaskInput[]) => unknown;
  outbound: OutboundSend;
  onOpenContractDraft: (draft: ContractDraft) => void;
  /** Opens a new invoice filled from a mail; `cardId` locks its card once saved. */
  onOpenInvoiceDraft: (prefill: MailInvoicePrefill & { cardId: string }) => void;
  onOpenInvoice: (id: string) => void;
  /** Carries out an approved action; returns how to undo it, or null when it could not be done. */
  /** `saved` settles false when a change that goes to the server did not get there. */
  onAct: (action: DauobAction, draft?: ContractDraft) => { undo?: () => void; saved?: Promise<boolean> } | null;
}

const newId = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const CHAT_CHANGED_EVENT = 'daab-dauob-chat-changed';

/** Edits stored messages wherever they are: a save or an undo may happen away from this screen. */
function editStored(owner: string | null, edit: (entries: ChatEntry[]) => ChatEntry[]) {
  if (!owner) return;
  const store = readStore<ChatEntry>(owner);
  writeStore(owner, store.sessions.reduce((next, s) => updateEntries(next, s.id, edit), store));
  window.dispatchEvent(new Event(CHAT_CHANGED_EVENT));
}

/** Once a draft is saved as a contract or an invoice, its card can no longer be changed from the chat. */
export function lockDraftCard(owner: string | null, cardId: string) {
  editStored(owner, (entries) => entries.map((e) => (e.id === cardId && 'event' in e && (e.event === 'draftReady' || e.event === 'invoiceReady') ? { ...e, saved: true } : e)));
}

/** Puts a sent reminder back to waiting. */
function revertReminder(owner: string | null, entryId: string, eventId: string) {
  editStored(owner, (entries) =>
    entries
      .filter((e) => e.id !== eventId)
      .map((e) => (e.id === entryId && 'card' in e && e.card ? { ...e, card: { ...e.card, status: 'pending' as const, approvedAt: undefined } } : e)),
  );
}

const waitingIn = (session: ChatSession<ChatEntry>) =>
  session.entries.some(
    (e) =>
      ('card' in e && e.card && (e.card.status === 'pending' || e.card.status === 'editing')) ||
      ('event' in e && (e.event === 'draftReady' || e.event === 'invoiceReady') && !e.saved) ||
      ('event' in e && e.event === 'action' && e.status === 'pending' && e.action.type !== 'open' && e.action.type !== 'print'),
  );

export function DauobScreen({
  visible = true,
  tasks,
  contracts,
  invoices,
  firstName,
  fullName,
  ownerKey,
  initialPrompt,
  proposal,
  external,
  mailAuto,
  onBack,
  onCreateTasks,
  onOpenContractDraft,
  onOpenInvoiceDraft,
  onOpenInvoice,
  onAct,
  outbound,
}: DauobScreenProps) {
  const { lang, setLang, t } = useLanguage();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const D = t.dauob;
  const money = useCallback((n: number, currency: string) => formatMoney(n, currency, lang, t.dashboard.currency), [lang, t.dashboard.currency]);

  const [store, setStore] = useState(() => readStore<ChatEntry>(ownerKey));
  const session = activeSession(store);
  const entries = session.entries;
  const storeRef = useRef(store);
  storeRef.current = store;
  const setEntriesFor = useCallback(
    (id: string, change: (prev: ChatEntry[]) => ChatEntry[]) => setStore((prev) => updateEntries(prev, id, change)),
    [],
  );
  const setEntries = (change: (prev: ChatEntry[]) => ChatEntry[]) => setEntriesFor(store.activeId, change);
  const [panel, setPanel] = useState<'chats' | 'limits' | 'activity' | 'followUps' | null>(null);
  const [draft, setDraft] = useState('');
  const { entries: activity, log } = useDauobActivity(ownerKey);
  const { draftContract, ensureConsent, consentModal } = useDauobDraft(ownerKey);
  const { profile } = useOnboardingProfile(ownerKey);
  const google = useGoogleLink(ownerKey && ownerKey !== 'guest' ? ownerKey : null).status;
  const gmailConnected = typeof google === 'object' && google.gmail.connected;
  const calendarConnected = typeof google === 'object' && google.calendar.connected;
  const { library } = useContractLibrary(ownerKey);
  const mails = useMails(ownerKey, profile.excluded);
  const [openMailId, setOpenMailId] = useState<string | null>(null);
  const signedIn = Boolean(ownerKey) && ownerKey !== 'guest';
  const follows = useFollowUps(ownerKey, profile.excluded, (found) => {
    // A client asked for a person and was promised a day: it goes on the owner's list.
    const task = personTask(ownerKey, found, D.followUp.task(found.clientName));
    if (task) onCreateTasks([task]);
  });
  const ownerName = clientFacingName(profile.introName, profile.businessName, fullName).slice(0, 80);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const shownRef = useRef('');
  const handledPromptRef = useRef<number | null>(null);
  const wide = useMinWidth(600);

  const now = new Date();
  const { endingDays } = thresholdsOf(profile);
  const data = useMemo(() => ({ tasks, contracts, invoices, activity, clientMessages: external?.events, clientChannels: external?.channels, library, endingDays, reach: { channel: profile.contactChannel, optedOut: external?.optedOut }, names: { account: fullName ?? '', intro: profile.introName, business: profile.businessName, guest: ownerKey === 'guest' } }), [fullName, profile.introName, profile.businessName, ownerKey, profile.contactChannel, external?.optedOut, tasks, contracts, invoices, activity, external?.events, external?.channels, library, endingDays]);
  const greeting = useMemo(() => buildGreeting(data, new Date()), [data]);
  // Worked out on every opening and never saved with the chat, so it cannot go stale.
  const summary = useMemo(() => dailySummary(data, new Date()), [data, visible]);
  const plan = useMemo(() => planDay(data, new Date(), endingDays).slice(0, 3), [data, endingDays]);
  const planLine = (s: PlanStep) => (s.kind === 'task' ? s.title : s.kind === 'invoice' ? D.summary.invoiceStep(s.client, s.invoiceNumber) : D.summary.contractStep(s.title));
  const pendingCount = entries.filter((e) => 'card' in e && e.card && (e.card.status === 'pending' || e.card.status === 'editing')).length;

  // Saved on this device per owner; hooks/useChatSync carries a signed-in owner's to the others.
  useEffect(() => writeStore(ownerKey, store), [store, ownerKey]);

  useEffect(() => {
    const arrived = (event: Event) => setStore((prev) => keepRunning(mergeCloud(prev, (event as CustomEvent<CloudChat[]>).detail), prev));
    window.addEventListener(CHAT_CLOUD_EVENT, arrived);
    return () => window.removeEventListener(CHAT_CLOUD_EVENT, arrived);
  }, [ownerKey]);

  useEffect(() => {
    const reload = () => setStore((prev) => keepRunning(readStore<ChatEntry>(ownerKey), prev));
    window.addEventListener(CHAT_CHANGED_EVENT, reload);
    return () => window.removeEventListener(CHAT_CHANGED_EVENT, reload);
  }, [ownerKey]);

  // The wait turning into an answer or an error grows the last bubble without adding one.
  const tail = entries[entries.length - 1];
  const tailKind = tail && 'event' in tail ? tail.event : '';
  // Keep the newest message in view; opening a conversation jumps there at once.
  useEffect(() => {
    const el = scrollRef.current;
    if (!visible) {
      shownRef.current = '';
      setPanel(null);
      return;
    }
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const same = shownRef.current === store.activeId;
    shownRef.current = store.activeId;
    // An empty chat opens on its greeting: the summary may be taller than a short screen.
    el.scrollTo({ top: entries.length ? el.scrollHeight : 0, behavior: same && !reduce ? 'smooth' : 'auto' });
  }, [entries.length, tailKind, store.activeId, visible]);

  const updateEntry = (id: string, patch: (entry: ChatEntry) => ChatEntry) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? patch(e) : e)));

  /**
   * Replaces the `pendingId` entry with the finished draft card. `senderOf` is the mail the other party
   * comes from (null: he meant a sender and no mail is shown to take it from); `fromWindow` when the
   * mail's own button asked, so only the mail's figures and end date are kept.
   */
  const runDraft = useCallback(
    async (sid: string, request: string, pendingId: string, role?: DraftRole, senderOf?: string | null, fromWindow?: boolean) => {
      const put = (entry: ChatEntry) => setEntriesFor(sid, (prev) => prev.map((e) => (e.id === pendingId ? entry : e)));
      try {
        const result = await draftContract(request, lang, role);
        let { draft: made, notice } = result;
        // The sender's address and phone go from the mail into the draft here, without passing the model.
        if (senderOf !== undefined) {
          const opened = senderOf ? await mails.load(senderOf) : undefined;
          if (opened && 'mail' in opened) {
            const facts = mailFacts(opened.mail);
            if (fromWindow) made = withMailTerms(made, mailTerms(opened.mail, facts, D.mail.untitled), result.isMock);
            made = withSenderParty(made, { ...opened.mail.from, phone: facts.phone });
            if (fromWindow && facts.amount !== undefined) notice = [notice, D.mail.amountNotice].filter(Boolean).join(' ');
          } else if (fromWindow) throw new Error('The mail could not be read again.');
          else notice = [notice, D.mail.partyFailed].filter(Boolean).join(' ');
        }
        put({ id: pendingId, role: 'dauob', event: 'draftReady', draft: made, notice });
        log('contractDrafted', made.title);
      } catch {
        put({ id: pendingId, role: 'dauob', event: 'draftFailed' });
      }
    },
    [draftContract, lang, mails.load, log, setEntriesFor, D],
  );

  /** The mail window's buttons: each adds a draft to this conversation, for him to review and save. */
  const createFromMail = (what: MailCreate, mailId: string, mail: ShownMail) => {
    setOpenMailId(null);
    const sid = storeRef.current.activeId;
    const contractId = what === 'invoice' ? null : newId();
    const added: ChatEntry[] = [];
    if (contractId) added.push({ id: contractId, role: 'dauob', event: 'drafting' });
    if (what !== 'contract') added.push({ id: newId(), role: 'dauob', event: 'invoiceReady', mailId });
    setEntriesFor(sid, (prev) => [...prev, ...added]);
    if (contractId) void runDraft(sid, D.mail.contractRequest(mailTerms(mail, mailFacts(mail), D.mail.untitled)), contractId, 'provider', mailId, true);
  };

  /** An appointment card, filled from a mail as written and from what the owner said. Nothing happens until he approves it. */
  const meetingEntry = (mailId: string | undefined, mail: ShownMail | undefined, owner?: { title?: string; date?: string; time?: string; minutes?: number }, previous?: MeetingDraft['previous'], title?: string): ChatEntry => ({
    id: newId(),
    role: 'dauob',
    event: 'meeting',
    meeting: meetingDraft({ mailId, mail, owner, previous, title: title || owner?.title || D.meeting.defaultTitle(mail?.from.name ?? '') }),
  });

  const scheduleMail = (mailId: string, mail: ShownMail) => {
    setOpenMailId(null);
    const card = meetingEntry(mailId, mail);
    setEntries((prev) => [...prev, card]);
  };

  /** The client answered a reply: the answer is shown as written, with a card for what he decides. */
  const meetingAnswered = async (entryId: string, asked: MeetingDraft, mailId: string) => {
    const sid = storeRef.current.activeId;
    const opened = await mails.load(mailId);
    if (!('mail' in opened) || !asked.eventId) return;
    const card = meetingEntry(mailId, opened.mail, undefined, { date: asked.date, time: asked.time, minutes: asked.minutes, eventId: asked.eventId }, asked.title);
    setEntriesFor(sid, (prev) => {
      if (prev.some((e) => e.id === entryId && 'event' in e && e.event === 'meeting' && e.meeting.answered)) return prev;
      return [
        ...prev.map((e) => (e.id === entryId && 'event' in e && e.event === 'meeting' ? { ...e, meeting: { ...e.meeting, answered: true } } : e)),
        { id: newId(), role: 'dauob', event: 'mail', mailId },
        card,
      ];
    });
  };

  /** «Reply and follow up» from the mail window: a card in this conversation, sent only on approval. */
  const followUpMail = (mailId: string, mail: ShownMail) => {
    setOpenMailId(null);
    const card: ChatEntry = { id: newId(), role: 'dauob', event: 'followUp', mailId, to: mail.from.email, clientName: (mail.from.name || mail.from.email).slice(0, 80), subject: (mail.subject || D.mail.noSubject).slice(0, 200), body: '', chases: [...D.followUp.chaseDefaults], status: 'pending' };
    setEntries((prev) => [...prev, card]);
  };

  const openMailInvoice = async (cardId: string, mailId: string) => {
    const sid = storeRef.current.activeId;
    const mark = (failed: boolean) => setEntriesFor(sid, (prev) => prev.map((e) => (e.id === cardId && 'event' in e && e.event === 'invoiceReady' ? { ...e, failed } : e)));
    const opened = await mails.load(mailId);
    if (!('mail' in opened)) return mark(true);
    mark(false);
    const facts = mailFacts(opened.mail);
    const terms = mailTerms(opened.mail, facts, D.mail.untitled);
    onOpenInvoiceDraft({ cardId, client: { name: terms.name, email: opened.mail.from.email, phone: facts.phone }, description: terms.request, amount: facts.amount });
  };

  const send = useCallback(
    async (text: string, retry?: NoReplyEntry) => {
      const clean = text.trim();
      if (!clean) return;
      // A retry leaves whatever is being typed alone.
      if (!retry) setDraft('');
      // A reply belongs to the conversation it was asked in, even if another one is opened meanwhile.
      const sid = storeRef.current.activeId;
      const setEntries = (change: (prev: ChatEntry[]) => ChatEntry[]) => setEntriesFor(sid, change);
      const current = () => storeRef.current.sessions.find((s) => s.id === sid)?.entries ?? [];
      const reply = answer(clean, data, new Date());
      const userEntry: ChatEntry = { id: retry?.userId ?? newId(), role: 'user', text: clean };

      const entryFor = (r: DauobReply): ChatEntry =>
        r.kind === 'reminder'
          ? { id: newId(), role: 'dauob', reply: r, card: { status: 'pending', deadline: r.reminder.deadline } }
          : { id: newId(), role: 'dauob', reply: r };
      const logSummary = () => {
        if (reply.kind === 'monthReport') log('reportPrepared', reply.month);
        if (reply.kind === 'monthContracts') log('contractsSummarized', reply.month);
      };
      const answerLocally = (added: ChatEntry[], replacing?: string) => {
        // Without the agent a contract request goes straight to drafting.
        if (reply.kind === 'draftContract') {
          const draftId = newId();
          setEntries((prev) => [...prev.filter((e) => e.id !== replacing), ...added, { id: draftId, role: 'dauob', event: 'drafting' }]);
          void runDraft(sid, clean, draftId);
          return;
        }
        setEntries((prev) => [...prev.filter((e) => e.id !== replacing), ...added, entryFor(reply)]);
        logSummary();
      };

      // «وش عندي؟» is answered by the app's own card, read live: no AI, nothing of the mail sent anywhere.
      if (!retry && reply.kind !== 'safety' && isDigestAsk(clean, data.invoices)) {
        setEntries((prev) => [...prev, userEntry, { id: newId(), role: 'dauob', event: 'digest', at: new Date().toISOString() }]);
        mailAuto?.reload();
        follows.refresh();
        return;
      }

      // Self-harm words are answered here and never sent; a plain «remind them» keeps its exact local card.
      // A bare «إيه» after the agent's own question answers that question, not a reminder.
      const last = current().filter((e) => !('event' in e && e.event === 'mail')).at(-1);
      const answeringAgent = last !== undefined && 'ai' in last && clean.split(/\s+/).length <= 2;
      if (!retry && (reply.kind === 'safety' || (!answeringAgent && isPlainReminder(clean, data.invoices)))) {
        answerLocally([userEntry]);
        return;
      }

      const pendingId = newId();
      const thinking: ChatEntry = { id: pendingId, role: 'dauob', event: 'thinking' };
      // A retry puts the wait where the error was: the question is already in the chat.
      setEntries((prev) => (retry ? prev.map((e) => (e.id === retry.id ? thinking : e)) : [...prev, userEntry, thinking]));
      if (!(await ensureConsent())) {
        answerLocally([], pendingId);
        return;
      }
      const drafts = current().flatMap((e) => ('event' in e && e.event === 'draftReady' ? [e] : []));
      const lastDraft = drafts[drafts.length - 1];
      const open = lastDraft && !lastDraft.saved ? lastDraft : undefined;
      const history = chatHistory(current().filter((e) => e.id !== retry?.id), userEntry.id);
      let reason: NoReplyEntry['reason'];
      const result = await askDauob(clean, history, data, {
        lang,
        rules: {
          remindInvoices: profile.rules.remindInvoices,
          name: fullName,
          clientName: clientFacingName(profile.introName, profile.businessName, fullName),
          business: cleanBusiness({ name: profile.businessName, type: profile.businessType, teamSize: profile.teamSize }),
          autoReply: profile.autoReply,
          contact: profile.contactChannel,
          account: ownerKey === 'guest' ? 'guest' : ownerKey ? 'signed_in' : undefined,
          channels: external?.channels ?? [],
          google: { gmail: gmailConnected, calendar: calendarConnected },
        },
        openDraft: open && draftSummary(open.draft),
        openParty: open?.draft.secondParty.name,
        draftSaved: lastDraft?.saved,
        display: { theme, resolvedTheme, language: lang },
        excluded: profile.excluded,
        onRefused: (status) => { reason = status === 401 ? 'signIn' : status === 429 ? 'limit' : undefined; },
      });
      if (!result) {
        const failed: NoReplyEntry = { id: pendingId, role: 'dauob', event: 'noReply', question: clean, userId: userEntry.id, reason };
        setEntries((prev) => prev.map((e) => (e.id === pendingId ? failed : e)));
        return;
      }
      const editing = result.draftEdit && open ? open : undefined;
      const added: ChatEntry[] = [
        { id: pendingId, role: 'dauob', ai: result.reply, question: clean, hidden: Boolean(result.draftRequest || editing || result.actions?.length || result.meeting), suggestions: result.suggestions },
      ];
      if (result.reminder) {
        added.push({ id: newId(), role: 'dauob', reply: { kind: 'reminder', reminder: result.reminder }, card: { status: 'pending', deadline: result.reminder.deadline } });
      }
      for (const action of result.actions ?? []) {
        // A display preference changes nothing in the records, so it is applied without a card to approve.
        if (action.type === 'appearance') {
          if (action.theme) setTheme(action.theme);
          if (action.language) setLang(action.language);
        }
        added.push({ id: newId(), role: 'dauob', event: 'action', action, status: action.type === 'appearance' ? 'done' : 'pending' });
      }
      for (const mailId of result.mails ?? []) added.push({ id: newId(), role: 'dauob', event: 'mail', mailId });
      // Whose mail the contract or appointment is with: the last one shown.
      const lastShown = current().flatMap((e) => ('event' in e && e.event === 'mail' ? [e.mailId] : [])).at(-1);
      if (result.meeting) {
        const from = result.meeting.fromMail ? lastShown : undefined;
        const opened = from ? await mails.load(from) : undefined;
        const mail = opened && 'mail' in opened ? opened.mail : undefined;
        added.push(meetingEntry(mail ? from : undefined, mail, result.meeting));
      }
      const senderOf = result.draftRequest && result.draftFromMail ? (lastShown ?? null) : undefined;
      const draftId = result.draftRequest ? newId() : null;
      if (draftId) added.push({ id: draftId, role: 'dauob', event: 'drafting' });
      setEntries((prev) => prev.flatMap((e) => (e.id === pendingId ? added : [e])));
      logSummary();
      // The newest mail opens by itself, unless he has moved to another conversation.
      for (const mailId of result.mails ?? []) void mails.load(mailId);
      if (result.mails?.length && storeRef.current.activeId === sid) setOpenMailId(result.mails[0]);
      if (draftId) await runDraft(sid, result.draftRequest!, draftId, result.draftRole, senderOf);
      else if (editing) {
        // The same card is changed and moved to the end of the chat.
        const waiting = newId();
        setEntries((prev) => [...prev, { id: waiting, role: 'dauob', event: 'drafting' }]);
        try {
          const { draft: next, changed } = await editContractWithDauob(editing.draft, result.draftEdit!);
          setEntries((prev) => [
            ...prev.filter((e) => e.id !== waiting && e.id !== editing.id),
            { ...editing, draft: next, changed },
          ]);
        } catch {
          setEntries((prev) => prev.map((e) => (e.id === waiting ? { id: waiting, role: 'dauob', event: 'editFailed' } : e)));
        }
      }
    },
    [data, lang, theme, resolvedTheme, log, runDraft, ensureConsent, setEntriesFor, profile.rules.remindInvoices, profile.autoReply, profile.businessName, profile.businessType, profile.teamSize, profile.contactChannel, profile.excluded, external?.channels, gmailConnected, calendarConnected, ownerKey, fullName, mails.load, D, mailAuto, follows.refresh],
  );

  // A question handed over from another screen is sent once per key.
  useEffect(() => {
    if (!initialPrompt || handledPromptRef.current === initialPrompt.key) return;
    handledPromptRef.current = initialPrompt.key;
    void send(initialPrompt.text);
  }, [initialPrompt, send]);

  const handledProposalRef = useRef(0);
  useEffect(() => {
    if (!proposal || handledProposalRef.current === proposal.key) return;
    handledProposalRef.current = proposal.key;
    setEntries((prev) => [...prev, { id: newId(), role: 'dauob', event: 'action', action: proposal.action, status: 'pending' }]);
  }, [proposal]);

  // The agent sends its quick replies with each answer. Only an empty conversation asks for them on their
  // own, once per list of records; otherwise the three starters stand in.
  const { aiConsent } = usePreferences();
  const busy = entries.some((e) => 'event' in e && (e.event === 'drafting' || e.event === 'thinking'));
  const empty = entries.length === 0;
  const [opening, setOpening] = useState<{ key: string; list: string[] | null } | null>(null);
  const openingKey = `${lang}:${isoDay(now)}:${invoices.length}:${tasks.length}:${contracts.length}`;
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    if (!visible || aiConsent !== 'granted' || !empty || opening?.key === openingKey) return;
    const stop = new AbortController();
    void suggestReplies([], dataRef.current, { lang, signal: stop.signal }).then((list) => {
      if (!stop.signal.aborted) setOpening({ key: openingKey, list });
    });
    return () => stop.abort();
  }, [visible, aiConsent, empty, openingKey, opening?.key, lang]);

  const reminderBody = (r: ReminderDraft, card: ReminderCardState) =>
    card.body ?? D.card.body(r.invoiceNumber, money(r.amount, r.currency), formatDayMonth(r.dueDate, lang), formatDayMonth(card.deadline, lang));

  const approveReminder = (entryId: string, r: ReminderDraft, card: ReminderCardState) => {
    const body = reminderBody(r, card);
    const followUp = addDays(card.deadline, 1);
    const created = onCreateTasks([followUpTask({ ...r, deadline: card.deadline }, D.card.followUpTask(r.invoiceNumber, r.client))]);
    const at = new Date().toISOString();
    const eventId = newId();
    updateEntry(entryId, (e) => ('card' in e && e.card ? { ...e, card: { ...e.card, status: 'approved', approvedAt: at } } : e));
    setEntries((prev) => [...prev, { id: eventId, role: 'dauob', event: 'reminderApproved', deadline: card.deadline, followUp, at }]);
    const activityId = log('reminderApproved', r.client);
    // Daab has no mailbox connection: the approved email opens in the user's own mail app.
    outbound.openMail({ to: r.clientEmail, subject: D.card.subject(r.invoiceNumber), body });
    outbound.offerUndo(t.workspace.reminderOpened, () => {
      outbound.removeTasks(created);
      removeDauobActivity(ownerKey, activityId);
      revertReminder(ownerKey, entryId, eventId);
    });
  };

  const setActionStatus = (id: string, status: ActionStatus) =>
    updateEntry(id, (e) => ('event' in e && e.event === 'action' ? { ...e, status } : e));

  const approveAction = (entryId: string, action: DauobAction) => {
    if (action.type === 'open') {
      onAct(action);
      return;
    }
    if (action.type === 'print') return;
    const drafts = entries.flatMap((e) => ('event' in e && e.event === 'draftReady' && !e.saved ? [e] : []));
    const open = action.type === 'saveDraft' ? drafts[drafts.length - 1] : undefined;
    const done = action.type === 'saveDraft' && !open ? null : onAct(action, open?.draft);
    if (!done) {
      setActionStatus(entryId, 'failed');
      return;
    }
    setActionStatus(entryId, 'done');
    void done.saved?.then((ok) => {
      if (!ok) editStored(ownerKey, (all) => all.map((e) => (e.id === entryId && 'event' in e && e.event === 'action' ? { ...e, status: 'failed' as const } : e)));
    });
    if (open) updateEntry(open.id, (e) => ('event' in e && e.event === 'draftReady' ? { ...e, saved: true } : e));
    const undo = done.undo;
    if (!undo) return;
    outbound.offerUndo(D.actions.done, () => {
      undo();
      editStored(ownerKey, (all) =>
        all.map((e) => {
          if (e.id === entryId && 'event' in e && e.event === 'action') return { ...e, status: 'pending' as const };
          if (open && e.id === open.id && 'event' in e && e.event === 'draftReady') return { ...e, saved: false };
          return e;
        }),
      );
    });
  };

  const dismissReminder = (entryId: string) => {
    updateEntry(entryId, (e) => ('card' in e && e.card ? { ...e, card: { ...e.card, status: 'dismissed' } } : e));
    setEntries((prev) => [...prev, { id: newId(), role: 'dauob', event: 'reminderDismissed' }]);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!drafting) void send(draft);
  };

  const title = session.title || D.chats.untitled;
  const conversations = (
    <Conversations
      sessions={store.sessions}
      activeId={store.activeId}
      waiting={waitingIn}
      onOpen={(id) => { setStore((prev) => ({ ...prev, activeId: id })); setPanel(null); }}
      onNew={() => { setStore((prev) => openNewSession(prev)); setPanel(null); }}
      onDelete={(id) => setStore((prev) => removeSession(prev, id))}
      onLimits={() => setPanel('limits')}
      onActivity={() => setPanel('activity')}
      onFollowUps={signedIn ? () => { setPanel('followUps'); void follows.refresh(); } : undefined}
    />
  );
  const headerButton = 'daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface-raised text-ink min-[600px]:bg-surface xl:hidden';
  const drafting = busy;
  const starters = [D.suggestions.invoices, D.suggestions.clientNews, D.suggestions.report(formatMonth(now, lang)), D.suggestions.contracts];
  const last = entries[entries.length - 1];
  const answered = [...entries].reverse().find((e) => e.role === 'user' || 'ai' in e);
  const fromAgent = answered && 'ai' in answered ? answered.suggestions : undefined;
  // While an answer is on the way nothing stale is offered.
  const writing = busy || (aiConsent === 'granted' && !last && opening?.key !== openingKey);
  const suggestions = writing ? [] : (!last ? opening?.list : fromAgent?.length ? fromAgent : null) ?? starters;

  return (
    <div className="flex h-[calc(100dvh-var(--dauob-chrome))] min-h-[420px] gap-[var(--space-4)] [--dauob-chrome:3.5rem] min-[600px]:[--dauob-chrome:224px] lg:[--dauob-chrome:148px]">
      {/* Conversations beside the chat from xl (Figma 06b); a sheet below that (M11c). */}
      <aside aria-label={D.chats.title} className="flex w-[300px] shrink-0 flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-4)] max-xl:hidden">
        <h2 className="font-display text-[16px] font-semibold text-ink">{D.chats.title}</h2>
        {conversations}
      </aside>

      <section
        aria-labelledby="dauob-title"
        className="flex min-w-0 flex-1 flex-col gap-[var(--space-3)] min-[600px]:rounded-card min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-6)]"
      >
        <header className="flex shrink-0 items-center gap-[10px] border-b border-line pb-[var(--space-3)] min-[600px]:gap-[var(--space-3)]">
          <button
            type="button"
            onClick={onBack}
            aria-label={D.back}
            title={D.back}
            className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface-raised text-ink min-[600px]:hidden"
          >
            <IconBack size={22} />
          </button>
          <DauobAvatar size="lg" />
          <div className="min-w-0 flex-1">
            <h1 id="dauob-title" className="truncate font-display text-[17px] font-semibold leading-tight text-ink min-[600px]:text-[18px]" dir="auto">
              {title}
            </h1>
            <p className="truncate font-body text-[12px] text-ink-muted min-[600px]:text-[13px]">
              <span className="min-[600px]:hidden">{pendingCount > 0 ? D.pendingDrafts(pendingCount) : D.title}</span>
              <span className="max-[599px]:hidden">{D.title} · {D.subtitle}</span>
            </p>
          </div>
          <button type="button" onClick={() => setStore((prev) => openNewSession(prev))} aria-label={D.chats.new} title={D.chats.new} className={`${headerButton} max-[599px]:hidden`}>
            <Plus size={20} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setPanel('chats')} aria-label={D.chats.title} title={D.chats.title} className={headerButton}>
            <List size={20} aria-hidden="true" />
          </button>
        </header>

        {/* Only the messages scroll; the suggestions and composer stay put. Keyed so a switch fades in. */}
        <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div key={store.activeId} role="log" aria-label={D.conversationLabel} aria-live="polite" className="daab-session-in flex min-h-full flex-col justify-end gap-[14px] p-[2px] min-[600px]:gap-[var(--space-5)]">
          {entries.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-[var(--space-2)] text-center">
              <IconDauob size={44} className="text-ink" />
              <p className="font-display text-[20px] font-semibold text-ink">{D.chats.emptyTitle}</p>
              <p className="max-w-[360px] font-body text-[14px] text-ink-muted">
                {greeting.overdue > 0 ? D.greeting(t.dashboard.greeting(periodOfDay(now), firstName), greeting.decisions, greeting.overdue) : D.chats.emptyHint}
              </p>
              <section aria-labelledby="dauob-today" className="mt-[var(--space-2)] w-full max-w-[360px] rounded-[16px] border border-line bg-surface px-[var(--space-4)] py-[var(--space-3)] text-start min-[600px]:bg-surface-raised">
                <h2 id="dauob-today" className="font-display text-[14px] font-semibold text-ink">{D.summary.title}</h2>
                <dl>
                  {(['tasks', 'invoices', 'drafts'] as const).map((key) => (
                    <div key={key} className="flex items-center justify-between gap-[var(--space-3)] border-b border-line py-[var(--space-2)] last:border-b-0">
                      <dt className="font-body text-[13px] text-ink-muted">{D.summary[key]}</dt>
                      <dd className="font-display text-[15px] font-semibold text-ink">{summary[key]}</dd>
                    </div>
                  ))}
                </dl>
                {plan.length > 0 && (
                  <div className="border-t border-line pt-[var(--space-2)]">
                    <h3 className="font-body text-[13px] text-ink-muted">{D.summary.order}</h3>
                    <ol className="flex flex-col">
                      {plan.map((step, i) => (
                        <li key={`${step.kind}:${step.id}`} className="flex min-w-0 gap-[var(--space-2)] py-[var(--space-1)] font-body text-[13px] text-ink">
                          <span className="font-display font-semibold">{i + 1}.</span>
                          <span className="min-w-0 break-words" dir="auto">{planLine(step)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            </div>
          ) : (
            <p className="text-center font-body text-[12px] text-ink-muted">{formatDayMonth(isoDay(new Date(session.updatedAt)), lang)}</p>
          )}

          {entries.map((entry) => {
            if (entry.role === 'user') return <UserBubble key={entry.id} label={D.youSaid} text={entry.text} />;
            if ('ai' in entry) {
              if (entry.hidden) return null;
              return (
                <DauobBubble key={entry.id}>
                  <p className="whitespace-pre-wrap break-words" dir="auto">{entry.ai}</p>
                </DauobBubble>
              );
            }
            if ('event' in entry) {
              switch (entry.event) {
                case 'thinking':
                case 'drafting':
                  // «أشرطة دأب» while Dauob works, the words for screen readers and under the bars when drafting.
                  return (
                    <DauobBubble key={entry.id}>
                      <div className="flex items-center gap-[var(--space-3)]" role="status">
                        <BandsLoader size={20} />
                        <p className={entry.event === 'thinking' ? 'sr-only' : 'text-ink-muted'}>{entry.event === 'thinking' ? D.thinking : D.reply.drafting}</p>
                      </div>
                    </DauobBubble>
                  );
                case 'action':
                  if (entry.action.type === 'print') {
                    return (
                      <DauobBubble key={entry.id} wide>
                        <PrintCard action={entry.action} invoices={invoices} contracts={contracts} />
                      </DauobBubble>
                    );
                  }
                  return (
                    <DauobBubble key={entry.id} wide>
                      <ActionCard action={entry.action} status={entry.status} onApprove={() => approveAction(entry.id, entry.action)}
                        onDismiss={() => setActionStatus(entry.id, 'dismissed')}
                        onEdit={(what) => {
                          // The card is put aside and the owner says what to change; the agent proposes a new one.
                          setActionStatus(entry.id, 'dismissed');
                          setDraft(D.actions.editPrompt(what).slice(0, 500));
                        }}
                      />
                    </DauobBubble>
                  );
                case 'noReply':
                  return (
                    <DauobBubble key={entry.id}>
                      <p className="flex items-start gap-[var(--space-2)] text-danger">
                        <CircleAlert size={18} aria-hidden="true" className="mt-[4px] shrink-0" />
                        {entry.reason ? D.reply.noReplyReason[entry.reason] : D.reply.noReply}
                      </p>
                      {/* Only the last turn can be asked again: a later answer would land out of order. Signing in is no retry. */}
                      {entry === last && entry.reason !== 'signIn' && (
                        <Button variant="secondary" className="self-start" onClick={() => void send(entry.question, entry)}>
                          <RotateCcw size={16} aria-hidden="true" />
                          {D.reply.retry}
                        </Button>
                      )}
                    </DauobBubble>
                  );
                case 'mail':
                  return (
                    <DauobBubble key={entry.id} wide>
                      <MailCard state={mails.get(entry.mailId)} onOpen={() => setOpenMailId(entry.mailId)} onSchedule={calendarConnected ? (mail) => scheduleMail(entry.mailId, mail) : undefined} />
                    </DauobBubble>
                  );
                case 'invoiceReady': {
                  const state = mails.get(entry.mailId);
                  return (
                    <DauobBubble key={entry.id} wide>
                      <InvoiceDraftCard mail={typeof state === 'object' && 'mail' in state ? state.mail : undefined} money={money} saved={entry.saved} failed={entry.failed} onOpen={() => void openMailInvoice(entry.id, entry.mailId)} />
                    </DauobBubble>
                  );
                }
                case 'meeting': {
                  const state = entry.meeting.mailId ? mails.get(entry.meeting.mailId) : undefined;
                  const patch = (change: Partial<MeetingDraft>) => updateEntry(entry.id, (e) => ('event' in e && e.event === 'meeting' ? { ...e, meeting: { ...e.meeting, ...change } } : e));
                  return (
                    <DauobBubble key={entry.id} wide>
                      <MeetingCard cardId={entry.id} draft={entry.meeting} mailState={state} onLoadMail={(id) => void mails.load(id)} ownerName={ownerName} excluded={profile.excluded} onChange={patch} onAnswer={(id) => void meetingAnswered(entry.id, entry.meeting, id)} />
                    </DauobBubble>
                  );
                }
                case 'followUp': {
                  const found = follows.list?.find((f) => f.id === entry.followId);
                  const patch = (change: Partial<FollowUpDraft>) => updateEntry(entry.id, (e) => ('event' in e && e.event === 'followUp' ? { ...e, ...change } : e));
                  return (
                    <DauobBubble key={entry.id} wide>
                      {found ? (
                        <FollowUpStatus found={found} onChanged={follows.put} onOpenReply={setOpenMailId} />
                      ) : entry.status === 'sent' ? (
                        <p>{follows.failed ? D.followUp.listFailed : D.followUp.loading}</p>
                      ) : (
                        <FollowUpDraftCard draft={entry} ownerName={ownerName} onChange={patch} onSent={(made) => { follows.put(made); patch({ status: 'sent', followId: made.id }); }} />
                      )}
                    </DauobBubble>
                  );
                }
                case 'digest':
                  return (
                    <DauobBubble key={entry.id} wide>
                      <DigestCard mailAuto={mailAuto} follows={follows.list} gmailConnected={typeof google === 'object' ? google.gmail.connected : undefined} at={entry.at} />
                    </DauobBubble>
                  );
                case 'editFailed':
                  return <DauobBubble key={entry.id}><p>{D.reply.editFailed}</p></DauobBubble>;
                case 'draftFailed':
                  return <DauobBubble key={entry.id}><p>{D.reply.draftFailed}</p></DauobBubble>;
                case 'reminderDismissed':
                  return <DauobBubble key={entry.id}><p>{D.reply.reminderDismissed}</p></DauobBubble>;
                case 'reminderApproved':
                  return (
                    <DauobBubble key={entry.id}>
                      {/* Figma 06 «Sent status»: the green pill on Dauob's follow-up message. */}
                      {entry.at && (
                        <span className="self-start rounded-pill bg-success-bg px-[10px] py-[var(--space-1)] font-body text-[12px] font-medium text-success">
                          {D.card.approvedAt(formatTime(entry.at, lang))}
                        </span>
                      )}
                      <p>{D.reply.reminderApproved(formatDayMonth(entry.deadline, lang), formatDayMonth(entry.followUp, lang))}</p>
                    </DauobBubble>
                  );
                case 'draftReady':
                  return (
                    <DauobBubble key={entry.id} wide>
                      <p>{entry.changed ? D.reply.draftEdited(entry.changed.map((c) => D.reply.changeNames[c]).join('، ')) : D.reply.draftReady(entry.draft.title)}</p>
                      <ContractDraftCard draft={entry.draft} notice={entry.notice} money={money} saved={entry.saved} edited={Boolean(entry.changed)} onOpen={() => onOpenContractDraft({ ...entry.draft, dauobCardId: entry.id })} />
                    </DauobBubble>
                  );
              }
            }
            const { reply } = entry;
            if (reply.kind === 'reminder' && entry.card) {
              const card = entry.card;
              return (
                <DauobBubble key={entry.id} wide>
                  {entry.offline && <OfflineNote />}
                  <p>{D.reply.reminder(reply.reminder.invoiceNumber, reply.reminder.client, reply.reminder.daysOverdue, money(reply.reminder.amount, reply.reminder.currency))}</p>
                  <ReminderCard
                    reminder={reply.reminder}
                    card={card}
                    body={reminderBody(reply.reminder, card)}
                    onOpenInvoice={() => onOpenInvoice(reply.reminder.invoiceId)}
                    onEdit={() => updateEntry(entry.id, (e) => ('card' in e && e.card ? { ...e, card: { ...e.card, status: e.card.status === 'editing' ? 'pending' : 'editing' } } : e))}
                    onChange={(patch) => updateEntry(entry.id, (e) => ('card' in e && e.card ? { ...e, card: { ...e.card, ...patch } } : e))}
                    onApprove={() => approveReminder(entry.id, reply.reminder, card)}
                    onDismiss={() => dismissReminder(entry.id)}
                  />
                </DauobBubble>
              );
            }
            return (
              <DauobBubble key={entry.id}>
                {entry.offline && <OfflineNote />}
                <ReplyText reply={reply} lang={lang} t={t} money={money} />
              </DauobBubble>
            );
          })}
        </div>
        </div>

        <div role="group" aria-label={D.suggestionsLabel} className="flex shrink-0 items-center gap-[var(--space-2)] overflow-x-auto p-[2px] min-[600px]:flex-wrap min-[600px]:overflow-visible">
          <IconDauob size={14} className="shrink-0 text-brand" />
          {writing && (
            <span className="flex min-h-[36px] items-center">
              <BandsLoader size={14} />
              <span className="sr-only">{D.thinking}</span>
            </span>
          )}
          {suggestions.map((s, i) => (
            <span key={s} className="daab-msg shrink-0" style={{ animationDelay: `calc(var(--dur-stagger) * ${i})` }}>
              <Chip onClick={() => void send(s)} disabled={drafting} className="disabled:opacity-50">
                {s}
              </Chip>
            </span>
          ))}
        </div>

        <form onSubmit={onSubmit} className="flex shrink-0 items-center gap-[10px] rounded-pill border border-line bg-surface-raised py-[6px] pe-[6px] ps-[18px] min-[600px]:gap-[var(--space-3)] min-[600px]:border-0 min-[600px]:bg-surface min-[600px]:ps-[var(--space-5)]">
          <label htmlFor="dauob-composer" className="sr-only">{D.composerLabel}</label>
          <input
            id="dauob-composer"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            placeholder={wide ? D.composerPlaceholder : D.composerPlaceholderShort}
            className="min-h-[var(--size-control)] min-w-0 flex-1 bg-transparent font-body text-[14px] text-ink placeholder:text-ink-muted focus:outline-none min-[600px]:text-[length:var(--text-size-body)]"
          />
          <button
            type="submit"
            disabled={!draft.trim() || drafting}
            aria-label={D.send}
            title={D.send}
            className={`daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill transition-[background-color,color,opacity] disabled:opacity-50 motion-reduce:transition-none ${draft.trim() ? 'bg-brand text-on-brand' : 'bg-sidebar text-on-dark'}`}
          >
            <IconSend size={20} />
          </button>
        </form>
        <p className="-mt-[var(--space-1)] shrink-0 text-center font-body text-[12px] text-ink-muted">{D.disclaimer}</p>
      </section>

      <ResponsiveModal open={panel === 'chats'} onClose={() => setPanel((p) => (p === 'chats' ? null : p))} titleId="dauob-chats-title" title={D.chats.title} closeAriaLabel={t.privacyModal.closeAria} sheet>
        <div className="flex h-[60dvh] flex-col">{conversations}</div>
      </ResponsiveModal>
      <ResponsiveModal open={panel === 'followUps'} onClose={() => setPanel((p) => (p === 'followUps' ? null : p))} titleId="dauob-followups-title" title={D.followUp.list} closeAriaLabel={t.privacyModal.closeAria} sheet>
        <FollowUpList list={follows.list} failed={follows.failed} onRetry={() => void follows.refresh()} onChanged={follows.put} onOpenReply={(id) => { setPanel(null); setOpenMailId(id); }} />
      </ResponsiveModal>
      <ResponsiveModal open={panel === 'limits'} onClose={() => setPanel((p) => (p === 'limits' ? null : p))} titleId="dauob-limits-title" title={D.limits.title} closeAriaLabel={t.privacyModal.closeAria} sheet>
        <div className="[&>section]:p-0 [&_h2]:sr-only"><LimitsCard ownerKey={ownerKey} /></div>
      </ResponsiveModal>
      <ResponsiveModal open={panel === 'activity'} onClose={() => setPanel((p) => (p === 'activity' ? null : p))} titleId="dauob-activity-title" title={D.activity.title} closeAriaLabel={t.privacyModal.closeAria} sheet>
        <div className="[&>section]:p-0 [&_h2]:sr-only"><ActivityCard entries={activity} lang={lang} t={t} now={now} /></div>
      </ResponsiveModal>
      <MailDialog id={openMailId} state={openMailId ? mails.get(openMailId) : undefined} onLoad={mails.load} onClose={() => setOpenMailId(null)} onCreate={createFromMail} onFollowUp={signedIn && gmailConnected ? followUpMail : undefined} onSchedule={signedIn && calendarConnected ? scheduleMail : undefined} busy={busy} />
      {consentModal}
    </div>
  );
}

/** True while the viewport is at least `px` wide (the composer's long placeholder needs the room). */
function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : true));
  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function DauobAvatar({ size }: { size: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-pill bg-brand text-on-brand ${size === 'lg' ? 'size-[var(--size-control)]' : 'size-8'}`}
    >
      <IconDauob size={size === 'lg' ? 22 : 16} />
    </span>
  );
}

function DauobBubble({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="daab-msg flex items-start gap-[10px]">
      <span className="max-[599px]:hidden">
        <DauobAvatar size="sm" />
      </span>
      <div
        className={`flex min-w-0 flex-col gap-[var(--space-3)] rounded-[20px] rounded-ss-[6px] bg-surface-raised px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] leading-[1.7] text-ink min-[600px]:bg-surface min-[600px]:px-[18px] min-[600px]:py-[14px] min-[600px]:text-[length:var(--text-size-body)] min-[600px]:leading-[1.75] ${
          wide ? 'w-[92%] max-w-[560px] min-[600px]:w-full' : 'max-w-[min(560px,85%)]'
        }`}
      >
        <span className="sr-only">{t.dauob.dauobSaid}: </span>
        {children}
      </div>
    </div>
  );
}

function OfflineNote() {
  const { t } = useLanguage();
  return <p className="font-body text-[12px] text-ink-muted">{t.dauob.reply.offline}</p>;
}

function UserBubble({ label, text }: { label: string; text: string }) {
  return (
    <div className="daab-msg flex justify-end">
      <p className="max-w-[min(420px,75%)] whitespace-pre-wrap break-words rounded-[20px] rounded-se-[6px] bg-sidebar px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] leading-[1.7] text-on-dark min-[600px]:px-[18px] min-[600px]:py-[14px] min-[600px]:text-[length:var(--text-size-body)] min-[600px]:leading-[1.75]">
        <span className="sr-only">{label}: </span>
        {text}
      </p>
    </div>
  );
}

function ReplyText({ reply, lang, t, money }: { reply: DauobReply; lang: AppLanguage; t: Translations; money: (n: number, c: string) => string }) {
  const R = t.dauob.reply;
  const day = (iso: string) => formatDayMonth(iso, lang);
  switch (reply.kind) {
    case 'noOverdue':
      return <p>{R.noOverdue}</p>;
    case 'invoicePaid':
      return <p>{R.invoicePaid(reply.invoiceNumber, reply.client)}</p>;
    case 'reminderHeld':
      return <p>{R.reminderHeld(reply.invoiceNumber, reply.client, reply.why)}</p>;
    case 'invoiceNotDue':
      return <p>{R.invoiceNotDue(reply.invoiceNumber, reply.client, money(reply.amount, reply.currency), day(reply.dueDate))}</p>;
    case 'openInvoices':
      return (
        <>
          <p>{reply.items.length ? R.openInvoices(reply.items.length, money(reply.total, reply.currency)) : R.openInvoicesNone}</p>
          {reply.items.length > 0 && (
            <ul className="flex flex-col gap-[var(--space-1)] ps-[var(--space-4)] [list-style:disc]">
              {reply.items.slice(0, 10).map((item) => (
                <li key={item.invoiceId}>{R.dueLine(item.invoiceNumber, item.client, money(item.amount, reply.currency), day(item.dueDate))}</li>
              ))}
            </ul>
          )}
          {reply.overdueCount > 0 && <p>{R.overdueAmong(reply.overdueCount)}</p>}
        </>
      );
    case 'clientNews': {
      const B = t.notifications.brief;
      if (!reply.items.length) return <p>{reply.connected ? R.clientNewsNone : R.clientNewsOff}</p>;
      return (
        <>
          <p>{R.clientNews}</p>
          <ul className="flex flex-col gap-[var(--space-1)] ps-[var(--space-4)] [list-style:disc]">
            {reply.items.map((m) => (
              <li key={`${m.at}-${m.contact}`}>
                {m.kind === 'payment_claim' ? B.heading.payment_claim(m.contact, m.claim?.amount ? money(m.claim.amount, 'SAR') : undefined)
                  : m.kind === 'discount_request' ? B.heading.discount_request(m.contact, m.requested)
                  : m.kind === 'deferral_request' ? B.heading.deferral_request(m.contact, m.requested)
                  : B.heading.message(m.contact)}
                {` · ${B.channel[m.channel]}`}
              </li>
            ))}
          </ul>
        </>
      );
    }
    case 'dueThisWeek':
      return (
        <>
          <p>{reply.items.length ? R.dueThisWeek(reply.items.length, money(reply.total, reply.currency)) : R.dueThisWeekNone}</p>
          {reply.items.length > 0 && (
            <ul className="flex flex-col gap-[var(--space-1)] ps-[var(--space-4)] [list-style:disc]">
              {reply.items.map((item) => (
                <li key={item.invoiceId}>{R.dueLine(item.invoiceNumber, item.client, money(item.amount, reply.currency), day(item.dueDate))}</li>
              ))}
            </ul>
          )}
          {reply.overdueCount > 0 && <p>{R.alsoOverdue(reply.overdueCount)}</p>}
        </>
      );
    case 'monthReport': {
      const [y, m] = reply.month.split('-').map(Number);
      return (
        <p>
          {R.monthReport(formatMonth(new Date(y, m - 1, 1), lang), money(reply.income, reply.currency))}{' '}
          {reply.changePct !== null && `${R.incomeChange(reply.changePct)} `}
          {reply.issued > 0 && `${R.monthInvoices(reply.paid, reply.issued)} `}
          {reply.remainingCount > 0 && R.monthRemaining(reply.remainingCount, money(reply.remainingAmount, reply.currency))}
        </p>
      );
    }
    case 'monthContracts':
      return (
        <>
          <p>
            {R.monthContracts(reply.newCount, reply.activeCount, reply.draftCount)} {reply.activeValue > 0 && R.activeValue(money(reply.activeValue, reply.currency))}
          </p>
          {reply.endingSoon.length ? (
            <ul className="flex flex-col gap-[var(--space-1)] ps-[var(--space-4)] [list-style:disc]">
              {reply.endingSoon.map((c) => (
                <li key={c.id}>{R.endingLine(c.title, c.party, c.days)}</li>
              ))}
            </ul>
          ) : (
            <p>{R.noneEnding}</p>
          )}
        </>
      );
    case 'safety':
      return <p>{R.safety}</p>;
    default:
      return <p>{R.help}</p>;
  }
}

interface ReminderCardProps {
  reminder: ReminderDraft;
  card: ReminderCardState;
  body: string;
  onOpenInvoice: () => void;
  onEdit: () => void;
  onChange: (patch: Partial<ReminderCardState>) => void;
  onApprove: () => void;
  onDismiss: () => void;
}

/** Figma «Action card · email draft»: a reminder waiting for approval. */
function ReminderCard({ reminder, card, body, onOpenInvoice, onEdit, onChange, onApprove, onDismiss }: ReminderCardProps) {
  const { lang, t } = useLanguage();
  const C = t.dauob.card;
  const open = card.status === 'pending' || card.status === 'editing';
  const today = isoDay(new Date());
  return (
    <div className={`${open ? 'daab-breathe' : card.status === 'approved' ? 'daab-dauob-pulse' : ''} flex flex-col gap-[10px] rounded-[14px] bg-surface p-[var(--space-3)] min-[600px]:rounded-[16px] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised min-[600px]:p-[var(--space-4)]`}>
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        {open ? (
          <span className="rounded-pill bg-tint px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium text-on-tint">{C.awaiting}</span>
        ) : (
          <span
            className={`rounded-pill px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium ${card.status === 'approved' ? 'bg-success-bg text-success' : 'bg-line text-ink'}`}
          >
            {card.status === 'approved' ? C.approvedAt(formatTime(card.approvedAt ?? new Date(), lang)) : C.dismissed}
          </span>
        )}
        <p className="font-body text-[13px] font-medium text-ink-muted max-[599px]:hidden">{C.emailTo(reminder.client)}</p>
      </div>
      <button type="button" onClick={onOpenInvoice} className="daab-focus-ring self-start rounded-field text-start font-display text-[14px] font-semibold text-ink hover:underline min-[600px]:text-[length:var(--text-size-body)]">
        {C.subject(reminder.invoiceNumber)}
      </button>

      {card.status === 'editing' ? (
        <div className="flex flex-col gap-[var(--space-3)]">
          <label className="flex flex-col gap-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted">
            {C.deadline}
            <input
              type="date"
              min={today}
              value={card.deadline}
              onChange={(e) => e.target.value && onChange({ deadline: e.target.value })}
              className="daab-focus-ring min-h-[var(--size-control)] rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[14px] text-ink"
            />
          </label>
          <label className="flex flex-col gap-[var(--space-1)] font-body text-[13px] font-medium text-ink-muted">
            {C.message}
            <textarea
              value={body.replace(/[⁦⁩]/g, '')}
              rows={4}
              onChange={(e) => onChange({ body: e.target.value })}
              className="daab-focus-ring rounded-field border border-line bg-surface-raised p-[var(--space-3)] font-body text-[14px] leading-[1.75] text-ink"
            />
          </label>
        </div>
      ) : (
        <p className="font-body text-[14px] leading-[1.75] text-ink max-[599px]:hidden">{body}</p>
      )}

      {open && !reminder.clientEmail && <p className="font-body text-[12px] text-ink-muted">{C.noEmail}</p>}

      {open && (
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Button onClick={onApprove} className="max-[599px]:flex-1">{C.approve}</Button>
          <Button variant="secondary" onClick={onEdit} aria-pressed={card.status === 'editing'}>
            {card.status === 'editing' ? C.saveEdit : C.edit}
          </Button>
          <button
            type="button"
            onClick={onDismiss}
            className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill px-[var(--space-5)] font-body text-[length:var(--text-size-body)] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,transparent)] max-[599px]:hidden"
          >
            {C.dismiss}
          </button>
        </div>
      )}
    </div>
  );
}

function ContractDraftCard({ draft, notice, money, saved, edited, onOpen }: { draft: ContractDraft; notice?: string; money: (n: number, c: string) => string; saved?: boolean; edited?: boolean; onOpen: () => void }) {
  const { lang, t } = useLanguage();
  return (
    // Built part by part when new; one Dauob pulse after an edit; breathes while it waits (brand motion 05, 04, 07).
    <div className={`${edited ? 'daab-dauob-pulse' : 'daab-build'} ${saved || edited ? '' : 'daab-breathe'} flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised`}>
      <span className={`self-start rounded-pill px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium ${saved ? 'bg-success-bg text-success' : 'bg-tint text-on-tint'}`}>
        {saved ? t.dauob.card.saved : t.dauob.card.awaiting}
      </span>
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">{draft.title}</p>
      <p className="font-body text-[13px] text-ink-muted">{draft.firstParty.role === 'client' ? t.dauob.card.theyPerform : t.dauob.card.youPerform}</p>
      <p className="font-body text-[13px] text-ink-muted">
        {contractTypeLabel(draft.contractType ?? 'other', lang === 'ar')} · {draft.secondParty.name} ·{' '}
        <span dir={moneyDir(lang)}>{money(draft.financialTerms.totalValue, draft.financialTerms.currency)}</span>
      </p>
      {notice && <p className="font-body text-[12px] text-ink-muted">{notice}</p>}
      {saved ? (
        <p className="font-body text-[12px] text-ink-muted">{t.dauob.card.savedHint}</p>
      ) : (
        <Button variant="dark" onClick={onOpen} className="self-start">{t.dauob.reply.openDraft}</Button>
      )}
    </div>
  );
}

function InvoiceDraftCard({ mail, money, saved, failed, onOpen }: { mail?: ShownMail; money: (n: number, c: string) => string; saved?: boolean; failed?: boolean; onOpen: () => void }) {
  const { lang, t } = useLanguage();
  const M = t.dauob.mail;
  const facts = mail && mailFacts(mail);
  const terms = mail && facts && mailTerms(mail, facts, M.untitled);
  return (
    <div className={`daab-build ${saved ? '' : 'daab-breathe'} flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised`}>
      <span className={`self-start rounded-pill px-[var(--space-2)] py-[2px] font-body text-[11px] font-medium ${saved ? 'bg-success-bg text-success' : 'bg-tint text-on-tint'}`}>
        {saved ? t.dauob.card.saved : t.dauob.card.awaiting}
      </span>
      <p className="font-display text-[length:var(--text-size-body)] font-semibold text-ink">{terms ? M.invoiceTitle(terms.name) : M.invoiceDraft}</p>
      {terms && <p dir="auto" className="break-words font-body text-[13px] text-ink-muted">{terms.request}</p>}
      {facts && (
        <p className="font-body text-[13px] text-ink-muted">
          {facts.amount === undefined ? M.noPrice : <>{M.facts.amount}: <span dir={moneyDir(lang)}>{money(facts.amount, 'SAR')}</span></>}
        </p>
      )}
      {!saved && facts?.amount !== undefined && <p className="font-body text-[12px] text-ink-muted">{M.amountNotice}</p>}
      {failed && <p role="alert" className="font-body text-[13px] text-danger">{M.errors.failed}</p>}
      {saved ? (
        <p className="font-body text-[12px] text-ink-muted">{M.invoiceSaved}</p>
      ) : (
        <Button variant="dark" onClick={onOpen} className="self-start">{M.openInvoice}</Button>
      )}
    </div>
  );
}

function ActivityCard({ entries, lang, t, now }: { entries: DauobActivity[]; lang: AppLanguage; t: Translations; now: Date }) {
  const A = t.dauob.activity;
  const today = isoDay(now);
  const yesterday = addDays(today, -1);
  const when = (at: string) => {
    const day = isoDay(new Date(at));
    if (day === today) return formatTime(at, lang);
    if (day === yesterday) return A.yesterday;
    return formatDayMonth(day, lang);
  };
  const subject = (entry: DauobActivity) => {
    if ((entry.kind === 'reportPrepared' || entry.kind === 'contractsSummarized') && entry.subject && /^\d{4}-\d{2}$/.test(entry.subject)) {
      const [y, m] = entry.subject.split('-').map(Number);
      return formatMonth(new Date(y, m - 1, 1), lang);
    }
    return entry.subject ?? '';
  };
  return (
    <section aria-labelledby="dauob-activity" className="flex flex-col gap-[var(--space-3)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <h2 id="dauob-activity" className="font-display text-[16px] font-semibold text-ink">{A.title}</h2>
      {entries.length === 0 ? (
        <p className="font-body text-[13px] leading-[1.5] text-ink-muted">{A.empty}</p>
      ) : (
        <ul className="flex flex-col gap-[var(--space-3)]">
          {entries.slice(0, 6).map((entry) => (
            <li key={entry.id} className="flex items-start gap-[10px]">
              <span aria-hidden="true" className="mt-[6px] size-2 shrink-0 rounded-pill bg-brand" />
              <div className="min-w-0 flex-1">
                <p className="font-body text-[13px] leading-[1.5] text-ink">{A.entry[entry.kind](subject(entry))}</p>
                <p className="font-display text-[11px] font-medium text-ink-muted">
                  <time dateTime={entry.at}>{when(entry.at)}</time>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
