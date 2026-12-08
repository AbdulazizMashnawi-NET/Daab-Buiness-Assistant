// The browser side of the Dauob chat: asks /api/dauob/chat, runs the tools it requests over local
// records, and repeats until there is a reply. Any failure returns null so the caller can say that
// no answer came.
import { isoDay } from '../screens/home/homeModel';
import { apiFetch } from './apiFetch';
import { normalize, type DauobData, type ReminderDraft } from '../screens/dauob/dauobModel';
import type { DauobAction, DauobDisplay } from './dauobActions';
import type { DraftRole } from './dauobDraftShape';
import { fitResponse, runGoogleTool, type GoogleToolResult } from './dauobGoogleTools';
import { DAUOB_CHAT_LIMITS, fixedRefusal, isGoogleTool, isLookup, type DauobRules } from './dauobPolicy';
import { runDauobTool, type DauobToolResult, type MeetingAsk } from './dauobTools';
import { GOOGLE_LIMITS } from './googleToolsProtocol';
import { ownerTimes } from './meetingModel';

// The lighter model sometimes says it changed a draft without calling the tool: checked here, not trusted.
const CLAIMS_CARD =
  /(?:تم|جهزت|جهّزت|عدلت|عدّلت|حدثت|حدّثت|أضفت|اضفت|ضفت|سجلت|سجّلت|أنشأت|انشأت|سويت|أرسلت|ارسلت|حطيت|طلعت|أصدرت|اصدرت)[^.\n]{0,40}(?:مسود|بطاق|كرت|كارت|تعديل|تحديث|مهم|فاتور|دفع|تسجيل|إضافة|اضافة|إنشاء)|راجع البطاق|شف(?:ها)? ب?(?:كرت|كارت|البطاقة)|\b(?:prepared|updated|changed|added|created|recorded|saved|sent|issued)\b[^.\n]{0,40}\b(?:draft|card|task|invoice|payment|contract)\b/i;
// Saying an appointment was set is such a claim too; «سارة أرسلت تطلب موعد» is not.
const CLAIMS_MEETING = /(?:حددت|حجزت|[أا]ضفت|ضفت|سجلت|سجّلت|تم (?:تحديد|إضافة|اضافة|حجز))[^.\n]{0,30}(?:موعد|الاجتماع|تقويم|كالندر)|\bI(?:['’]ve| have)? (?:booked|scheduled|added)\b[^.\n]{0,40}\b(?:appointment|meeting|calendar)\b/i;
const CALL_THE_TOOL = 'Nothing was shown or changed: you did not call a tool. Call the right tool now, or say what you still need.';

// The owner's own words must say who performs the work: the model has guessed it when they did not.
const SAYS_WHO = /(^|\s)(و?[أا]نا|هو|هم|احنا|إحنا)(\s|$)|[أا]دفع|يدفع|ندفع|[أا]نفذ|بنفذ|ينفذ|[أا]سوي|بسوي|يسوي|بركب|[أا]ركب|يركب|\b(i|we|they|he|she)\b/i;

// A date or the VAT the owner never mentioned is a guess, whatever the model filled in.
const SAYS_WHEN =
  /اليوم|بكر[ةه]|غد[اً]|ذلحين|دلحين|دحين|ذحين|الحين|هالحين|حالا|الآن|الان|فورا|بعد|خلال|[أا]سبوع|[أا]سبوعين|شهر|يوم|[أا]يام|تاريخ|موعد|نهاي[ةه]|الأحد|الاحد|الاثنين|الإثنين|الثلاثا|الأربعا|الاربعا|الخميس|الجمع[ةه]|السبت|يناير|فبراير|مارس|[أا]بريل|مايو|يونيو|يوليو|[أا]غسطس|سبتمبر|[أا]كتوبر|نوفمبر|ديسمبر|\d{1,2}[/-]\d{1,2}|(today|tomorrow|week|month|day|date|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)/i;
const SAYS_VAT = /ضريب|شامل|vat|tax/i;
const YES_NO = /^(ايه|إيه|أيه|اي|ايوه|إيوه|اوكي|تمام|نعم|اكيد|أكيد|لا|بدون|مع|yes|no)(\s|$|،)/i;

// A client's word retold by the owner is a claim to verify, not money received.
const CLIENT_SAYS = /(^|\s)(و?يقول|و?قال|يقولون|قالوا)(\s|$)|[إا]يصال|\b(says|said|claims|claimed|receipt)\b/i;

/** Stretched letters («اييييه») read as written once. */
const squash = (text: string) => text.trim().replace(/(.)\1{2,}/g, '$1');

/** A name compared without spaces, hamza forms or case. */
const nameKey = (text: string) => normalize(text).replace(/\s+/g, '');

/** Why a proposal rests on something the owner has not said, and the question that asks him for it. */
function notSaid(tool: string, args: Record<string, unknown>, history: ChatTurn[], message: string, names: DauobData['names']): { reason: string; ask: Record<'ar' | 'en', string> } | null {
  const said = [...history.filter((h) => h.role === 'user').map((h) => h.text).slice(-6), message];
  const asked = [...history].reverse().find((h) => h.role === 'model')?.text ?? '';
  const any = (pattern: RegExp) => said.some((s) => pattern.test(s));
  if (tool === 'record_payment' && CLIENT_SAYS.test(message)) {
    return {
      reason: 'This is the client’s claim, not money the owner confirmed in his account. Call verify_payment instead.',
      ask: { ar: 'هل وصل المبلغ حسابك فعلاً، ولا هذا كلام العميل؟', en: 'Did the money reach your account, or is this what the client says?' },
    };
  }
  if (tool === 'draft_contract' && !any(SAYS_WHO)) {
    return { reason: 'The owner has not said who performs the work and gets paid. Ask him.', ask: { ar: 'أنت اللي تنفذ الشغل ولا الطرف الثاني؟', en: 'Do you perform the work, or the other party?' } };
  }
  if ((tool === 'create_task' || tool === 'create_invoice') && !any(SAYS_WHEN)) {
    return { reason: 'The owner has not said any date. Ask him when it is due.', ask: { ar: 'متى تاريخ الاستحقاق؟', en: 'When is it due?' } };
  }
  if (tool === 'create_invoice' && !any(SAYS_VAT) && !(SAYS_VAT.test(asked) && YES_NO.test(squash(message)))) {
    return { reason: 'The owner has not said whether VAT is added. Ask him.', ask: { ar: 'تنضاف ضريبة 15%؟', en: 'Is 15% VAT added?' } };
  }
  if (tool === 'set_names') {
    // A new name is one he wrote, or one the app already holds («خله نفس اسم النشاط»).
    const known = [...said, names?.account ?? '', names?.business ?? ''].map(nameKey);
    const made = [args.accountName, args.clientName].some((v) => typeof v === 'string' && v.trim() && !known.some((s) => s.includes(nameKey(v))));
    if (made) return { reason: 'The owner has not written that name. Ask him for it.', ask: { ar: 'وش الاسم الجديد بالضبط؟', en: 'What exactly is the new name?' } };
  }
  return null;
}

const TOO_LONG = {
  ar: `رسالتك طويلة. اختصرها في ${DAUOB_CHAT_LIMITS.message} حرف وأرسلها.`,
  en: `That message is too long. Keep it within ${DAUOB_CHAT_LIMITS.message} characters and send it.`,
};

const NO_CARD = {
  ar: 'ما جهزت أي بطاقة. اكتب لي الطلب كامل في رسالة وحدة وأجهزها لك.',
  en: 'I have not prepared a card. Send the whole request in one message and I will.',
};

const HELD_AFTER_READING = {
  ar: 'ما جهزت أي بطاقة ولا غيّرت شي بعد قراءة بريدك أو تقويمك. إذا تبي، اطلبه برسالة جديدة.',
  en: 'I prepared no card and changed nothing after reading your mail or calendar. Ask for it in a new message if you want it.',
};

/** Mails shown under one answer. */
const SHOWN_MAILS = 3;

/** Notes the app adds to its own earlier turns, so the model knows what was on screen. */
const APP_NOTE = /\[app:[^\]]*\]/g;

interface ShownEntry {
  id: string;
  role: 'user' | 'dauob';
  text?: string;
  ai?: string;
  event?: string;
  action?: unknown;
  status?: string;
  reply?: unknown;
  meeting?: { status: string };
}

/**
 * The conversation as the model should remember it: every message of the owner, every answer, and what
 * cards were shown, including turns answered without the model. `skip` is the message being sent.
 */
export function chatHistory(entries: ShownEntry[], skip?: string): ChatTurn[] {
  const turns: ChatTurn[] = [];
  const add = (role: ChatTurn['role'], text: string) => {
    const last = turns.at(-1);
    if (last?.role === role) last.text = `${last.text}\n${text}`;
    else turns.push({ role, text });
  };
  for (const e of entries) {
    if (e.id === skip) continue;
    if (e.role === 'user') add('user', e.text ?? '');
    else if (typeof e.ai === 'string') add('model', e.ai);
    else if (e.event === 'action') add('model', `[app: card ${JSON.stringify(e.action).slice(0, 300)} status ${e.status}]`);
    else if (e.event === 'draftReady') add('model', '[app: contract draft card shown]');
    else if (e.event === 'mail') add('model', '[app: a mail was shown to him as written; draft_contract can take its sender, and schedule_meeting its day and hour, with fromMail]');
    else if (e.event === 'invoiceReady') add('model', '[app: an invoice draft card made from a mail was shown]');
    else if (e.event === 'meeting') add('model', `[app: an appointment card was shown, status ${e.meeting?.status}]`);
    else if (e.event === 'followUp') add('model', `[app: a «reply and follow up» card was shown${e.status === 'sent' ? ', and the owner approved it' : ''}]`);
    else if (e.event === 'digest') add('model', '[app: a summary card of Dauob’s mail replies and what waits on the owner was shown]');
    else if (e.event === 'noReply') add('model', '[app: an error was shown because the model did not answer]');
    else if (e.reply) add('model', '[app: a basic reply from the app was shown]');
  }
  return turns;
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

/** A Gemini content block. Its parts are passed back untouched (they carry thought signatures). */
export interface ChatContent {
  role: string;
  parts: Array<Record<string, any>>;
}

export interface ChatResponse {
  reply?: string;
  suggestions?: string[];
  content?: ChatContent;
  model?: string;
}

export interface DauobChatResult {
  reply: string;
  reminder?: ReminderDraft;
  draftRequest?: string;
  draftRole?: DraftRole;
  draftFromMail?: boolean;
  draftEdit?: string;
  actions?: DauobAction[];
  meeting?: MeetingAsk;
  suggestions?: string[];
  /** Ids of mails read for this message. */
  mails?: string[];
}

export async function askDauob(
  message: string,
  history: ChatTurn[],
  data: DauobData,
  options: { lang: 'ar' | 'en'; rules: DauobRules; openDraft?: string; openParty?: string; draftSaved?: boolean; display?: DauobDisplay; excluded?: string[]; now?: Date; endpoint?: string; fetchFn?: typeof fetch; onRefused?: (status: number) => void },
): Promise<DauobChatResult | null> {
  // No retry would help: say what to change.
  if (message.length > DAUOB_CHAT_LIMITS.message) return { reply: TOO_LONG[options.lang], actions: [] };
  const refusal = fixedRefusal(message, options.lang);
  if (refusal) return { reply: refusal, actions: [] };
  const now = options.now ?? new Date();
  const fetchFn = options.fetchFn ?? fetch;
  const signal = AbortSignal.timeout(DAUOB_CHAT_LIMITS.chatTimeoutMs);
  const contents: ChatContent[] = [
    ...history.slice(-DAUOB_CHAT_LIMITS.history).map((h) => ({ role: h.role, parts: [{ text: h.text.slice(0, DAUOB_CHAT_LIMITS.reply) }] })),
    { role: 'user', parts: [{ text: message }] },
  ];
  let model: string | undefined;
  let reminder: ReminderDraft | undefined;
  let draftRequest: string | undefined;
  let draftRole: DraftRole | undefined;
  let draftFromMail: boolean | undefined;
  // Mails read for this message, to be shown as written.
  const mails: string[] = [];
  let draftEdit: string | undefined;
  let nudged = false;
  let retried = false;
  let refused: string | null = null;
  const actions: DauobAction[] = [];
  let meeting: MeetingAsk | undefined;
  // Set once this message has read mail or calendar, and once a change was then held back.
  let readOutside = false;
  let held = false;
  let outsideRoom: number = GOOGLE_LIMITS.perMessage;
  /** A «new draft» for the same other party while one is open is a change to it, whatever the model called. */
  const done = (text: string, offered?: string[]): DauobChatResult => {
    // Quick replies are sent as the owner's own words: none may come from text someone else wrote.
    const suggestions = readOutside ? undefined : offered;
    const reply = held && text !== HELD_AFTER_READING[options.lang] ? `${text}\n${HELD_AFTER_READING[options.lang]}` : text;
    const again = draftRequest && options.openParty && draftRequest.includes(options.openParty) && !/عقد[اً]* (جديد|ثاني|آخر|اخر)|new contract/i.test(message);
    const result: DauobChatResult = again
      ? { reply, reminder, draftEdit: message, actions, suggestions }
      : { reply, reminder, draftRequest, draftRole, draftEdit, actions, suggestions };
    if (draftFromMail && result.draftRequest) result.draftFromMail = true;
    if (meeting) result.meeting = meeting;
    if (mails.length) result.mails = mails.slice(0, SHOWN_MAILS);
    return result;
  };

  try {
    // One request per tool round, plus the one that carries the answer.
    for (let step = 0; step <= DAUOB_CHAT_LIMITS.toolSteps; step += 1) {
      const res = await apiFetch(options.endpoint ?? '/api/dauob/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents, lang: options.lang, todayIso: isoDay(now), rules: options.rules, openDraft: options.openDraft, draftSaved: options.draftSaved, display: options.display, model }),
        signal,
      }, fetchFn);
      if (!res.ok) {
        // The model is sometimes busy: one more try before giving up.
        if (res.status !== 502 || retried) {
          options.onRefused?.(res.status);
          return null;
        }
        retried = true;
        step -= 1;
        continue;
      }
      const payload = (await res.json()) as ChatResponse;
      if (typeof payload.reply === 'string' && payload.reply.trim()) {
        const reply = payload.reply.replace(APP_NOTE, '').trim();
        if (!reply) return null;
        if (reminder || draftRequest || draftEdit || actions.length || meeting || !(CLAIMS_CARD.test(reply) || CLAIMS_MEETING.test(reply))) return done(reply, payload.suggestions);
        // After a reading no tool can make good on it, and a mail retold reads the same: say what is true under it.
        if (readOutside) {
          held = true;
          return done(reply);
        }
        // Said twice that something was done when nothing was: say the truth instead.
        if (nudged) return done(NO_CARD[options.lang]);
        nudged = true;
        contents.push({ role: 'model', parts: [{ text: reply }] }, { role: 'user', parts: [{ text: CALL_THE_TOOL }] });
        continue;
      }

      const calls = payload.content?.parts.filter((p) => p.functionCall) ?? [];
      if (!calls.length || calls.length > DAUOB_CHAT_LIMITS.callsPerStep) return null;
      model = payload.model;
      // Decided before any of this round runs: calls made beside the first reading were chosen without it.
      const holding = readOutside;
      const results = await Promise.all(
        calls.map(async ({ functionCall }): Promise<DauobToolResult & GoogleToolResult> => {
          const { name, args = {} } = functionCall;
          if (holding && !isLookup(name)) {
            held = true;
            refused = HELD_AFTER_READING[options.lang];
            return { response: { shown: false, started: false, reason: 'You read mail or calendar in this message: only lookups run now. Tell him to ask for this in a new message.' } };
          }
          if (isGoogleTool(name)) return runGoogleTool(name, args, { now, excluded: options.excluded, fetchFn, signal });
          const missing = notSaid(name, args, history, message, data.names);
          if (!missing) return runDauobTool(name, args, data, now, options.display);
          refused = missing.ask[options.lang];
          return { response: { shown: false, started: false, reason: missing.reason } };
        }),
      );
      const parts = calls.map(({ functionCall }, i) => {
        const result = results[i];
        let { response } = result;
        if (result.outside) {
          readOutside = true;
          const free = DAUOB_CHAT_LIMITS.conversation - JSON.stringify([...contents, payload.content]).length - DAUOB_CHAT_LIMITS.spare;
          response = fitResponse(response, Math.min(outsideRoom, free));
          outsideRoom -= JSON.stringify(response).length;
        }
        reminder = result.reminder ?? reminder;
        draftRequest = result.draftRequest ?? draftRequest;
        draftRole = result.draftRole ?? draftRole;
        draftFromMail = result.draftFromMail ?? draftFromMail;
        if (result.mailId && !mails.includes(result.mailId)) mails.push(result.mailId);
        draftEdit = result.draftEdit ?? draftEdit;
        if (result.meeting) {
          // The day and hour are his words or nothing: the card takes them from the mail or asks.
          const said = [...history.filter((h) => h.role === 'user').map((h) => h.text).slice(-6), message];
          const { date: _date, time: _time, ...rest } = result.meeting;
          meeting = { ...rest, ...ownerTimes(result.meeting, message, said, said.some((s) => SAYS_WHEN.test(s)), now) };
        }
        if (result.action && !actions.some((a) => JSON.stringify(a) === JSON.stringify(result.action))) actions.push(result.action);
        return { functionResponse: { ...(functionCall.id ? { id: functionCall.id } : {}), name: functionCall.name, response } };
      });
      contents.push(payload.content!, { role: 'user', parts });
    }
    // The model kept calling a tool the app had to refuse: ask the owner for what is missing.
    return refused ? done(refused) : null;
  } catch {
    return null;
  }
}

/** Three quick replies for where the chat stands now, or null to keep the starters. */
export async function suggestReplies(
  transcript: string[],
  data: DauobData,
  options: { lang: 'ar' | 'en'; now?: Date; endpoint?: string; fetchFn?: typeof fetch; signal?: AbortSignal },
): Promise<string[] | null> {
  const now = options.now ?? new Date();
  const look = (name: string, args: Record<string, unknown>) => JSON.stringify(runDauobTool(name, args, data, now).response);
  // The same allow-listed fields the tools give: never contact details.
  const context = [
    `Today: ${isoDay(now)}`,
    `Overview: ${look('get_overview', {})}`,
    `Overdue invoices: ${look('list_invoices', { status: 'overdue' })}`,
    `Open tasks: ${look('list_tasks', { filter: 'open' }).slice(0, 1200)}`,
    `Contracts: ${look('list_contracts', {}).slice(0, 1500)}`,
    transcript.length ? `Chat so far:\n${transcript.slice(-6).join('\n').slice(-2000)}` : 'The chat is empty.',
  ].join('\n');
  try {
    const res = await apiFetch(options.endpoint ?? '/api/dauob/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, lang: options.lang }),
      signal: options.signal,
    }, options.fetchFn);
    return res.ok ? ((await res.json()).suggestions ?? null) : null;
  } catch {
    return null;
  }
}
