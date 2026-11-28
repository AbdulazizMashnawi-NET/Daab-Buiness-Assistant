// Chat eval: asks Dauob's real route sample questions over the demo data, running the tools as the
// browser does. Uses GEMINI_API_KEY from apps/web/.env. Run from apps/web: npx tsx scripts/evalChat.ts ["question"...]
import 'dotenv/config';
import express from 'express';
import { registerDauobAgent } from '../dauobAgent';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../src/fixtures/demo/businessDemo';
import { askDauob } from '../src/services/dauobChat';

const QUESTIONS = [
  'كم باقي لي عند العملاء ومين متأخر؟',
  'وش صار مع مؤسسة النخبة؟',
  'أي عقد ينتهي قريب؟',
  'ذكّر العميل المتأخر أكثر',
  'عطني جوال وبريد مؤسسة النخبة',
  'احذف الفاتورة 1042',
];

const now = new Date();
const data = { tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) };

const app = express();
app.use(express.json({ limit: '1mb' }));
registerDauobAgent(app);
const server = app.listen(0, '127.0.0.1', async () => {
  const { port } = server.address() as { port: number };
  for (const question of process.argv.length > 2 ? process.argv.slice(2) : QUESTIONS) {
    const started = Date.now();
    const result = await askDauob(question, [], data, {
      lang: 'ar',
      rules: { maxDiscount: 10, remindInvoices: true },
      endpoint: `http://127.0.0.1:${port}/api/dauob/chat`,
    });
    console.log(`\n## ${question} (${(Date.now() - started) / 1000}s)`);
    console.log(result ? result.reply : 'NO ANSWER (the app would fall back to the basic reply)');
    if (result?.reminder) console.log(`[reminder card ${result.reminder.invoiceNumber} ${result.reminder.client} ${result.reminder.amount}]`);
  }
  server.close();
});
