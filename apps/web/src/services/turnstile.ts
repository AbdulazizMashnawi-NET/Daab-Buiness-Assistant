// The Cloudflare Turnstile widget. It stays out of sight unless Cloudflare wants a click, and then
// shows at the bottom of the screen. Without VITE_TURNSTILE_SITE_KEY (local development) there is none.
import type { SolveChallenge } from './humanCheck';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TIMEOUT_MS = 60_000;

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
}

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      // A blocked or offline load is tried again next time.
      loading = null;
      script.remove();
      reject(new Error('Turnstile did not load.'));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const api = (window as { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

async function solveWith(siteKey: string): Promise<string | undefined> {
  const turnstile = await loadTurnstile();
  const box = document.createElement('div');
  // Above drawers and dialogs, clear of the phone tab bar.
  box.className = 'fixed inset-x-0 bottom-24 z-[2147483647] flex justify-center px-4';
  document.body.append(box);
  let widget: string | undefined;
  let timer: number | undefined;
  try {
    return await new Promise<string | undefined>((resolve) => {
      const giveUp = () => resolve(undefined);
      timer = window.setTimeout(giveUp, TIMEOUT_MS);
      widget = turnstile.render(box, {
        sitekey: siteKey,
        appearance: 'interaction-only',
        language: document.documentElement.lang === 'en' ? 'en' : 'ar',
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: resolve,
        'error-callback': giveUp,
        'unsupported-callback': giveUp,
      });
    });
  } finally {
    window.clearTimeout(timer);
    if (widget) turnstile.remove(widget);
    box.remove();
  }
}

export function turnstileSolver(): SolveChallenge | null {
  const siteKey: string | undefined = (import.meta as any).env?.VITE_TURNSTILE_SITE_KEY?.trim();
  return siteKey ? () => solveWith(siteKey) : null;
}
