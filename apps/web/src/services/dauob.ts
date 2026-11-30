import type { ContractType } from '../types/business';
import { apiFetch, refusalMessage } from './apiFetch';
import { applyDraftPatch, draftForEditing, DRAFT_PROMPT_MAX, endOfTerm, placeholderParty, type DauobDraft, type DraftRole } from './dauobDraftShape';

export interface DauobContractDraftResult {
  draft: DauobDraft;
  isMock: boolean;
  notice?: string;
}

/** Dauob (nav item, «اسأل دؤوب», the Dauob screen) is on in dev, and in production when VITE_ENABLE_AGENT=true. */
export const isDauobEnabled =
  import.meta.env.VITE_ENABLE_AGENT !== undefined ? import.meta.env.VITE_ENABLE_AGENT === 'true' : import.meta.env.DEV;

/** The app's own server (Gemini, temporary) unless VITE_DAUOB_ENDPOINT points elsewhere. */
const DAUOB_ENDPOINT = (import.meta as any).env?.VITE_DAUOB_ENDPOINT?.trim?.() || '/api/dauob/draft-contract';

export async function organizeContractWithDauob(
  prompt: string,
  lang: 'en' | 'ar',
  options: { useAi: boolean; businessName: string; role?: DraftRole }
): Promise<DauobContractDraftResult> {
  const text = prompt.trim().slice(0, DRAFT_PROMPT_MAX);
  if (!text) {
    throw new Error(lang === 'ar' ? 'يرجى إدخال وصف الاتفاقية.' : 'Please enter a contract description.');
  }

  const today = new Date().toLocaleDateString('en-CA');

  if (options.useAi) {
    // Offline, signed out (401), no route (404) or no API key (503): fall through to the sample draft, which says so.
    const res = await apiFetch(DAUOB_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text, lang, businessName: options.businessName, todayIso: today, role: options.role }),
    }).catch(() => null);
    if (res?.ok) {
      const payload = await res.json();
      return { draft: { ...payload.draft, status: 'draft' }, isMock: false };
    }
    if (res && res.status !== 401 && res.status !== 404 && res.status !== 503) {
      const err = await res.json().catch(() => ({}));
      throw new Error(refusalMessage(res.status) || err.error || `Dauob endpoint failed (${res.status})`);
    }
  }

  const firstName = options.businessName.trim() || placeholderParty(lang, 'first');

  // Sample draft: no consent, or the agent is not available.
  await new Promise((r) => window.setTimeout(r, 600));

  const amountMatch = text.match(/(\d[\d,]*)\s*(SAR|USD|EUR|ريال|دولار)?/i);
  const parsedAmount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 60000;
  const parsedCurrency = amountMatch?.[2]?.toUpperCase() === 'USD' ? 'USD' : 'SAR';
  const isNda = /nda|سري|عدم إفصاح/i.test(text);
  const isConsulting = /consult|استشار/i.test(text);
  const isSupply = /supply|توريد|شراء/i.test(text);
  const detectedType: ContractType = isNda
    ? 'nda'
    : isConsulting
    ? 'consulting'
    : isSupply
    ? 'supply'
    : 'service';

  const nextYear = endOfTerm(today, 1, 'year') as string;

  return {
    isMock: true,
    notice:
      lang === 'ar'
        ? 'مسودة تجريبية: لم يُستخدم الذكاء الاصطناعي'
        : 'Sample draft: no AI was used',
    draft: {
      title: text.length > 60 ? `${text.slice(0, 57)}...` : text,
      contractType: detectedType,
      description: text,
      scopeOfWork:
        lang === 'ar'
          ? `نطاق العمل المستخلص من وصفك: ${text}`
          : `Scope structured from your brief: ${text}`,
      status: 'draft',
      firstParty: { name: firstName, role: 'vendor' },
      secondParty: {
        name: lang === 'ar' ? 'العميل (يرجى المراجعة)' : 'Client Party (Please Review)',
        role: 'client',
      },
      financialTerms: {
        totalValue: parsedAmount,
        currency: parsedCurrency,
        vatRate: 15,
        paymentSchedule: '50% upfront, 50% upon delivery',
      },
      startDate: today,
      endDate: nextYear,
      obligations: [
        {
          id: `dob_1`,
          description:
            lang === 'ar' ? 'تسليم المخرجات المتفق عليها وفق الجدول الزمني' : 'Deliver agreed milestones per schedule',
          responsibleParty: firstName,
          dueDate: nextYear,
          completed: false,
        },
        {
          id: `dob_2`,
          description:
            lang === 'ar' ? 'سداد المستحقات المالية خلال 30 يوماً' : 'Settle milestone invoices within 30 days',
          responsibleParty: lang === 'ar' ? 'العميل' : 'Client Party',
          completed: false,
        },
      ],
      clauses: [
        {
          id: `dcl_1`,
          title: lang === 'ar' ? 'السرية وحماية البيانات' : 'Confidentiality & Data Protection',
          content:
            lang === 'ar'
              ? 'تبقى كافة المعلومات التجارية والتقنية سرية طوال مدة العقد.'
              : 'All business and technical information remains confidential throughout the term.',
          clauseType: 'confidentiality',
        },
        {
          id: `dcl_2`,
          title: lang === 'ar' ? 'شروط الدفع والضرائب' : 'Payment & VAT Terms',
          content:
            lang === 'ar'
              ? 'تخضع كافة المبالغ لضريبة القيمة المضافة النظامية (15%).'
              : 'All fees are subject to applicable 15% VAT.',
          clauseType: 'payment',
        },
      ],
      attachments: [],
      relatedInvoiceIds: [],
    },
  };
}

/** Asks for the changes and applies them to this draft; throws when nothing could be changed. */
export async function editContractWithDauob(draft: DauobDraft, change: string) {
  const res = await apiFetch('/api/dauob/edit-contract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft: draftForEditing(draft), change, todayIso: new Date().toLocaleDateString('en-CA') }),
  });
  if (!res.ok) throw new Error(`Dauob edit failed (${res.status})`);
  const result = applyDraftPatch(draft, (await res.json()).patch, change);
  if (!result.changed.length) throw new Error('Nothing changed.');
  return result;
}
