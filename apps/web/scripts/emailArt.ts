// Gmail ignores web fonts, so the account emails carry their headings, button labels and tagline as
// pictures set in the brand's fonts. Run again after changing any of those words:
//   npx tsx apps/web/scripts/emailArt.ts            (needs Edge or Chrome, and Google Fonts)
//   npx tsx apps/web/scripts/emailArt.ts <folder>   (also saves a picture of each whole email there)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ART_SIZES } from '../src/server/email/art/sizes';
import { emailArt, FONTS_URL, verificationEmail } from '../src/server/email/verificationEmail';
import { welcomeArt, welcomeEmail } from '../src/server/email/welcomeEmail';

const emailDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server', 'email');
const artDir = path.join(emailDir, 'art');
const browser = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((file) => file && existsSync(file));
if (!browser) throw new Error('Set BROWSER_PATH to Edge or Chrome.');

const profile = mkdtempSync(path.join(tmpdir(), 'daab-art-'));
const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank']);
const endpoint = await new Promise<string>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('The browser did not start.')), 20_000);
  let output = '';
  child.stderr.on('data', (data) => {
    output += data;
    const found = /DevTools listening on (ws:\/\/\S+)/.exec(output);
    if (found) (clearTimeout(timer), resolve(found[1]));
  });
});

const socket = new WebSocket(endpoint);
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
const waiting = new Map<number, (message: any) => void>();
let id = 0;
socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data));
  waiting.get(message.id)?.(message);
});
const call = (method: string, params: object = {}, sessionId?: string) =>
  new Promise<any>((resolve, reject) => {
    waiting.set(++id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
const page = (method: string, params?: object) => call(method, params, sessionId);
const evaluate = async (expression: string) => (await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

async function show(html: string, width: number) {
  await page('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  const { frameTree } = await page('Page.getFrameTree');
  await page('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
  // The font sheet, then every face the page uses, must arrive before the picture is taken.
  await evaluate(`new Promise(done => { const link = document.querySelector('link'); const go = () => document.fonts.ready.then(done);
    if (!link || link.sheet) go(); else { link.onload = go; link.onerror = go; } })`);
  await evaluate(`new Promise(done => setTimeout(done, 600)).then(() => document.fonts.ready).then(() => 1)`);
  const loaded = await evaluate(`[...document.fonts].filter(f => f.status === 'loaded').length`);
  if (!loaded) throw new Error('The brand fonts did not load; check the connection.');
}
const shoot = async (box: { x: number; y: number; width: number; height: number }, file: string) => {
  const { data } = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 2 } });
  writeFileSync(file, Buffer.from(data, 'base64'));
};

try {
  await page('Page.enable');
  mkdirSync(artDir, { recursive: true });
  const pieces = [...emailArt(), ...welcomeArt()];
  await show(
    `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${FONTS_URL}"><body style="margin:0">` +
      pieces.map((p) => `<div style="padding:8px 0;background:${/background:(#\w+)/.exec(p.style)![1]}"><span id="${p.name}" dir="${p.dir}" style="display:inline-block;white-space:nowrap;${p.style}">${p.html}</span></div>`).join(''),
    700,
  );
  const sizes: Record<string, [number, number]> = {};
  for (const piece of pieces) {
    const box = await evaluate(`(r => ({ x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) }))(document.getElementById('${piece.name}').getBoundingClientRect())`);
    await shoot(box, path.join(artDir, `${piece.name}.png`));
    sizes[piece.name] = [box.width, box.height];
  }
  writeFileSync(
    path.join(artDir, 'sizes.ts'),
    `// Written by apps/web/scripts/emailArt.ts: the size each picture is shown at.\nexport const ART_SIZES: Record<string, [number, number]> = ${JSON.stringify(sizes, null, 2)};\n`,
  );
  console.log(`${pieces.length} pictures written.`);

  const previews = process.argv[2];
  if (previews) {
    // The template read the sizes before this run; give it the new ones.
    Object.assign(ART_SIZES, sizes);
    const dataUri = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
    mkdirSync(previews, { recursive: true });
    for (const [lang, theme] of [['ar', 'light'], ['en', 'light'], ['ar', 'dark'], ['en', 'dark']] as const) {
      const mail = verificationEmail({ link: 'https://daab.example/?mode=resetPassword&oobCode=example', lang, theme, kind: 'reset', logoSrc: 'cid:daab-logo', art: true });
      let html = mail.html.replace('cid:daab-logo', dataUri(path.join(emailDir, 'logo-on-dark.png')));
      for (const image of mail.images) html = html.replace(`cid:${image.cid}`, dataUri(path.join(artDir, image.file)));
      await show(html, 640);
      const height = await evaluate('Math.ceil(document.body.getBoundingClientRect().height)');
      await shoot({ x: 0, y: 0, width: 640, height }, path.join(previews, `reset-email-${lang}-${theme}.png`));
      const welcome = welcomeEmail({ name: 'Example', appUrl: 'https://daab.example/', lang, theme, logoSrc: 'cid:daab-logo', art: true });
      let page2 = welcome.html.replace('cid:daab-logo', dataUri(path.join(emailDir, 'logo-on-dark.png')));
      for (const image of welcome.images) page2 = page2.replace(`cid:${image.cid}`, dataUri(path.join(artDir, image.file)));
      await show(page2, 640);
      const tall = await evaluate('Math.ceil(document.body.getBoundingClientRect().height)');
      await shoot({ x: 0, y: 0, width: 640, height: tall }, path.join(previews, `welcome-email-${lang}-${theme}.png`));
    }
    console.log('Previews written.');
  }
} finally {
  await call('Browser.close').catch(() => child.kill());
  setTimeout(() => rmSync(profile, { recursive: true, force: true, maxRetries: 5 }), 800);
}
