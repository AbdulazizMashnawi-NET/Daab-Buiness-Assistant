// Dauob screen (Figma «06 — دؤوب», phone «M11 — دؤوب»): a conversation with the agent beside its limits
// and activity log. Typed questions go to the read-only Gemini agent (services/dauobChat) once allowed,
// and to the rules in dauobModel.ts otherwise or when it fails. Nothing is sent to anyone
// without approval: an approved reminder opens in the user's own email app and adds a follow-up task.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { removeDauobActivity, useDauobActivity, type DauobActivity } from '../../hooks/useDauobActivity';
import type { OutboundSend } from '../../hooks/useOutboundSend';
import type { AppLanguage, Translations } from '../../i18n/translations';
import { useDauobDraft } from '../../hooks/useDauobDraft';
import { useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import { askDauob, type ChatTurn } from '../../services/dauobChat';
import { editContractWithDauob, type DauobContractDraftResult } from '../../services/dauob';
import { draftSummary, type DraftChange, type DraftRole } from '../../services/dauobDraftShape';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import { Button, Chip, IconBack, IconDauob, IconSend } from '../../ui';
import { LimitsCard } from './LimitsCard';
import { contractTypeLabel } from '../../utils/businessLabels';
import { formatDayMonth, formatMoney, formatMonth, formatTime, moneyDir } from '../../utils/format';
import { isoDay, periodOfDay } from '../home/homeModel';
import { addDays, answer, buildGreeting, followUpTask, isPlainReminder, mailtoHref, type DauobReply, type ReminderDraft } from './dauobModel';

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

type ChatEntry =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'dauob'; reply: DauobReply; card?: ReminderCardState; offline?: boolean }
  /** The agent's own words; `question` is kept so the next one has context. */
  /** `hidden` when a draft card speaks for itself: the words are kept for context only. */
  | { id: string; role: 'dauob'; ai: string; question: string; hidden?: boolean }
  | { id: string; role: 'dauob'; event: 'thinking' }
  | { id: string; role: 'dauob'; event: 'reminderApproved'; deadline: string; followUp: string; at: string }
  | { id: string; role: 'dauob'; event: 'reminderDismissed' }
  | { id: string; role: 'dauob'; event: 'drafting' }
  | { id: string; role: 'dauob'; event: 'draftReady'; draft: ContractDraft; notice?: string; changed?: DraftChange[]; saved?: boolean }
  | { id: string; role: 'dauob'; event: 'editFailed' }
  | { id: string; role: 'dauob'; event: 'draftFailed' };

export interface DauobScreenProps {
  tasks: Task[];
  contracts: Contract[];
  invoices: Invoice[];
  firstName?: string;
  /** 'guest' or the Firebase uid; keys the limits, activity log and this session's conversation. */
  ownerKey: string | null;
  /** A question asked from elsewhere (Home, Contracts…); each new `key` sends it once. */
  initialPrompt?: { text: string; key: number } | null;
  onBack: () => void;
  onCreateTasks: (tasks: TaskInput[]) => unknown;
  outbound: OutboundSend;
  onOpenContractDraft: (draft: ContractDraft) => void;
  onOpenInvoice: (id: string) => void;
}

const newId = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const chatKey = (owner: string) => `daab-dauob-chat:${owner}`;

function readChat(owner: string | null): ChatEntry[] {
  if (!owner) return [];
  try {
    const raw = window.sessionStorage.getItem(chatKey(owner));
    const parsed = raw ? JSON.parse(raw) : [];
    // Work still running when the page closed will never finish: drop it.
    return Array.isArray(parsed) ? parsed.filter((e: ChatEntry) => !('event' in e && (e.event === 'drafting' || e.event === 'thinking'))) : [];
  } catch {
    return [];
  }
}

const CHAT_CHANGED_EVENT = 'daab-dauob-chat-changed';

/** Once a draft is saved as a contract, its card can no longer be changed from the chat. */
export function lockDraftCard(owner: string | null, cardId: string) {
  if (!owner) return;
  const next = readChat(owner).map((e) => (e.id === cardId && 'event' in e && e.event === 'draftReady' ? { ...e, saved: true } : e));
  try {
    window.sessionStorage.setItem(chatKey(owner), JSON.stringify(next));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHAT_CHANGED_EVENT));
}

/** Puts a sent reminder back to waiting. Works on the stored chat, since undo may follow leaving the page. */
function revertReminder(owner: string | null, entryId: string, eventId: string) {
  if (!owner) return;
  const next = readChat(owner)
    .filter((e) => e.id !== eventId)
    .map((e) => (e.id === entryId && 'card' in e && e.card ? { ...e, card: { ...e.card, status: 'pending' as const, approvedAt: undefined } } : e));
  try {
    window.sessionStorage.setItem(chatKey(owner), JSON.stringify(next));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHAT_CHANGED_EVENT));
}

export function DauobScreen({
  tasks,
  contracts,
  invoices,
  firstName,
  ownerKey,
  initialPrompt,
  onBack,
  onCreateTasks,
  onOpenContractDraft,
  onOpenInvoice,
  outbound,
}: DauobScreenProps) {
  const { lang, t } = useLanguage();
  const D = t.dauob;
  const money = useCallback((n: number, currency: string) => formatMoney(n, currency, lang, t.dashboard.currency), [lang, t.dashboard.currency]);

  const [entries, setEntries] = useState<ChatEntry[]>(() => readChat(ownerKey));
  const [draft, setDraft] = useState('');
  const { entries: activity, log } = useDauobActivity(ownerKey);
  const { draftContract, ensureConsent, consentModal } = useDauobDraft(ownerKey);
  const { profile } = useOnboardingProfile(ownerKey);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const grewRef = useRef(false);
  const handledPromptRef = useRef<number | null>(null);
  const wide = useMinWidth(600);

  const now = new Date();
  const data = useMemo(() => ({ tasks, contracts, invoices }), [tasks, contracts, invoices]);
  const greeting = useMemo(() => buildGreeting(data, new Date()), [data]);
  const pendingCount = entries.filter((e) => 'card' in e && e.card && (e.card.status === 'pending' || e.card.status === 'editing')).length;

  // Keep this session's conversation when moving between screens (per owner, cleared with the tab).
  useEffect(() => {
    if (!ownerKey) return;
    try {
      window.sessionStorage.setItem(chatKey(ownerKey), JSON.stringify(entries));
    } catch {
      // Storage unavailable: the conversation lasts until the page closes.
    }
  }, [entries, ownerKey]);

  useEffect(() => {
    const reload = () => setEntries(readChat(ownerKey));
    window.addEventListener(CHAT_CHANGED_EVENT, reload);
    return () => window.removeEventListener(CHAT_CHANGED_EVENT, reload);
  }, [ownerKey]);

  // Bring the newest message into view, but not on first render.
  useEffect(() => {
    if (!grewRef.current) {
      grewRef.current = true;
      return;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    listEndRef.current?.scrollIntoView({ block: 'end', behavior: reduce ? 'auto' : 'smooth' });
  }, [entries.length]);

  const updateEntry = (id: string, patch: (entry: ChatEntry) => ChatEntry) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? patch(e) : e)));

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setDraft('');
      const reply = answer(clean, data, new Date());
      const userEntry: ChatEntry = { id: newId(), role: 'user', text: clean };

      /** Replaces the `pendingId` entry with the finished draft card. */
      const runDraft = async (request: string, pendingId: string, role?: DraftRole) => {
        try {
          const result = await draftContract(request, lang, role);
          setEntries((prev) => prev.map((e) => (e.id === pendingId ? { id: pendingId, role: 'dauob', event: 'draftReady', draft: result.draft, notice: result.notice } : e)));
          log('contractDrafted', result.draft.title);
        } catch {
          setEntries((prev) => prev.map((e) => (e.id === pendingId ? { id: pendingId, role: 'dauob', event: 'draftFailed' } : e)));
        }
      };

      const entryFor = (r: DauobReply, offline?: boolean): ChatEntry =>
        r.kind === 'reminder'
          ? { id: newId(), role: 'dauob', reply: r, offline, card: { status: 'pending', deadline: r.reminder.deadline } }
          : { id: newId(), role: 'dauob', reply: r, offline };
      const logSummary = () => {
        if (reply.kind === 'monthReport') log('reportPrepared', reply.month);
        if (reply.kind === 'monthContracts') log('contractsSummarized', reply.month);
      };
      const answerLocally = (added: ChatEntry[], replacing?: string, offline?: boolean) => {
        // Without the agent a contract request goes straight to drafting.
        if (reply.kind === 'draftContract') {
          const draftId = newId();
          setEntries((prev) => [...prev.filter((e) => e.id !== replacing), ...added, { id: draftId, role: 'dauob', event: 'drafting' }]);
          void runDraft(clean, draftId);
          return;
        }
        setEntries((prev) => [...prev.filter((e) => e.id !== replacing), ...added, entryFor(reply, offline)]);
        logSummary();
      };

      // Self-harm words are answered here and never sent; a plain «remind them» keeps its exact local card.
      // A bare «إيه» after the agent's own question answers that question, not a reminder.
      const last = entriesRef.current.at(-1);
      const answeringAgent = last !== undefined && 'ai' in last && clean.split(/\s+/).length <= 2;
      if (reply.kind === 'safety' || (!answeringAgent && isPlainReminder(clean, data.invoices))) {
        answerLocally([userEntry]);
        return;
      }

      const pendingId = newId();
      setEntries((prev) => [...prev, userEntry, { id: pendingId, role: 'dauob', event: 'thinking' }]);
      if (!(await ensureConsent())) {
        answerLocally([], pendingId);
        return;
      }
      const drafts = entriesRef.current.flatMap((e) => ('event' in e && e.event === 'draftReady' ? [e] : []));
      const lastDraft = drafts[drafts.length - 1];
      const open = lastDraft && !lastDraft.saved ? lastDraft : undefined;
      const history = entriesRef.current.flatMap((e): ChatTurn[] =>
        'ai' in e ? [{ role: 'user', text: e.question }, { role: 'model', text: e.ai }] : [],
      );
      const result = await askDauob(clean, history, data, {
        lang,
        rules: { maxDiscount: profile.maxDiscount, remindInvoices: profile.rules.remindInvoices },
        openDraft: open && draftSummary(open.draft),
        openParty: open?.draft.secondParty.name,
        draftSaved: lastDraft?.saved,
      });
      if (!result) {
        answerLocally([], pendingId, true);
        return;
      }
      const editing = result.draftEdit && open ? open : undefined;
      const added: ChatEntry[] = [{ id: pendingId, role: 'dauob', ai: result.reply, question: clean, hidden: Boolean(result.draftRequest || editing) }];
      if (result.reminder) {
        added.push({ id: newId(), role: 'dauob', reply: { kind: 'reminder', reminder: result.reminder }, card: { status: 'pending', deadline: result.reminder.deadline } });
      }
      const draftId = result.draftRequest ? newId() : null;
      if (draftId) added.push({ id: draftId, role: 'dauob', event: 'drafting' });
      setEntries((prev) => prev.flatMap((e) => (e.id === pendingId ? added : [e])));
      logSummary();
      if (draftId) await runDraft(result.draftRequest!, draftId, result.draftRole);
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
    [data, lang, log, draftContract, ensureConsent, profile.maxDiscount, profile.rules.remindInvoices],
  );

  // A question handed over from another screen is sent once per key.
  useEffect(() => {
    if (!initialPrompt || handledPromptRef.current === initialPrompt.key) return;
    handledPromptRef.current = initialPrompt.key;
    void send(initialPrompt.text);
  }, [initialPrompt, send]);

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

  const dismissReminder = (entryId: string) => {
    updateEntry(entryId, (e) => ('card' in e && e.card ? { ...e, card: { ...e.card, status: 'dismissed' } } : e));
    setEntries((prev) => [...prev, { id: newId(), role: 'dauob', event: 'reminderDismissed' }]);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!drafting) void send(draft);
  };

  const suggestions = [D.suggestions.report(formatMonth(now, lang)), D.suggestions.dueThisWeek, D.suggestions.contracts];
  const drafting = entries.some((e) => 'event' in e && (e.event === 'drafting' || e.event === 'thinking'));

  return (
    <div className="grid grid-cols-1 items-start gap-[var(--space-4)] xl:grid-cols-12">
      {/* Conversation. On phones it fills the screen (M11); from 600px it sits in a raised card (06). */}
      <section
        aria-labelledby="dauob-title"
        className="flex min-w-0 flex-col gap-[14px] min-[600px]:gap-[var(--space-5)] min-[600px]:rounded-card min-[600px]:bg-surface-raised min-[600px]:px-[var(--space-6)] min-[600px]:py-[var(--space-6)] lg:px-[28px] xl:col-span-8 xl:min-h-[calc(100dvh-148px)]"
      >
        <header className="flex items-center gap-[10px] border-b border-line pb-[var(--space-3)] min-[600px]:gap-[var(--space-3)] min-[600px]:pb-[var(--space-4)]">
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
          <div className="min-w-0">
            <h1 id="dauob-title" className="font-display text-[17px] font-semibold leading-tight text-ink min-[600px]:text-[18px]">
              {D.title}
            </h1>
            <p className="font-body text-[12px] text-ink-muted min-[600px]:text-[13px]">
              <span className="min-[600px]:hidden">{pendingCount > 0 ? D.pendingDrafts(pendingCount) : D.subtitle}</span>
              <span className="max-[599px]:hidden">{D.subtitle}</span>
            </p>
          </div>
        </header>

        <div role="log" aria-label={D.conversationLabel} aria-live="polite" className="flex flex-col gap-[14px] min-[600px]:gap-[var(--space-5)] xl:flex-1">
          <DauobBubble>
            <p>{D.greeting(t.dashboard.greeting(periodOfDay(now), firstName), greeting.decisions, greeting.overdue)}</p>
          </DauobBubble>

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
                  return (
                    <DauobBubble key={entry.id}>
                      <p className="text-ink-muted" role="status">{D.thinking}</p>
                    </DauobBubble>
                  );
                case 'drafting':
                  return (
                    <DauobBubble key={entry.id}>
                      <p className="text-ink-muted" role="status">{D.reply.drafting}</p>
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
                      <ContractDraftCard draft={entry.draft} notice={entry.notice} money={money} saved={entry.saved} onOpen={() => onOpenContractDraft({ ...entry.draft, dauobCardId: entry.id })} />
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
          {/* scroll-margin keeps the newest message clear of the sticky / fixed composer. */}
          <div ref={listEndRef} className="scroll-mb-[180px]" />
        </div>

        <div role="group" aria-label={D.suggestionsLabel} className="flex flex-wrap gap-[var(--space-2)] pt-[var(--space-2)]">
          {suggestions.map((s, i) => (
            // Phones show two suggestions (M11): the "due this week" one is left out.
            <Chip key={s} onClick={() => void send(s)} disabled={drafting} className={`max-w-full disabled:opacity-50 ${i === 1 ? 'max-[599px]:hidden' : ''}`}>
              <span className="truncate">{s}</span>
            </Chip>
          ))}
        </div>

        {/* Spacer so the fixed phone composer never covers the last message. */}
        <div aria-hidden="true" className="h-[72px] min-[600px]:hidden" />

        {/* From 600px the composer sticks to the bottom of the viewport on a strip of the card colour,
            so earlier messages scroll away behind it instead of peeking around its rounded ends. */}
        <div className="min-[600px]:sticky min-[600px]:bottom-0 min-[600px]:z-10 min-[600px]:-mx-[var(--space-6)] min-[600px]:-mb-[var(--space-6)] min-[600px]:rounded-b-card min-[600px]:bg-surface-raised min-[600px]:px-[var(--space-6)] min-[600px]:pb-[var(--space-6)] min-[600px]:pt-[var(--space-2)] lg:-mx-[28px] lg:px-[28px]">
        <form
          onSubmit={onSubmit}
          className="fixed inset-x-[var(--space-5)] bottom-[max(var(--space-6),env(safe-area-inset-bottom))] z-20 flex h-[56px] items-center gap-[10px] rounded-pill border border-line bg-surface-raised py-[6px] ps-[18px] pe-[6px] shadow-sm min-[600px]:static min-[600px]:h-auto min-[600px]:gap-[var(--space-3)] min-[600px]:border-0 min-[600px]:bg-surface min-[600px]:ps-[var(--space-5)] min-[600px]:shadow-none"
        >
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
            className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-sidebar text-on-dark transition-opacity disabled:opacity-50 motion-reduce:transition-none"
          >
            <IconSend size={20} />
          </button>
        </form>
        </div>
      </section>

      {/* Limits and activity log: beside the chat at xl, below it on tablets, hidden on phones (M11). */}
      <aside className="flex flex-col gap-[var(--space-4)] max-[599px]:hidden xl:col-span-4">
        <LimitsCard ownerKey={ownerKey} />
        <ActivityCard entries={activity} lang={lang} t={t} now={now} />
      </aside>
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
    <div className="flex items-start gap-[10px]">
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
    <div className="flex justify-end">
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
    case 'invoiceNotDue':
      return <p>{R.invoiceNotDue(reply.invoiceNumber, reply.client, money(reply.amount, reply.currency), day(reply.dueDate))}</p>;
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

function ContractDraftCard({ draft, notice, money, saved, onOpen }: { draft: ContractDraft; notice?: string; money: (n: number, c: string) => string; saved?: boolean; onOpen: () => void }) {
  const { lang, t } = useLanguage();
  return (
    <div className="daab-build flex flex-col gap-[10px] rounded-[16px] bg-surface p-[var(--space-4)] min-[600px]:border min-[600px]:border-line min-[600px]:bg-surface-raised">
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
