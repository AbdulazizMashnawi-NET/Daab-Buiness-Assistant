// Daab's account emails (confirm the address, sign in by link, reset the password), after the brand guide: Daab (not Dauob) speaks, so Modern
// Standard Arabic, one fact per sentence, no exclamation marks; the logo on black only; black text on
// orange. Email clients need tables and inline styles. Sent by ./index when mail is configured;
// otherwise Firebase sends its own message.

import { readFileSync } from 'node:fs';
import { ART_SIZES } from './art/sizes';

/** packages/design-tokens/tokens.json, the one source of colours (the server image holds the whole repository). */
const TOKENS: Record<string, { light: string; dark: string }> = JSON.parse(
  readFileSync(new URL('../../../../../packages/design-tokens/tokens.json', import.meta.url), 'utf8'),
).color;

export interface VerificationEmailInput {
  /** The account's display name; the greeting works without one. */
  name?: string;
  /** The confirmation link from Firebase. */
  link: string;
  lang: 'ar' | 'en';
  /** Confirming a new address (default), signing in without a password, or setting a new one. */
  kind?: 'verify' | 'signIn' | 'reset';
  /** The logo for a dark ground: `cid:…` of an attached PNG, or an https address. Without it the name is set in type. */
  logoSrc?: string;
  /** The app's theme when the email was asked for. */
  theme?: Theme;
  /** Headings, button label and tagline as attached pictures in the brand's fonts (see `images`). */
  art?: boolean;
}

export type Theme = 'light' | 'dark';

// The design tokens of each theme (packages/design-tokens/tokens.json), written out for email clients.
export const COLOURS = {
  light: { page: '#F2F2F0', card: '#FFFFFF', header: '#111111', ink: '#111111', muted: '#6B6B6B', line: '#E4E4E2', accent: '#B8400F', tint: TOKENS.tint.light, onTint: TOKENS['on-tint'].light },
  dark: { page: '#111111', card: '#1C1C1C', header: '#0A0A0A', ink: '#F5F5F3', muted: '#A3A3A3', line: '#2E2E2E', accent: '#FF8A5C', tint: TOKENS.tint.dark, onTint: TOKENS['on-tint'].dark },
};

/** The orange pill with black text, and the cream of the logo, the same in both themes. */
export const BRAND = { fill: TOKENS.brand.light, onFill: TOKENS['on-brand'].light, cream: TOKENS['logo-cream'].light };

export const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Alexandria:wght@600;700&family=Noto+Sans+Arabic:wght@400;500;600&family=Sora:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap';

const KINDS = ['verify', 'signIn', 'reset'] as const;
type Kind = (typeof KINDS)[number];

export const fontsFor = (lang: 'ar' | 'en') => ({
  display: lang === 'ar' ? "'Alexandria', Tahoma, Arial, sans-serif" : "'Sora', 'Segoe UI', Arial, sans-serif",
  body: lang === 'ar' ? "'Noto Sans Arabic', Tahoma, Arial, sans-serif" : "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif",
});

const copy = (lang: 'ar' | 'en', kind: Kind) => ({ ...TEXT[lang], ...(kind === 'signIn' ? SIGN_IN[lang] : kind === 'reset' ? RESET[lang] : {}) });

export const taglineHtml = ([first, second]: string[], accent: string) => `${first} <span style="color:${accent};">${second}</span>`;

/** Dark pictures sit beside the light ones; the orange button is the same in both. */
export const themed = (name: string, theme: Theme) => (theme === 'dark' ? `${name}-dark` : name);

/** Every picture the emails need, as scripts/emailArt.ts draws it. */
export function emailArt() {
  return (['ar', 'en'] as const).flatMap((lang) => {
    const { display, body } = fontsFor(lang);
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const piece = (name: string, html: string, style: string) => ({ name, html, dir, style });
    return [
      ...KINDS.map((kind) => piece(`${lang}-${kind}-button`, copy(lang, kind).button, `font:600 16px/24px ${body};color:#111111;background:#EA5A1E;`)),
      ...(['light', 'dark'] as const).flatMap((theme) => {
        const c = COLOURS[theme];
        return [
          ...KINDS.map((kind) => piece(themed(`${lang}-${kind}-title`, theme), copy(lang, kind).title, `font:700 28px/44px ${display};color:${c.ink};background:${c.card};`)),
          piece(themed(`${lang}-tagline`, theme), taglineHtml(TEXT[lang].tagline, c.accent), `font:600 14px/24px ${display};color:${c.ink};background:${c.page};`),
        ];
      }),
    ];
  });
}

export const TEXT = {
  ar: {
    subject: 'أكّد بريدك في دأب',
    preheader: 'خطوة واحدة ويصبح حسابك جاهزًا.',
    title: 'أكّد بريدك',
    hello: (name: string) => (name ? `أهلًا ${name}،` : 'أهلًا بك،'),
    body: 'أنشأت حسابًا في دأب بهذا البريد. أكّده ليُحفظ عملك من عقود وفواتير ومهام.',
    button: 'أكّد البريد',
    after: 'بعد التأكيد، ارجع إلى دأب واضغط «أكّدته، كمّل».',
    fallback: 'إذا لم يعمل الزر، انسخ هذا الرابط في المتصفح:',
    ignore: 'لم تنشئ حسابًا؟ تجاهل هذه الرسالة.',
    tagline: ['دأب في عملك،', 'دؤوب لمهامك'],
    brand: 'دأب',
  },
  en: {
    subject: 'Confirm your email for Daab',
    preheader: 'One step and your account is ready.',
    title: 'Confirm your email',
    hello: (name: string) => (name ? `Hello ${name},` : 'Hello,'),
    body: 'You created a Daab account with this address. Confirm it so your contracts, invoices and tasks can be saved.',
    button: 'Confirm email',
    after: 'Then return to Daab and press “I confirmed it”.',
    fallback: 'If the button does not work, copy this link into your browser:',
    ignore: 'Did not create an account? Ignore this message.',
    tagline: ['Persistent in your work,', 'diligent with your tasks'],
    brand: 'Daab',
  },
};

const SIGN_IN = {
  ar: {
    subject: 'رابط الدخول إلى دأب',
    preheader: 'اضغط الرابط لتدخل دون كلمة مرور.',
    title: 'ادخل إلى دأب',
    body: 'طلبت رابط دخول لهذا البريد. اضغط الزر لتدخل دون كلمة مرور.',
    button: 'ادخل إلى حسابك',
    after: 'الرابط يُستخدم مرة واحدة. افتحه في المتصفح الذي طلبته منه.',
    ignore: 'لم تطلب الدخول؟ تجاهل هذه الرسالة، ولن يدخل أحد دونها.',
  },
  en: {
    subject: 'Your sign-in link for Daab',
    preheader: 'Open the link to sign in without a password.',
    title: 'Sign in to Daab',
    body: 'You asked for a sign-in link for this address. Press the button to sign in without a password.',
    button: 'Sign in',
    after: 'The link works once. Open it in the browser you asked from.',
    ignore: 'Did not ask to sign in? Ignore this message; nobody can sign in without it.',
  },
};

const RESET = {
  ar: {
    subject: 'أعد تعيين كلمة المرور في دأب',
    preheader: 'اختر كلمة مرور جديدة لحسابك.',
    title: 'كلمة مرور جديدة',
    body: 'طلبت تغيير كلمة المرور لهذا البريد. اضغط الزر واختر كلمة جديدة.',
    button: 'اختر كلمة مرور جديدة',
    after: 'الرابط يُستخدم مرة واحدة، وينتهي بعد وقت قصير.',
    ignore: 'لم تطلب التغيير؟ تجاهل هذه الرسالة، وتبقى كلمة مرورك كما هي.',
  },
  en: {
    subject: 'Reset your Daab password',
    preheader: 'Choose a new password for your account.',
    title: 'A new password',
    body: 'You asked to change the password for this address. Press the button and choose a new one.',
    button: 'Choose a new password',
    after: 'The link works once and expires after a short while.',
    ignore: 'Did not ask for this? Ignore this message and your password stays the same.',
  },
};

export const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The account holder types their own name, so one that reads like a link or an address is left out. */
export const greetingName = (name: string) => (/:\/\/|www\.|[@<>\/\\]|[\p{L}\p{N}-]\.\p{L}{2,}/iu.test(name) ? '' : name);

export function verificationEmail({ name = '', link, lang, logoSrc, kind = 'verify', art = false, theme = 'light' }: VerificationEmailInput) {
  // Plain http only for this machine, where the app runs during development.
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/.test(link)) throw new Error('The confirmation link must be https.');
  const T = copy(lang, kind);
  const c = COLOURS[theme];
  const who = greetingName(name.replace(/\s+/g, ' ').trim()).slice(0, 60);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const align = lang === 'ar' ? 'right' : 'left';
  const { display, body } = fontsFor(lang);
  const href = escape(link);
  const logo = logoSrc
    ? `<img src="${escape(logoSrc)}" width="96" alt="${T.brand}" style="display:block;width:96px;height:auto;border:0;">`
    : `<span style="font-family:${display};font-size:30px;font-weight:700;color:#F3EBE0;">${T.brand}</span>`;
  const images: { cid: string; file: string }[] = [];
  // The words stay as alt text, for readers that hold pictures back.
  const picture = (name: string, alt: string, otherwise: string, style = '') => {
    const size = art ? ART_SIZES[name] : undefined;
    if (!size) return otherwise;
    const cid = `daab-${name}`;
    images.push({ cid, file: `${name}.png` });
    return `<img src="cid:${cid}" width="${size[0]}" alt="${alt}" style="display:inline-block;width:${size[0]}px;max-width:100%;height:auto;border:0;vertical-align:middle;${style}">`;
  };
  const title = picture(themed(`${lang}-${kind}-title`, theme), T.title, T.title);
  const button = picture(`${lang}-${kind}-button`, T.button, T.button);
  const tagline = picture(themed(`${lang}-tagline`, theme), T.tagline.join(' '), taglineHtml(T.tagline, c.accent));
  const p = (text: string, style = '') => `<p style="margin:0 0 16px;font-family:${body};font-size:16px;line-height:${lang === 'ar' ? 1.8 : 1.7};color:${c.ink};${style}">${text}</p>`;

  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="${theme} only">
<meta name="supported-color-schemes" content="${theme}">
<style>@media (max-width:480px){.daab-page-pad{padding-left:16px!important;padding-right:16px!important}.daab-pad{padding-left:24px!important;padding-right:24px!important}}</style>
<title>${T.subject}</title>
<link href="${FONTS_URL}" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${c.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${T.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${c.page}" style="background:${c.page};">
<tr><td class="daab-page-pad" align="center" style="padding:32px 16px;">
  <table role="presentation" dir="${dir}" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;border-collapse:separate;">
    <tr><td class="daab-pad" bgcolor="${c.header}" align="${align}" style="background:${c.header};border-radius:24px 24px 0 0;padding:32px;">${logo}</td></tr>
    <tr><td class="daab-pad" bgcolor="${c.card}" align="${align}" style="background:${c.card};padding:32px 32px 16px;text-align:${align};">
      <h1 style="margin:0 0 16px;font-family:${display};font-size:28px;line-height:1.4;font-weight:700;color:${c.ink};">${title}</h1>
      ${p(escape(T.hello(who)))}
      ${p(T.body)}
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;"><tr>
        <td bgcolor="#EA5A1E" style="background:#EA5A1E;border-radius:999px;">
          <a href="${href}" style="display:inline-block;padding:15px 40px;font-family:${body};font-size:16px;font-weight:600;color:#111111;text-decoration:none;border-radius:999px;">${button}</a>
        </td>
      </tr></table>
      ${p(T.after, `color:${c.muted};font-size:14px;margin:0;`)}
    </td></tr>
    <tr><td class="daab-pad" bgcolor="${c.card}" align="${align}" style="background:${c.card};border-radius:0 0 24px 24px;padding:0 32px 32px;text-align:${align};">
      <div style="border-top:1px solid ${c.line};padding-top:16px;">
        ${p(T.fallback, `color:${c.muted};font-size:13px;`)}
        <p dir="ltr" style="margin:0 0 16px;font-family:${body};font-size:12px;line-height:1.6;word-break:break-all;text-align:${align};"><a href="${href}" style="color:${c.accent};">${href}</a></p>
        ${p(T.ignore, `color:${c.muted};font-size:13px;margin:0;`)}
      </div>
    </td></tr>
    <tr><td align="center" style="padding:24px 16px 0;font-family:${display};font-size:14px;font-weight:600;color:${c.ink};">${tagline}</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [T.title, '', T.hello(who), T.body, '', `${T.button}: ${link}`, '', T.after, T.ignore, '', T.tagline.join(' ')].join('\n');
  return { subject: T.subject, html, text, images };
}
