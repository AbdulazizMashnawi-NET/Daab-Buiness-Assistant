// The password rules set in Firebase Authentication (Authentication → Settings → Password policy).
// Keep this in step with the console: the app checks a new password here before Firebase sees it.
// Only English letters count as upper or lower case (Arabic letters have no case), and only the
// symbols Firebase accepts count as special characters.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 60;

/** The characters Firebase counts as "special" (Identity Platform password policy). */
export const PASSWORD_SYMBOLS = '^$*.[]{}()?"!@#%&/\\,><\':;|_~`';

export const PASSWORD_RULES = ['length', 'upper', 'lower', 'number', 'symbol'] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

const meets: Record<PasswordRule, (password: string) => boolean> = {
  length: (p) => p.length >= PASSWORD_MIN_LENGTH && p.length <= PASSWORD_MAX_LENGTH,
  upper: (p) => /[A-Z]/.test(p),
  lower: (p) => /[a-z]/.test(p),
  number: (p) => /[0-9]/.test(p),
  symbol: (p) => [...p].some((char) => PASSWORD_SYMBOLS.includes(char)),
};

/** The rules a new password does not meet yet, in the order they are shown. */
export const missingPasswordRules = (password: string): PasswordRule[] => PASSWORD_RULES.filter((rule) => !meets[rule](password));

export const meetsPasswordPolicy = (password: string) => missingPasswordRules(password).length === 0;
