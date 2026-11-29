// The browser side of the Dauob chat: asks /api/dauob/chat, runs the tools it requests over local
// records, and repeats until there is a reply. Any failure returns null so the caller can fall back
// to the rule-based answer.
import { isoDay } from '../screens/home/homeModel';
import type { DauobData, ReminderDraft } from '../screens/dauob/dauobModel';
import type { DauobAction } from './dauobActions';
import type { DraftRole } from './dauobDraftShape';
import { DAUOB_CHAT_LIMITS, type DauobRules } from './dauobPolicy';
import { runDauobTool } from './dauobTools';

// The lighter model sometimes says it changed a draft without calling the tool: checked here, not trusted.
const CLAIMS_CARD =
  /(?:تم|جهزت|جهّزت|عدلت|عدّلت|حدثت|حدّثت|أضفت|اضفت|ضفت|سجلت|سجّلت|أنشأت|انشأت|سويت)[^.\n]{0,40}(?:مسود|بطاق|تعديل|تحديث|مهم|فاتور|دفع|تسجيل|إضافة|اضافة|إنشاء)|راجع البطاق|\b(?:prepared|updated|changed|added|created|recorded|saved)\b[^.\n]{0,40}\b(?:draft|card|task|invoice|payment|contract)\b/i;
const CALL_THE_TOOL = 'Nothing was shown or changed: you did not call a tool. Call the right tool now, or say what you still need.';

// The owner's own words must say who performs the work: the model has guessed it when they did not.
const SAYS_WHO = /(^|\s)(و?[أا]نا|هو|هم|احنا|إحنا)(\s|$)|[أا]دفع|يدفع|ندفع|[أا]نفذ|بنفذ|ينفذ|[أا]سوي|بسوي|يسوي|بركب|[أا]ركب|يركب|\b(i|we|they|he|she)\b/i;

/** Splits the model's «SUGGEST: a | b» line off its answer. */
export function splitSuggestions(text: string): { reply: string; suggestions: string[] } {
  const found = text.match(/\n?[ \t]*SUGGEST\s*:\s*([^\n]*)\s*$/i);
  if (!found) return { reply: text.trim(), suggestions: [] };
  const suggestions = [...new Set(found[1].split('|').map((s) => s.replace(/[«»"]/g, '').trim()).filter((s) => s && s.length <= 48))].slice(0, 3);
  return { reply: text.slice(0, found.index).trim(), suggestions };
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
  content?: ChatContent;
  model?: string;
}

export interface DauobChatResult {
  reply: string;
  reminder?: ReminderDraft;
  draftRequest?: string;
  draftRole?: DraftRole;
  draftEdit?: string;
  suggestions?: string[];
  actions?: DauobAction[];
}

export async function askDauob(
  message: string,
  history: ChatTurn[],
  data: DauobData,
  options: { lang: 'ar' | 'en'; rules: DauobRules; openDraft?: string; openParty?: string; draftSaved?: boolean; now?: Date; endpoint?: string; fetchFn?: typeof fetch },
): Promise<DauobChatResult | null> {
  if (message.length > DAUOB_CHAT_LIMITS.message) return null;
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
  const done = (reply: string, suggestions: string[]): DauobChatResult => {
    const again = draftRequest && options.openParty && draftRequest.includes(options.openParty) && !/عقد[اً]* (جديد|ثاني|آخر|اخر)|new contract/i.test(message);
    return again
      ? { reply, reminder, draftEdit: message, suggestions, actions }
      : { reply, reminder, draftRequest, draftRole, draftEdit, suggestions, actions };
  };

  try {
    // One request per tool round, plus the one that carries the answer.
    for (let step = 0; step <= DAUOB_CHAT_LIMITS.toolSteps; step += 1) {
      const res = await fetchFn(options.endpoint ?? '/api/dauob/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents, lang: options.lang, todayIso: isoDay(now), rules: options.rules, openDraft: options.openDraft, draftSaved: options.draftSaved, model }),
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
        const { reply, suggestions } = splitSuggestions(payload.reply);
        if (!reply) return null;
        if (reminder || draftRequest || draftEdit || actions.length || !CLAIMS_CARD.test(reply)) return done(reply, suggestions);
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
          const unsaid =
            functionCall.name === 'draft_contract' && ![...history.filter((h) => h.role === 'user').map((h) => h.text), message].some((s) => SAYS_WHO.test(s));
          const result = unsaid
            ? { response: { started: false, reason: 'The owner has not said who performs the work and gets paid. Ask him.' } }
            : runDauobTool(functionCall.name, functionCall.args ?? {}, data, now);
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
