import type { Contract, ContractType } from '../types/business';

export interface DauobContractDraftResult {
  draft: Omit<Contract, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>;
  isMock: boolean;
  notice?: string;
}

/** Dauob (nav item, «اسأل دؤوب», the Dauob screen) is on in dev, and in production when VITE_ENABLE_AGENT=true. */
export const isDauobEnabled =
  import.meta.env.VITE_ENABLE_AGENT !== undefined ? import.meta.env.VITE_ENABLE_AGENT === 'true' : import.meta.env.DEV;

const DAUOB_ENDPOINT =(import.meta as any).env?.VITE_DAUOB_ENDPOINT?.trim?.() || '';

export async function organizeContractWithDauob(
  prompt: string,
  lang: 'en' | 'ar'
): Promise<DauobContractDraftResult> {
  const text = prompt.trim();
  if (!text) {
    throw new Error(lang === 'ar' ? 'يرجى إدخال وصف الاتفاقية.' : 'Please enter a contract description.');
  }

  if (DAUOB_ENDPOINT) {
    const res = await fetch(DAUOB_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text, lang }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Dauob endpoint failed (${res.status})`);
    }
    const payload = await res.json();
    return { draft: { ...payload.draft, status: 'draft' }, isMock: false };
  }

  // Frontend mock when VITE_DAUOB_ENDPOINT is not configured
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

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  return {
    isMock: true,
    notice:
      lang === 'ar'
        ? 'بيانات تجريبية (وضع العرض) — لم يتم الاتصال بخادم دؤوب الفعلي'
        : 'Demo data — frontend mock (no Dauob backend endpoint configured)',
    draft: {
      title: text.length > 60 ? `${text.slice(0, 57)}...` : text,
      contractType: detectedType,
      description: text,
      scopeOfWork:
        lang === 'ar'
          ? `نطاق العمل المستخلص من وصفك: ${text}`
          : `Scope structured from your brief: ${text}`,
      status: 'draft',
      firstParty: { name: 'Daab Technologies Ltd.', role: 'vendor', taxId: '300123456700003' },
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
          responsibleParty: 'Daab Technologies Ltd.',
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
