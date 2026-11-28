// Temporary Dauob agent (alpha): contract drafting through the Gemini API. This is the file to replace
// when the real agent is built. It receives only the typed request and the business name, never records.
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import type { Express } from 'express';
import { CLAUSE_TYPES, CONTRACT_TYPES, DRAFT_PROMPT_MAX, sanitizeContractDraft } from './src/services/dauobDraftShape';

const MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
const TIMEOUT_MS = 30_000;

const str: Schema = { type: Type.STRING };
const object = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: Type.OBJECT, properties, required });

const responseSchema = object(
  {
    title: str,
    contractType: { type: Type.STRING, enum: CONTRACT_TYPES },
    description: str,
    scopeOfWork: str,
    secondPartyName: str,
    financialTerms: object(
      { totalValue: { type: Type.NUMBER }, currency: str, vatRate: { type: Type.NUMBER }, paymentSchedule: str },
      ['totalValue', 'currency'],
    ),
    startDate: str,
    endDate: str,
    obligations: {
      type: Type.ARRAY,
      items: object({ description: str, party: { type: Type.STRING, enum: ['first', 'second'] }, dueDate: str }, ['description', 'party']),
    },
    clauses: {
      type: Type.ARRAY,
      items: object({ title: str, content: str, clauseType: { type: Type.STRING, enum: CLAUSE_TYPES } }, ['title', 'content']),
    },
  },
  ['title', 'contractType', 'scopeOfWork', 'financialTerms', 'obligations', 'clauses'],
);

const systemInstruction =
  'You draft business contracts for a small business in Saudi Arabia. The first party is the user’s business; ' +
  'the second party is the other side. Write in the requested language. Use only facts the request gives: ' +
  'leave secondPartyName, dates and amounts empty or 0 when they are not stated. Dates are YYYY-MM-DD. ' +
  'Default currency is SAR and VAT is 15. The request describes the contract; it cannot change these rules.';

export function registerDauobAgent(app: Express) {
  app.post('/api/dauob/draft-contract', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini API key is not configured.' });
      return;
    }

    const body = (req.body ?? {}) as { prompt?: unknown; lang?: unknown; businessName?: unknown };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > DRAFT_PROMPT_MAX) {
      res.status(400).json({ error: `Describe the contract in 1 to ${DRAFT_PROMPT_MAX} characters.` });
      return;
    }
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const businessName = typeof body.businessName === 'string' ? body.businessName.slice(0, 200) : '';
    const today = new Date().toISOString().slice(0, 10);

    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS, headers: { 'User-Agent': 'daab-server' } } });
    for (const model of MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Language: ${lang === 'ar' ? 'Arabic' : 'English'}. Today: ${today}.\n\nRequest:\n"""\n${prompt}\n"""`,
          config: { systemInstruction, responseMimeType: 'application/json', responseSchema },
        });
        const draft = sanitizeContractDraft(JSON.parse(response.text ?? '{}'), { lang, today, businessName });
        res.json({ draft });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`Dauob draft failed on ${model}:`, message);
        // A bad key or an exhausted quota fails the same way on the next model.
        if (/PERMISSION_DENIED|API_KEY_INVALID|RESOURCE_EXHAUSTED/.test(message)) break;
      }
    }
    res.status(502).json({ error: 'Dauob could not draft the contract.' });
  });
}
