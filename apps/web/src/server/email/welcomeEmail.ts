// The welcome email, sent once after a new account is made. Same frame as the account emails (Figma «19 — بريد التأكيد»):
// the logo on black, a white card with radius 24, black text on the orange pill. The three first steps
// are rows like the welcome screen's checklist (Figma «08d — الترحيب: جاهز»). Daab speaks, in light formal
// Saudi Arabic to the owner; no emoji or exclamation marks, Western digits.
//
// Motion: one Sunrise (280ms rise and fade, 40ms cascade on the steps) in a <style> block, only under
// prefers-reduced-motion: no-preference. Apple Mail and iOS Mail play it; Gmail, Outlook and most webmail
// drop the keyframes and show the card as it ends, so nothing depends on it.

import { ART_SIZES } from './art/sizes';
import { BRAND, COLOURS, escape, greetingName, fontsFor, FONTS_URL, TEXT, taglineHtml, themed, type Theme } from './verificationEmail';

export interface WelcomeEmailInput {
  /** The account's display name; only the first word is used. */
  name?: string;
  /** Where the button opens Daab. */
  appUrl: string;
  lang: 'ar' | 'en';
  theme?: Theme;
  /** The logo for a dark ground: `cid:…` or an https address. Without it the name is set in type. */
  logoSrc?: string;
  /** Title and button label as attached pictures in the brand's fonts. */
  art?: boolean;
}

export const HELP_ADDRESS = 'help@daab.example';

export const WELCOME = {
  ar: {
    subject: 'أهلًا بك في دأب',
    preheader: 'ثلاث خطوات تبدأ بها شغلك في دأب.',
    title: 'أهلًا بك في دأب',
    hello: (name: string) => (name ? `أهلًا ${name}،` : 'أهلًا بك،'),
    intro: 'دأب يجمع عقودك وفواتيرك ومهامك في مكان واحد، ومعك فيه دؤوب، مساعدك اللي يتابع الشغل معك.',
    lead: 'تقدر تبدأ بثلاث خطوات:',
    steps: [
      ['اربط Gmail وتقويم Google', 'من الإعدادات، عشان يرتّب لك دؤوب بريدك ومواعيدك.'],
      ['أنشئ أول فاتورة أو عقد', 'من زر الإضافة، ويحفظه دأب مع بيانات عميلك.'],
      ['كلّم دؤوب', 'اكتب له اللي تحتاجه بكلامك، وهو يرتّبه لك.'],
    ],
    button: 'افتح دأب',
    help: 'عندك سؤال؟ راسلنا على',
    why: 'وصلتك هذه الرسالة لأنك أنشأت حسابًا في دأب بهذا البريد.',
  },
  en: {
    subject: 'Welcome to Daab',
    preheader: 'Three steps to get started with Daab.',
    title: 'Welcome to Daab',
    hello: (name: string) => (name ? `Hello ${name},` : 'Hello,'),
    intro: 'Daab keeps your contracts, invoices and tasks in one place, with Dauob, your assistant who keeps track of the work with you.',
    lead: 'Start with three steps:',
    steps: [
      ['Connect Gmail and Google Calendar', 'In Settings, so Dauob can sort your mail and meetings.'],
      ['Create your first invoice or contract', 'From the Add button; Daab keeps it with your client’s details.'],
      ['Talk to Dauob', 'Tell him what you need in your own words, and he sorts it out.'],
    ],
    button: 'Open Daab',
    help: 'Questions? Write to',
    why: 'You received this because you created a Daab account with this address.',
  },
} as const;

/** The welcome pictures for scripts/emailArt.ts, beside the account emails' own. */
export function welcomeArt() {
  return (['ar', 'en'] as const).flatMap((lang) => {
    const { display, body } = fontsFor(lang);
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    return [
      { name: `${lang}-welcome-button`, html: WELCOME[lang].button, dir, style: `font:600 16px/24px ${body};color:${BRAND.onFill};background:${BRAND.fill};` },
      ...(['light', 'dark'] as const).map((theme) => ({
        name: themed(`${lang}-welcome-title`, theme),
        html: WELCOME[lang].title,
        dir,
        style: `font:700 28px/44px ${display};color:${COLOURS[theme].ink};background:${COLOURS[theme].card};`,
      })),
    ];
  });
}

/** «Abdulaziz Mashnawi» → «Abdulaziz»; capped so a long name cannot stretch the card. */
export const firstName = (name = '') => name.replace(/\s+/g, ' ').trim().split(' ')[0].slice(0, 40);

export function welcomeEmail({ name, appUrl, lang, theme = 'light', logoSrc, art = false }: WelcomeEmailInput) {
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/.test(appUrl)) throw new Error('The app address must be https.');
  const T = WELCOME[lang];
  const c = COLOURS[theme];
  const who = firstName(greetingName(name ?? ''));
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const align = lang === 'ar' ? 'right' : 'left';
  const { display, body } = fontsFor(lang);
  const href = escape(appUrl);
  const brand = TEXT[lang].brand;
  const tag = TEXT[lang].tagline;
  const logo = logoSrc
    ? `<img src="${escape(logoSrc)}" width="96" alt="${brand}" style="display:block;width:96px;height:auto;border:0;">`
    : `<span style="font-family:${display};font-size:30px;font-weight:700;color:${BRAND.cream};">${brand}</span>`;
  const images: { cid: string; file: string }[] = [];
  const picture = (file: string, alt: string, otherwise: string) => {
    const size = art ? ART_SIZES[file] : undefined;
    if (!size) return otherwise;
    const cid = `daab-${file}`;
    images.push({ cid, file: `${file}.png` });
    return `<img src="cid:${cid}" width="${size[0]}" alt="${alt}" style="display:inline-block;width:${size[0]}px;max-width:100%;height:auto;border:0;vertical-align:middle;">`;
  };
  const title = picture(themed(`${lang}-welcome-title`, theme), T.title, T.title);
  const button = picture(`${lang}-welcome-button`, T.button, T.button);
  const tagline = picture(themed(`${lang}-tagline`, theme), tag.join(' '), taglineHtml(tag, c.accent));
  const lh = lang === 'ar' ? 1.8 : 1.7;
  const p = (text: string, style = '') => `<p style="margin:0 0 16px;font-family:${body};font-size:16px;line-height:${lh};color:${c.ink};${style}">${text}</p>`;
  const help = `<a href="mailto:${HELP_ADDRESS}" dir="ltr" style="color:${c.accent};text-decoration:underline;">${HELP_ADDRESS}</a>`;

  const steps = T.steps
    .map(
      ([head, line], i) => `<tr class="daab-rise" style="animation-delay:${120 + i * 40}ms;">
        <td width="32" valign="top" style="width:32px;padding:16px 0;${i ? `border-top:1px solid ${c.line};` : ''}">
          <div style="width:32px;height:32px;line-height:32px;border-radius:999px;background:${c.tint};color:${c.onTint};text-align:center;font-family:${display};font-size:15px;font-weight:700;">${i + 1}</div>
        </td>
        <td width="12" style="width:12px;${i ? `border-top:1px solid ${c.line};` : ''}"></td>
        <td valign="top" align="${align}" style="padding:16px 0;text-align:${align};${i ? `border-top:1px solid ${c.line};` : ''}">
          <p style="margin:0 0 2px;font-family:${body};font-size:16px;line-height:1.6;font-weight:600;color:${c.ink};">${head}</p>
          <p style="margin:0;font-family:${body};font-size:14px;line-height:1.7;color:${c.muted};">${line}</p>
        </td>
      </tr>`,
    )
    .join('\n      ');

  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="${theme} only">
<meta name="supported-color-schemes" content="${theme}">
<style>
@media (max-width:480px){.daab-page-pad{padding-left:12px!important;padding-right:12px!important}.daab-pad{padding-left:20px!important;padding-right:20px!important}}
@media (prefers-reduced-motion:no-preference){@keyframes daab-sunrise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.daab-rise{animation:daab-sunrise 280ms cubic-bezier(0.2,0,0,1) both}}
</style>
<title>${T.subject}</title>
<link href="${FONTS_URL}" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${c.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${T.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${c.page}" style="background:${c.page};">
<tr><td class="daab-page-pad" align="center" style="padding:32px 16px;">
  <table role="presentation" dir="${dir}" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border-collapse:separate;">
    <tr><td class="daab-pad" bgcolor="${c.header}" align="${align}" style="background:${c.header};border-radius:24px 24px 0 0;padding:32px;">${logo}</td></tr>
    <tr><td class="daab-pad daab-rise" bgcolor="${c.card}" align="${align}" style="background:${c.card};padding:32px 32px 8px;text-align:${align};">
      <h1 style="margin:0 0 16px;font-family:${display};font-size:28px;line-height:1.4;font-weight:700;color:${c.ink};">${title}</h1>
      ${p(escape(T.hello(who)))}
      ${p(T.intro)}
      ${p(T.lead, 'margin:0;font-weight:600;')}
      <table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 16px;">
      ${steps}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr>
        <td bgcolor="${BRAND.fill}" style="background:${BRAND.fill};border-radius:999px;">
          <a href="${href}" style="display:inline-block;padding:15px 40px;font-family:${body};font-size:16px;font-weight:600;color:${BRAND.onFill};text-decoration:none;border-radius:999px;">${button}</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="daab-pad" bgcolor="${c.card}" align="${align}" style="background:${c.card};border-radius:0 0 24px 24px;padding:0 32px 32px;text-align:${align};">
      <div style="border-top:1px solid ${c.line};padding-top:16px;">
        ${p(`${T.help} ${help}`, `color:${c.muted};font-size:14px;margin:0 0 8px;`)}
        ${p(T.why, `color:${c.muted};font-size:13px;margin:0;`)}
      </div>
    </td></tr>
    <tr><td align="center" style="padding:24px 16px 0;font-family:${display};font-size:14px;font-weight:600;color:${c.ink};">${tagline}</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    T.title,
    '',
    T.hello(who),
    T.intro,
    '',
    T.lead,
    ...T.steps.map(([head, line], i) => `${i + 1}. ${head}: ${line}`),
    '',
    `${T.button}: ${appUrl}`,
    '',
    `${T.help} ${HELP_ADDRESS}`,
    T.why,
    '',
    tag.join(' '),
  ].join('\n');
  return { subject: T.subject, html, text, images };
}
