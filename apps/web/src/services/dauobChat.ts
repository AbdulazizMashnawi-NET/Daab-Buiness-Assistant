// The browser side of the Dauob chat: asks /api/dauob/chat, runs the tools it requests over local
// records, and repeats until there is a reply. Any failure returns null so the caller can fall back
// to the rule-based answer.
import { isoDay } from '../screens/home/homeModel';
import type { DauobData, ReminderDraft } from '../screens/dauob/dauobModel';
import type { DauobAction, DauobDisplay } from './dauobActions';
import type { DraftRole } from './dauobDraftShape';
import { DAUOB_CHAT_LIMITS, limitRefusal, type DauobRules } from './dauobPolicy';
import { runDauobTool } from './dauobTools';

// The lighter model sometimes says it changed a draft without calling the tool: checked here, not trusted.
const CLAIMS_CARD =
  /(?:تم|جهزت|جهّزت|عدلت|عدّلت|حدثت|حدّثت|أضفت|اضفت|ضفت|سجلت|سجّلت|أنشأت|انشأت|سويت)[^.\n]{0,40}(?:مسود|بطاق|تعديل|تحديث|مهم|فاتور|دفع|تسجيل|إضافة|اضافة|إنشاء)|راجع البطاق|\b(?:prepared|updated|changed|added|created|recorded|saved)\b[^.\n]{0,40}\b(?:draft|card|task|invoice|payment|contract)\b/i;
const CALL_THE_TOOL = 'Nothing was shown or changed: you did not call a tool. Call the right tool now, or say what you still need.';

// The owner's own words must say who performs the work: the model has guessed it when they did not.
const SAYS_WHO = /(^|\s)(و?[أا]نا|هو|هم|احنا|إحنا)(\s|$)|[أا]دفع|يدفع|ندفع|[أا]نفذ|بنفذ|ينفذ|[أا]سوي|بسوي|يسوي|بركب|[أا]ركب|يركب|\b(i|we|they|he|she)\b/i;

// A date or the VAT the owner never mentioned is a guess, whatever the model filled in.
const SAYS_WHEN =
  /اليوم|بكر[ةه]|غد[اً]|بعد|خلال|[أا]سبوع|[أا]سبوعين|شهر|يوم|[أا]يام|تاريخ|موعد|نهاي[ةه]|الأحد|الاحد|الاثنين|الإثنين|الثلاثا|الأربعا|الاربعا|الخميس|الجمع[ةه]|السبت|يناير|فبراير|مارس|[أا]بريل|مايو|يونيو|يوليو|[أا]غسطس|سبتمبر|[أا]كتوبر|نوفمبر|ديسمبر|\d{1,2}[/-]\d{1,2}|(today|tomorrow|week|month|day|date|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)/i;
const SAYS_VAT = /ضريب|شامل|vat|tax/i;
const YES_NO = /^(ايه|إيه|اي|ايوه|نعم|لا|بدون|مع|yes|no)(\s|$|،)/i;

// A client's word retold by the owner is a claim to verify, not money received.
const CLIENT_SAYS = /(^|\s)(و?يقول|و?قال|يقولون|قالوا)(\s|$)|[إا]يصال|\b(says|said|claims|claimed|receipt)\b/i;

/** Why a proposal rests on something the owner has not said, or null when it does not. */
function notSaid(tool: string, history: ChatTurn[], message: string): string | null {
  const said = [...history.filter((h) => h.role === 'user').map((h) => h.text).slice(-3), message];
  const asked = [...history].reverse().find((h) => h.role === 'model')?.text ?? '';
  const any = (pattern: RegExp) => said.some((s) => pattern.test(s));
  if (tool === 'record_payment' && CLIENT_SAYS.test(message)) return 'This is the client’s claim, not money the owner confirmed in his account. Call verify_payment instead.';
  if (tool === 'draft_contract' && !any(SAYS_WHO)) return 'The owner has not said who performs the work and gets paid. Ask him.';
  if ((tool === 'create_task' || tool === 'create_invoice') && !any(SAYS_WHEN)) return 'The owner has not said any date. Ask him when it is due.';
  if (tool === 'create_invoice' && !any(SAYS_VAT) && !(SAYS_VAT.test(asked) && YES_NO.test(message.trim()))) {
    return 'The owner has not said whether VAT is added. Ask him.';
  }
  return null;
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
  draftEdit?: string;
  actions?: DauobAction[];
  suggestions?: string[];
}

export async function askDauob(
  message: string,
  history: ChatTurn[],
  data: DauobData,
  options: { lang: 'ar' | 'en'; rules: DauobRules; openDraft?: string; openParty?: string; draftSaved?: boolean; display?: DauobDisplay; now?: Date; endpoint?: string; fetchFn?: typeof fetch },
): Promise<DauobChatResult | null> {
  if (message.length > DAUOB_CHAT_LIMITS.message) return null;
  const refusal = limitRefusal(message, options.rules, options.lang);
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
  let draftEdit: string | undefined;
  let nudged = false;
  let retried = false;
  const actions: DauobAction[] = [];
  /** A «new draft» for the same other party while one is open is a change to it, whatever the model called. */
  const done = (reply: string, suggestions?: string[]): DauobChatResult => {
    const again = draftRequest && options.openParty && draftRequest.includes(options.openParty) && !/عقد[اً]* (جديد|ثاني|آخر|اخر)|new contract/i.test(message);
    return again
      ? { reply, reminder, draftEdit: message, actions, suggestions }
      : { reply, reminder, draftRequest, draftRole, draftEdit, actions, suggestions };
  };

  try {
    // One request per tool round, plus the one that carries the answer.
    for (let step = 0; step <= DAUOB_CHAT_LIMITS.toolSteps; step += 1) {
      const res = await fetchFn(options.endpoint ?? '/api/dauob/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents, lang: options.lang, todayIso: isoDay(now), rules: options.rules, openDraft: options.openDraft, draftSaved: options.draftSaved, display: options.display, model }),
        signal,
      });
      if (!res.ok) {
        // The model is sometimes busy: one more try before the basic reply.
        if (res.status !== 502 || retried) return null;
        retried = true;
        step -= 1;
        continue;
      }
      const payload = (await res.json()) as ChatResponse;
      if (typeof payload.reply === 'string' && payload.reply.trim()) {
        const reply = payload.reply.trim();
        if (reminder || draftRequest || draftEdit || actions.length || !CLAIMS_CARD.test(reply)) return done(reply, payload.suggestions);
        if (nudged) return null;
        nudged = true;
        contents.push({ role: 'model', parts: [{ text: reply }] }, { role: 'user', parts: [{ text: CALL_THE_TOOL }] });
        continue;
      }

      const calls = payload.content?.parts.filter((p) => p.functionCall) ?? [];
      if (!calls.length || calls.length > DAUOB_CHAT_LIMITS.callsPerStep) return null;
      model = payload.model;
      contents.push(payload.content!, {
        role: 'user',
        parts: calls.map(({ functionCall }) => {
          const reason = notSaid(functionCall.name, history, message);
          const result = reason
            ? { response: { shown: false, started: false, reason } }
            : runDauobTool(functionCall.name, functionCall.args ?? {}, data, now, options.display);
          reminder = result.reminder ?? reminder;
          draftRequest = result.draftRequest ?? draftRequest;
          draftRole = result.draftRole ?? draftRole;
          draftEdit = result.draftEdit ?? draftEdit;
          if (result.action && !actions.some((a) => JSON.stringify(a) === JSON.stringify(result.action))) actions.push(result.action);
          return { functionResponse: { ...(functionCall.id ? { id: functionCall.id } : {}), name: functionCall.name, response: result.response } };
        }),
      });
    }
    return null;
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
    const res = await (options.fetchFn ?? fetch)(options.endpoint ?? '/api/dauob/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, lang: options.lang }),
      signal: options.signal,
    });
    return res.ok ? ((await res.json()).suggestions ?? null) : null;
  } catch {
    return null;
  }
}
