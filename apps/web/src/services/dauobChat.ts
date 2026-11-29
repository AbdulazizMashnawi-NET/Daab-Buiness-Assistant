// The browser side of the Dauob chat: asks /api/dauob/chat, runs the tools it requests over local
// records, and repeats until there is a reply. Any failure returns null so the caller can fall back
// to the rule-based answer.
import { isoDay } from '../screens/home/homeModel';
import type { DauobData, ReminderDraft } from '../screens/dauob/dauobModel';
import { DAUOB_CHAT_LIMITS, type DauobRules } from './dauobPolicy';
import { runDauobTool } from './dauobTools';

// The lighter model sometimes says it changed a draft without calling the tool: checked here, not trusted.
const CLAIMS_CARD =
  /(?:تم|جهزت|جهّزت|عدلت|عدّلت|حدثت|حدّثت|أضفت|اضفت|ضفت)[^.\n]{0,40}(?:مسود|بطاق|تعديل|تحديث)|راجع البطاق|\b(?:prepared|updated|changed|added)\b[^.\n]{0,40}\b(?:draft|card)\b/i;
const CALL_THE_TOOL = 'No card was shown: you did not call a tool. Call draft_contract or show_reminder now, or say what you still need.';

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
}

export async function askDauob(
  message: string,
  history: ChatTurn[],
  data: DauobData,
  options: { lang: 'ar' | 'en'; rules: DauobRules; lastDraft?: string; now?: Date; endpoint?: string; fetchFn?: typeof fetch },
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
  let nudged = false;

  try {
    // One request per tool round, plus the one that carries the answer.
    for (let step = 0; step <= DAUOB_CHAT_LIMITS.toolSteps; step += 1) {
      const res = await fetchFn(options.endpoint ?? '/api/dauob/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents, lang: options.lang, todayIso: isoDay(now), rules: options.rules, lastDraft: options.lastDraft, model }),
        signal,
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as ChatResponse;
      if (typeof payload.reply === 'string' && payload.reply.trim()) {
        const reply = payload.reply.trim();
        if (reminder || draftRequest || !CLAIMS_CARD.test(reply)) return { reply, reminder, draftRequest };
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
          const result = runDauobTool(functionCall.name, functionCall.args ?? {}, data, now);
          reminder = result.reminder ?? reminder;
          draftRequest = result.draftRequest ?? draftRequest;
          return { functionResponse: { ...(functionCall.id ? { id: functionCall.id } : {}), name: functionCall.name, response: result.response } };
        }),
      });
    }
    return null;
  } catch {
    return null;
  }
}
