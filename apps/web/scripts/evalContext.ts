// Long, choppy conversations as the owner really types them, against the real model: does Dauob keep
// the thread and end with the right card? Prints every turn. Run from apps/web: npx tsx scripts/evalContext.ts
import 'dotenv/config';
import express from 'express';
import { registerDauobAgent } from '../dauobAgent';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../src/fixtures/demo/businessDemo';
import { askDauob, type ChatTurn } from '../src/services/dauobChat';

const TALKS = [
  ['سو لي فاتورة', 'شركة رواد', 'إدارة ليلة زواج', '5000', 'اييييه ضيف الضريبة', 'ذلحين'],
  ['ابغى فاتوره لمؤسسة النخبة', 'تصوير', 'بـ 3 الاف', 'بدون ضريبة', 'نسيت؟؟', 'بعد اسبوع'],
];

const now = new Date();
const data = { tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) };
const app = express();
app.use(express.json({ limit: '1mb' }));
registerDauobAgent(app);
console.warn = () => {};
const server = app.listen(0, '127.0.0.1', async () => {
  const { port } = server.address() as { port: number };
  for (const talk of TALKS) {
    const history: ChatTurn[] = [];
    let card = false;
    console.log('\n---');
    for (const q of talk) {
      const r = await askDauob(q, history, data, { lang: 'ar', rules: { maxDiscount: 10, remindInvoices: true }, endpoint: `http://127.0.0.1:${port}/api/dauob/chat` });
      console.log(`> ${q}\n  ${r?.reply ?? 'NO ANSWER'}`);
      for (const a of r?.actions ?? []) console.log(`  [CARD] ${JSON.stringify(a)}`);
      card ||= Boolean(r?.actions?.some((a) => a.type === 'createInvoice'));
      const note = r?.actions?.length ? `\n[app: card ${JSON.stringify(r.actions[0]).slice(0, 300)} status pending]` : '';
      history.push({ role: 'user', text: q }, { role: 'model', text: `${r?.reply ?? ''}${note}` });
      await new Promise((resolve) => setTimeout(resolve, 7000));
    }
    console.log(card ? 'PASS  ended with the invoice card' : 'FAIL  no invoice card');
    if (!card) process.exitCode = 1;
  }
  server.close();
});
