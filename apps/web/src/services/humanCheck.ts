// Adds the Turnstile proof to a request: the pass from the last check while it lasts, otherwise a
// fresh single-use token. Free of the DOM, so it can be tested.
import { TURNSTILE_PASS_HEADER, TURNSTILE_REFUSED, TURNSTILE_TOKEN_HEADER } from './turnstileProtocol';

/** A fresh Turnstile token, or undefined when the widget could not produce one. */
export type SolveChallenge = () => Promise<string | undefined>;

export type HumanCheck = (send: (headers: Record<string, string>) => Promise<Response>) => Promise<Response>;

const refused = async (res: Response) =>
  res.status === 403 && ((await res.clone().json().catch(() => null)) as { code?: string } | null)?.code === TURNSTILE_REFUSED;

export function humanCheck(solve: SolveChallenge): HumanCheck {
  let pass: string | undefined;

  return async (send) => {
    const attempt = async (held: string | undefined) => {
      const token = held ? undefined : await solve().catch(() => undefined);
      const res = await send(held ? { [TURNSTILE_PASS_HEADER]: held } : token ? { [TURNSTILE_TOKEN_HEADER]: token } : {});
      pass = res.headers.get(TURNSTILE_PASS_HEADER) ?? pass;
      return res;
    };
    const used = pass;
    const first = await attempt(used);
    if (!(await refused(first))) return first;
    // An expired pass (or a server restart), or a token that did not hold: once more with a new one.
    if (pass === used) pass = undefined;
    return attempt(undefined);
  };
}
