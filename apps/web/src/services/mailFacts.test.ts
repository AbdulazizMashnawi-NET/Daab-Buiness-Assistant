import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyInvoiceForm, formTotals, invoiceFormForMail, invoiceFromForm } from '../screens/invoices/invoiceFormModel';
import { sanitizeContractDraft, withMailTerms, withSenderParty } from './dauobDraftShape';
import { mailFacts, mailTerms } from './mailFacts';

const mail = (text: string, subject = 'شراء منتجات') => ({ from: { name: 'A A', email: 'a@client.example' }, date: '', subject, text, cut: false });

test('a mail with no number or figure yields only what it asks', () => {
  assert.deepEqual(mailFacts(mail('السلام عليكم حاب اقول لك انك اسطوره وابغى اشتري منك الخدمه ذيك')), { want: 'ابغى اشتري منك الخدمه ذيك' });
});

test('phone, amount, duration and date are read as written, Arabic digits included', () => {
  const facts = mailFacts(mail('نحتاج تصميم متجر. الميزانية ٤٬٥٠٠ ريال لمدة ٣ أشهر ونبدأ 10 ديسمبر.\nجوالي ٠٥٥ ١٢٣ ٤٥٦٧'));
  assert.deepEqual(facts, { phone: '0551234567', want: 'نحتاج تصميم متجر', amount: 4500, duration: { value: 3, unit: 'month', text: '3 أشهر' }, date: '10 ديسمبر' });
  const en = mailFacts(mail('We need a website for 2 weeks, budget SAR 1,200.50. Call +966 55 123 4567', 'Website'));
  assert.deepEqual([en.phone, en.amount, en.duration?.value, en.duration?.unit], ['+966551234567', 1200.5, 2, 'week']);
  assert.equal(mailFacts(mail('00966551234567')).phone, '+966551234567');
  assert.deepEqual(mailFacts(mail('العقد لمدة شهرين')).duration, { value: 2, unit: 'month', text: 'شهرين' });
});

test('nothing is guessed: other numbers, several amounts, spelled thousands and quoted mail are left out', () => {
  assert.equal(mailFacts(mail('IBAN SA03 8000 0000 6080 1016 7519 طلب 2026-12-05')).phone, undefined);
  assert.equal(mailFacts(mail('رقم الطلب 105512345678')).phone, undefined);
  assert.equal(mailFacts(mail('باقة 500 ريال أو 900 ريال')).amount, undefined);
  assert.equal(mailFacts(mail('السعر ألف و500 ريال')).amount, undefined);
  assert.equal(mailFacts(mail('عندي 5 طلبات')).amount, undefined);
  assert.deepEqual(mailFacts(mail('تمام\n> جوالي 0551234567 والمبلغ 900 ريال', 'رد')), {});
});

test('what goes on to the model has no address, phone or link, even from the name and subject', () => {
  const shown = { ...mail('ابي موقع مثل https://x.example وكلمني على 0551234567 او b@c.example', 'تواصل 0559999999'), from: { name: 'x@y.example', email: 'a@client.example' } };
  assert.doesNotMatch(JSON.stringify(mailTerms(shown, mailFacts(shown), 'طلب')), /@|055|https/);
});

test('a draft from a mail keeps no figure or date the mail did not name', () => {
  const drafted = sanitizeContractDraft(
    { title: 'عقد', financialTerms: { totalValue: 60000, paymentSchedule: 'نصفين' }, duration: { value: 1, unit: 'year' }, payments: [{ name: 'دفعة', percent: 100, due: 'start' }], obligations: [{ description: 'تسليم', party: 'second', dueDate: '2027-01-01' }] },
    { lang: 'ar', today: '2026-12-06', businessName: 'دأب' },
  );
  const bare = withMailTerms(drafted, { name: 'A A', title: 'ت', request: 'ط' }, false);
  assert.equal(bare.financialTerms.totalValue, 0);
  assert.equal(bare.financialTerms.paymentSchedule, '');
  assert.equal(bare.endDate, null);
  assert.deepEqual(bare.obligations, [{ id: 'dob_1', description: 'تسليم', responsibleParty: 'A A', completed: false }]);
  const named = withSenderParty(withMailTerms(drafted, { name: 'A A', title: 'ت', request: 'ط', amount: 900, duration: { value: 1, unit: 'month' } }, true), { name: 'A A', email: 'a@client.example', phone: '0551234567' });
  assert.deepEqual([named.financialTerms.totalValue, named.endDate, named.title, named.clauses.length], [900, '2027-01-06', 'ت', 0]);
  assert.deepEqual([named.secondParty.email, named.secondParty.phone], ['a@client.example', '0551234567']);
});

test('an invoice from a mail keeps its phone, and prices the named amount as a contract does, before VAT', () => {
  const base = emptyInvoiceForm('2026-12-06', { name: 'دأب', role: 'vendor' }, '#1001');
  const form = invoiceFormForMail(base, { client: { name: 'A A', email: 'a@client.example', phone: '0551234567' }, description: 'موقع', amount: 1150 });
  assert.equal(formTotals(form).subtotal, 1150);
  assert.equal(invoiceFromForm(form, 'draft').client.phone, '0551234567');
  assert.equal(invoiceFromForm(invoiceFormForMail(base, { client: { name: 'A A', email: '' }, description: 'موقع' }), 'draft').total, 0);
});
