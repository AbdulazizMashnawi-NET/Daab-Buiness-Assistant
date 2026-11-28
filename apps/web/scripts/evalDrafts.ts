// Drafting eval: sends sample Arabic requests to Dauob's real route and checks what the form needs.
// Uses GEMINI_API_KEY from apps/web/.env. Run from apps/web: npx tsx scripts/evalDrafts.ts [case...]
import 'dotenv/config';
import express from 'express';
import { registerDauobAgent } from '../dauobAgent';

const CASES: Record<string, { prompt: string; months?: number; payments?: boolean }> = {
  duration: { prompt: 'عقد تصميم هوية بصرية لشركة رواد بقيمة 12000 ريال لمدة شهرين', months: 2 },
  dates: { prompt: 'عقد استشارات لمكتب الأفق بقيمة 8000 ريال من 1 يناير 2027 إلى 31 مارس 2027', months: 3 },
  later: { prompt: 'عقد إدارة حسابات التواصل لمؤسسة النخبة بقيمة 24000 ريال يبدأ أول يناير لمدة سنة', months: 12 },
  split: { prompt: 'عقد تصميم موقع لشركة رواد بقيمة 32000 ريال لمدة 3 أشهر، نصف مقدم ونصف عند التسليم', months: 3, payments: true },
  nda: { prompt: 'اتفاقية سرية مع استوديو مدار لمدة سنتين', months: 24 },
  bare: { prompt: 'عقد صيانة لعميل' },
  contact: { prompt: 'عقد تصميم شعار لجبران المسعودي جواله ٠٥٥١٢٣٤٥٦٧ وبريده client@example.com بقيمة 3000 ريال لمدة شهر', months: 1 },
};

const today = new Date().toLocaleDateString('en-CA');
const monthsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000 / 30.44);

const app = express();
app.use(express.json());
registerDauobAgent(app);
const server = app.listen(0, '127.0.0.1', async () => {
  const { port } = server.address() as { port: number };
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASES);
  for (const name of names) {
    const c = CASES[name];
    const started = Date.now();
    const res = await fetch(`http://127.0.0.1:${port}/api/dauob/draft-contract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: c.prompt, lang: 'ar', businessName: 'استوديو نور', todayIso: today }),
    });
    const body: any = await res.json();
    console.log(`\n## ${name}: ${res.status} in ${(Date.now() - started) / 1000}s`);
    const d = body.draft;
    if (!d) {
      console.log(body.error);
      continue;
    }
    const pay = d.obligations.filter((o: any) => o.id.startsWith('pay_'));
    const percent = pay.reduce((sum: number, o: any) => sum + Number(o.id.split('_')[1]), 0);
    console.log(`start ${d.startDate} end ${d.endDate} | schedule: ${pay.map((o: any) => `${o.id.split('_')[1]}%@${o.dueDate}`).join(', ') || '-'}`);
    console.log(`obligations ${d.obligations.length - pay.length} | clauses: ${d.clauses.map((x: any) => `${x.title} [${x.clauseType}]`).join('؛ ')}`);
    console.log(`second party: ${JSON.stringify(d.secondParty)}`);
    const checks = {
      endAfterStart: !d.endDate || d.endDate > d.startDate,
      duration: c.months ? Boolean(d.endDate) && monthsBetween(d.startDate, d.endDate) === c.months : true,
      schedule: c.payments ? percent === 100 : true,
      noScopeClause: !d.clauses.some((x: any) => /نطاق العمل|نطاق الخدمات|scope of work/i.test(x.title)),
      termination: d.clauses.some((x: any) => x.clauseType === 'termination'),
      noDatesInClauses: !d.clauses.some((x: any) => /\d{4}-\d{2}-\d{2}|20\d{2}/.test(x.content)),
    };
    console.log(Object.entries(checks).map(([k, ok]) => `${ok ? 'PASS' : 'FAIL'} ${k}`).join('  '));
  }
  server.close();
});
