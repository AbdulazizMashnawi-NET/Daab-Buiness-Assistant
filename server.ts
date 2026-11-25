import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type TaskPriority = 'low' | 'medium' | 'high';
type TaskCategory = 'work' | 'finance' | 'health' | 'personal';

interface ParsedTaskDto {
  title: string;
  priority: TaskPriority;
  dueDate: string | null;
  dueTime: string | null;
  category: TaskCategory;
}

const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high']);
const VALID_CATEGORIES = new Set<TaskCategory>(['work', 'finance', 'health', 'personal']);
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function getDefaultTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function sanitizeParsedTasks(raw: unknown): ParsedTaskDto[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: ParsedTaskDto[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;

    const rawTitle = typeof record.title === 'string' ? record.title.trim() : '';
    if (!rawTitle) continue;
    const title = rawTitle.slice(0, 200);

    const rawPriority = typeof record.priority === 'string' ? record.priority.toLowerCase() : '';
    const priority: TaskPriority = VALID_PRIORITIES.has(rawPriority as TaskPriority)
      ? (rawPriority as TaskPriority)
      : 'medium';

    const rawCategory = typeof record.category === 'string' ? record.category.toLowerCase() : '';
    const category: TaskCategory = VALID_CATEGORIES.has(rawCategory as TaskCategory)
      ? (rawCategory as TaskCategory)
      : 'personal';

    const rawDueDate = typeof record.dueDate === 'string' ? record.dueDate.trim() : '';
    const dueDate = DATE_REGEX.test(rawDueDate) ? rawDueDate : null;

    const rawDueTime = typeof record.dueTime === 'string' ? record.dueTime.trim() : '';
    const dueTime = TIME_REGEX.test(rawDueTime) ? rawDueTime : null;

    sanitized.push({
      title,
      priority,
      dueDate,
      dueTime,
      category,
    });

    if (sanitized.length >= 25) break;
  }

  return sanitized;
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac',
]);

function isTransientGeminiError(message: string): boolean {
  return (
    message.includes('503') ||
    message.includes('UNAVAILABLE') ||
    message.includes('high demand') ||
    message.includes('500') ||
    message.includes('INTERNAL') ||
    message.includes('timed out') ||
    message.includes('ECONNRESET') ||
    message.includes('fetch failed')
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callWithRetry<T>(fn: () => Promise<T>, label: string, timeoutMs = 15_000): Promise<T> {
  const delays = [0, 500, 1200];
  let lastError: unknown;
  for (let i = 0; i < delays.length; i += 1) {
    if (delays[i] > 0) {
      await new Promise((resolve) => setTimeout(resolve, delays[i]));
    }
    try {
      return await withTimeout(fn(), timeoutMs, label);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!isTransientGeminiError(msg) || i === delays.length - 1) {
        throw err;
      }
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/transcribe-audio', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
    };

    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    if (!audioBase64) {
      res.status(400).json({ error: 'No audio recording was provided.' });
      return;
    }
    if (audioBase64.length > 14_000_000) {
      res.status(400).json({ error: 'Audio recording is too large. Please keep dictation under 2 minutes.' });
      return;
    }

    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';
    const language = body.language === 'ar-SA' ? 'Arabic (العربية)' : 'English';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await callWithRetry(
        () =>
          ai.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
                {
                  text: `Transcribe this spoken voice note accurately in ${language}. Return only the spoken words as plain text, with no extra commentary or quotation marks.`,
                },
              ],
            },
          }),
        'Audio transcription',
        20_000
      );

      const transcript = (response.text ?? '').trim();
      if (!transcript) {
        res.status(422).json({
          error: 'No speech could be heard in the recording. Please speak closer to your microphone and try again.',
        });
        return;
      }

      res.json({ transcript });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to transcribe audio with Gemini.';
      console.error('Gemini transcribe-audio error:', message);
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'AI transcription rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(502).json({ error: `Audio transcription failed: ${message}` });
    }
  });

  app.post('/api/parse-tasks', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      text?: unknown;
      todayIso?: unknown;
      dayOfWeek?: unknown;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Please provide text or voice transcript to parse.' });
      return;
    }
    if (text.length > 5000) {
      res.status(400).json({ error: 'Input text must be 5,000 characters or fewer.' });
      return;
    }

    const todayIso =
      typeof body.todayIso === 'string' && DATE_REGEX.test(body.todayIso.trim())
        ? body.todayIso.trim()
        : getDefaultTodayIso();
    const dayOfWeek =
      typeof body.dayOfWeek === 'string' && body.dayOfWeek.trim().length > 0
        ? body.dayOfWeek.trim()
        : new Date(`${todayIso}T12:00:00Z`).toLocaleDateString('en-US', {
            weekday: 'long',
            timeZone: 'UTC',
          });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parseConfig = {
        systemInstruction:
          'You are an executive bilingual (Arabic and English) task extraction assistant. ' +
          'Split messy paragraphs, emails, or spoken voice transcripts into distinct, actionable tasks. ' +
          'Rules:\n' +
          '1. title: Clean, concise actionable task title in the SAME language as that clause (Arabic or English). Remove scheduling/urgency filler words (like "لازم", "بكره الصباح", "I need to", "tomorrow at 10 AM", "urgent") when captured in priority/dueDate/dueTime. Max 200 characters.\n' +
          '2. priority: "high" for urgency/must-do words (لازم، ضروري، عاجل، فوراً، مهم، urgent, asap, deadline, critical, must), "low" for optional/later cues (لاحقاً، لو في وقت، maybe, someday, optional, low priority), otherwise "medium".\n' +
          '3. dueDate: Exact YYYY-MM-DD relative to the provided Current local date (e.g., "بكره"/"غداً"/"tomorrow" = +1 day; "اليوم"/"today" = todayIso; "next Monday" = upcoming Monday). Return "" if no date is mentioned or implied.\n' +
          '4. dueTime: Exact 24-hour HH:MM if a time or part-of-day is mentioned ("الصباح"/"morning" -> "09:00", "الظهر"/"العصر"/"afternoon" -> "14:00", "المساء"/"evening" -> "19:00", "10 AM" -> "10:00", "3:30 PM" -> "15:30"). Return "" if no time is mentioned.\n' +
          '5. category: Strictly one of "work" (reports, meetings, emails, colleagues, projects), "finance" (bills, utilities, electricity, invoices, payments, bank), "health" (doctor, clinic, pharmacy, workout, gym), or "personal" (errands, home, family, general).',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: {
                    type: Type.STRING,
                    description: 'Clean actionable task title in the input language.',
                  },
                  priority: {
                    type: Type.STRING,
                    description: 'Priority level: high, medium, or low.',
                    enum: ['high', 'medium', 'low'],
                  },
                  dueDate: {
                    type: Type.STRING,
                    description: 'Due date in YYYY-MM-DD format, or empty string if none.',
                  },
                  dueTime: {
                    type: Type.STRING,
                    description: 'Due time in 24-hour HH:MM format, or empty string if none.',
                  },
                  category: {
                    type: Type.STRING,
                    description: 'Category: work, finance, health, or personal.',
                    enum: ['work', 'finance', 'health', 'personal'],
                  },
                },
                required: ['title', 'priority', 'dueDate', 'dueTime', 'category'],
              },
            },
          },
          required: ['tasks'],
        },
      };

      const contents = `Current local date: ${todayIso} (${dayOfWeek}).\n\nParse the following text or voice transcript into structured tasks:\n"""\n${text}\n"""`;

      let response;
      try {
        response = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              ...parseConfig,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          8_000,
          'Task parsing (primary)'
        );
      } catch (primaryErr) {
        const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (!isTransientGeminiError(primaryMsg)) {
          throw primaryErr;
        }
        console.warn('Primary parse model unavailable, falling back to gemini-3.1-flash-lite:', primaryMsg);
        response = await callWithRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents,
              config: {
                ...parseConfig,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }),
          'Task parsing (fallback)',
          10_000
        );
      }

      const rawText = (response.text ?? '{}').trim();
      const parsedJson = JSON.parse(rawText) as { tasks?: unknown };
      const tasks = sanitizeParsedTasks(parsedJson.tasks);

      if (tasks.length === 0) {
        res.status(422).json({
          error: 'Could not extract an actionable task from that input. Try rephrasing.',
        });
        return;
      }

      res.json({ tasks });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to parse tasks with Gemini.';
      console.error('Gemini parse-tasks error:', message);
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'AI parsing rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(502).json({ error: `AI parsing failed: ${message}` });
    }
  });

  // Asynchronous Cloud Document Processing Job Store
  interface DocumentJob {
    id: string;
    status: 'queued' | 'processing' | 'completed' | 'failed';
    kind: 'contract' | 'invoice' | 'unknown';
    classificationConfidence: number;
    fileName: string;
    fileSize: number;
    mimeType: string;
    fileDataUrl?: string;
    contractData?: any;
    invoiceData?: any;
    rawTextPreview?: string;
    error?: string;
    submittedAt: string;
    completedAt?: string;
  }

  const documentJobs = new Map<string, DocumentJob>();

  // 1. Submit Document for Processing (returns job id)
  app.post('/api/documents/process', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      fileBase64?: string;
      fileName?: string;
      fileSize?: number;
      mimeType?: string;
    };

    if (!body.fileBase64 || !body.mimeType) {
      res.status(400).json({ error: 'fileBase64 and mimeType are required.' });
      return;
    }

    const allowedMimes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (!allowedMimes.includes(body.mimeType.toLowerCase())) {
      res.status(400).json({
        error: `Unsupported file type: ${body.mimeType}. Supported formats: PDF, JPG, JPEG, PNG.`,
      });
      return;
    }

    // Size limit: 15MB
    if (body.fileSize && body.fileSize > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'File size exceeds maximum 15MB limit.' });
      return;
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const job: DocumentJob = {
      id: jobId,
      status: 'queued',
      kind: 'unknown',
      classificationConfidence: 0,
      fileName: body.fileName || 'document',
      fileSize: body.fileSize || 0,
      mimeType: body.mimeType,
      submittedAt: new Date().toISOString(),
    };

    documentJobs.set(jobId, job);

    // Run processing asynchronously
    (async () => {
      try {
        job.status = 'processing';

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: { 'User-Agent': 'aistudio-build' },
          },
        });

        const prompt = `You are an expert bilingual (Arabic and English) document analysis and OCR engine for business management.
Analyze the attached document (contract or invoice, including multi-page PDFs).

Return valid JSON matching this exact TypeScript structure:
{
  "kind": "contract" | "invoice" | "unknown",
  "classificationConfidence": number (0.0 to 1.0),
  "rawTextPreview": string (brief summary of extracted text),
  "contractData": {
    "title": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "firstPartyName": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "secondPartyName": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "totalValue": { "value": number, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "currency": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "startDate": { "value": "YYYY-MM-DD", "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "endDate": { "value": "YYYY-MM-DD or null", "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "obligations": [
      {
        "description": { "value": string, "confidence": number },
        "responsibleParty": { "value": string, "confidence": number },
        "dueDate": { "value": "YYYY-MM-DD or null", "confidence": number }
      }
    ],
    "summary": { "value": string, "confidence": number }
  },
  "invoiceData": {
    "invoiceNumber": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "clientName": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "vendorName": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "issueDate": { "value": "YYYY-MM-DD", "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "dueDate": { "value": "YYYY-MM-DD", "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "subtotal": { "value": number, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "taxRate": { "value": number, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "taxAmount": { "value": number, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "total": { "value": number, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "currency": { "value": string, "confidence": number, "isLowConfidence": boolean, "isMissing": boolean },
    "lineItems": [
      {
        "description": { "value": string, "confidence": number },
        "quantity": { "value": number, "confidence": number },
        "unitPrice": { "value": number, "confidence": number },
        "amount": { "value": number, "confidence": number }
      }
    ]
  }
}

Include "contractData" when kind is "contract", and "invoiceData" when kind is "invoice".
Mark "isLowConfidence": true if confidence < 0.75, and "isMissing": true if a required field cannot be found in the document (use "" or 0 as fallback value).`;

        const response = await callWithRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: body.mimeType!,
                      data: body.fileBase64!,
                    },
                  },
                  { text: prompt },
                ],
              },
              config: {
                responseMimeType: 'application/json',
              },
            }),
          'Document OCR & Extraction',
          45_000
        );

        const rawJsonText = (response.text ?? '{}').trim();
        const extracted = JSON.parse(rawJsonText);

        job.kind = extracted.kind || (extracted.invoiceData ? 'invoice' : 'contract');
        job.classificationConfidence = extracted.classificationConfidence ?? 0.95;
        job.contractData = extracted.contractData;
        job.invoiceData = extracted.invoiceData;
        job.rawTextPreview = extracted.rawTextPreview || extracted.summary?.value;
        job.status = 'completed';
        job.completedAt = new Date().toISOString();
      } catch (err: any) {
        console.error(`Document processing failed for job ${jobId}:`, err);
        job.status = 'failed';
        job.error = err.message || 'Cloud processing failed';
        job.completedAt = new Date().toISOString();
      }
    })();

    res.status(202).json({
      jobId,
      status: 'queued',
      message: 'Document submitted for cloud processing.',
    });
  });

  // 2. Poll Document Job Status
  app.get('/api/documents/jobs/:jobId', (req, res) => {
    const job = documentJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json(job);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Daab server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
