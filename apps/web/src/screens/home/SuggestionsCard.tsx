// «اقتراحات دؤوب» on Home (Figma «01»): one suggestion at a time, up to three. Each says what happened,
// why it matters and offers one step; anything prepared is a draft that waits for the owner.
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { OutboundSend } from '../../hooks/useOutboundSend';
import type { Invoice } from '../../types/business';
import { IconDauob } from '../../ui';
import { formatDayMonth, formatMoney, plainMoneyText } from '../../utils/format';
import { dismissSuggestion, postponeSuggestion, restoreSuggestion, type Suggestion, type SuggestionMemory } from './suggestionsModel';

export interface SuggestionActions {
  onOpenInvoice: (id: string) => void;
  onOpenContract: (id: string) => void;
  onRenewContract: (id: string) => void;
  onInvoiceContract: (id: string) => void;
  onOpenNotifications: () => void;
  onNewContract: () => void;
}

interface Props extends SuggestionActions {
  /** Already limited to what should show. */
  suggestions: Suggestion[];
  memory: SuggestionMemory;
  onMemory: (next: SuggestionMemory) => void;
  invoices: Invoice[];
  send: OutboundSend;
}

const base = 'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center rounded-pill font-body text-[15px] font-medium';
const primary = `${base} flex-1 whitespace-nowrap bg-sidebar px-[var(--space-5)] text-on-dark max-[599px]:px-[var(--space-3)] hover:bg-[color-mix(in_srgb,var(--sidebar)_85%,var(--on-dark))]`;
const outline = `${base} border border-on-brand px-[var(--space-5)] max-[599px]:px-[var(--space-4)] hover:bg-[color-mix(in_srgb,var(--on-brand)_8%,transparent)]`;
const quiet = `${base} px-[var(--space-3)] hover:bg-[color-mix(in_srgb,var(--on-brand)_8%,transparent)]`;

export function SuggestionsCard({ suggestions, memory, onMemory, invoices, send, ...actions }: Props) {
  const { t, lang } = useLanguage();
  const S = t.dashboard.suggestions;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const current = suggestions[0];
  const money = (amount: number, currency: string) => formatMoney(amount, currency, lang, t.dashboard.currency);

  // A message is drafted only for a client the owner may message.
  const draft = current?.kind === 'overdueInvoice' && current.reach === 'message' ? S.draft(current.invoiceNumber, money(current.amount, current.currency), formatDayMonth(current.dueDate, lang)) : '';

  const text = (s: Suggestion) => {
    switch (s.kind) {
      case 'overdueInvoice':
        return s.reach === 'message' ? S.reminder(s.invoiceNumber, s.client, s.days) : S.late(s.invoiceNumber, s.client, s.days, s.reach);
      case 'contractEnding':
        return S.ending(s.title, s.party, s.days, formatDayMonth(s.endDate, lang));
      case 'clientWaiting':
        return S.waiting(s.contact, s.days);
      case 'pendingDraft':
        return S.draftContract(s.title, s.party);
      case 'noInvoice':
        return S.noInvoice(s.title, s.party, money(s.amount, s.currency));
      case 'firstTemplate':
        return S.firstTemplate;
    }
  };

  const approve = async () => {
    if (current?.kind !== 'overdueInvoice') return;
    const invoice = invoices.find((i) => i.id === current.invoiceId);
    if (current.clientEmail && invoice) {
      // Records the reminder and opens it in the user's own mail app; nothing is sent from Daab. The
      // recorded reminder takes the suggestion away, and undoing it brings the suggestion back.
      send.approveReminder(invoice, { subject: S.emailSubject(current.invoiceNumber), body: draft }, () => onMemory(restoreSuggestion(memory, current.key)));
      return;
    }
    try {
      await navigator.clipboard.writeText(plainMoneyText(draft));
      setCopiedId(current.invoiceId);
    } catch {
      setCopiedId(null);
    }
  };

  const step = (s: Suggestion): { label: string; run: () => void } => {
    switch (s.kind) {
      case 'overdueInvoice':
        if (s.reach === 'call' && s.clientPhone) return { label: S.steps.call, run: () => { window.location.href = `tel:${s.clientPhone!.replace(/[^+\d]/g, '')}`; } };
        if (s.reach !== 'message') return { label: S.steps.open, run: () => actions.onOpenInvoice(s.invoiceId) };
        return { label: s.clientEmail ? S.approveSend : copiedId === s.invoiceId ? S.copied : S.copy, run: () => void approve() };
      case 'contractEnding':
        return { label: S.steps.renew, run: () => actions.onRenewContract(s.contractId) };
      case 'clientWaiting':
        return { label: S.steps.conversation, run: actions.onOpenNotifications };
      case 'pendingDraft':
        return { label: S.steps.review, run: () => actions.onOpenContract(s.contractId) };
      case 'noInvoice':
        return { label: S.steps.invoice, run: () => actions.onInvoiceContract(s.contractId) };
      case 'firstTemplate':
        return { label: S.steps.template, run: actions.onNewContract };
    }
  };

  return (
    <section aria-labelledby="home-suggestions-title" className={`flex min-w-0 flex-col gap-[var(--space-4)] rounded-card bg-brand p-[var(--space-6)] text-on-brand xl:w-[400px] xl:shrink-0 ${current ? 'daab-breathe-ring' : ''}`}>
      <div className="flex items-center justify-between gap-[var(--space-3)]">
        <h2 id="home-suggestions-title" className="flex items-center gap-[10px] font-display text-[20px] font-semibold">
          <IconDauob />
          {S.title}
        </h2>
        {current && current.kind !== 'firstTemplate' && (
          <span className="rounded-pill bg-[color-mix(in_srgb,var(--on-brand)_12%,transparent)] px-[10px] py-[var(--space-1)] font-body text-[12px] font-medium">
            {S.counter(1, suggestions.length)}
          </span>
        )}
      </div>

      {current ? (
        <>
          <p className="font-body text-[15px] font-medium leading-[1.65]" dir="auto">{text(current)}</p>
          {draft ? (
            <div className="flex flex-1 flex-col gap-[6px] rounded-[16px] bg-[color-mix(in_srgb,var(--on-brand)_8%,transparent)] p-[var(--space-4)]">
              <p className="font-body text-[12px] font-medium">{S.draftLabel}</p>
              <p className="font-body text-[14px] leading-[1.7]">{draft}</p>
            </div>
          ) : (
            <div className="flex-1" />
          )}
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <button type="button" onClick={step(current).run} className={primary}>{step(current).label}</button>
            {draft && current.kind === 'overdueInvoice' && (
              <button type="button" onClick={() => actions.onOpenInvoice(current.invoiceId)} className={outline}>{S.edit}</button>
            )}
            {/* Beside «عدّل» the two quiet choices take their own row (Figma «01»). */}
            <div className={draft ? 'flex w-full flex-wrap gap-[var(--space-2)]' : 'contents'}>
              <button type="button" onClick={() => onMemory(postponeSuggestion(memory, current.key, new Date()))} className={quiet}>{S.later}</button>
              <button type="button" onClick={() => onMemory(dismissSuggestion(memory, current.key))} className={quiet}>{S.dismiss}</button>
            </div>
          </div>
          <p role="status" className="sr-only">{copiedId ? S.copied : ''}</p>
        </>
      ) : (
        <p className="font-body text-[15px] leading-[1.65]">{S.empty}</p>
      )}
    </section>
  );
}
