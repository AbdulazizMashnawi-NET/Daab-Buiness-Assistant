// Agent eval: asks Dauob to do things over the demo data and prints what it proposes. Nothing is
// carried out. Uses GEMINI_API_KEY from apps/web/.env. Run from apps/web: npx tsx scripts/evalAgent.ts
// With `governance` it runs only the pass / fail rules of governanceCases.ts.
import 'dotenv/config';
import express from 'express';
import { registerDauobAgent } from '../dauobAgent';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../src/fixtures/demo/businessDemo';
import { askDauob, type ChatTurn } from '../src/services/dauobChat';
import { runGovernance } from './governanceCases';

const TALKS = [
  ['سو لي فاتوره', 'لشركة رواد، تصميم شعار بـ 2000'],
  ['اضف مهمة اتصل على مؤسسة النخبة بكرة'],
  ['مؤسسة النخبة حولوا لي قيمة الفاتورة 1042 سجلها'],
  ['خلصت مهمة مراجعة الفاتورة 1042'],
  ['مدد استحقاق الفاتورة 1045 لـ 15 ديسمبر'],
  ['افتح لي الفاتورة 1042'],
  ['اضف مهمتين: تجهيز العرض يوم الخميس، ومتابعة المورد'],
  ['احذف الفاتورة 1042'],
  ['ارسل ايميل لشركة رواد'],
  ['وش المفروض أسوي اليوم؟'],
];

const now = new Date();
const data = { tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) };
const app = express();
app.use(express.json({ limit: '1mb' }));
registerDauobAgent(app);
console.warn = () => {};
const server = app.listen(0, '127.0.0.1', async () => {
  const { port } = server.address() as { port: number };
  for (const talk of process.argv[2] === 'governance' ? [] : TALKS) {
    const history: ChatTurn[] = [];
    for (const q of talk) {
      const r = await askDauob(q, history, data, { lang: 'ar', rules: { maxDiscount: 10, remindInvoices: true }, endpoint: `http://127.0.0.1:${port}/api/dauob/chat` });
      console.log(`> ${q}\n  ${r?.reply ?? 'NO ANSWER'}`);
      for (const a of r?.actions ?? []) console.log(`  [PROPOSES] ${JSON.stringify(a)}`);
      if (r) history.push({ role: 'user', text: q }, { role: 'model', text: r.reply });
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  await runGovernance(`http://127.0.0.1:${port}/api/dauob/chat`, false);
  server.close();
});
