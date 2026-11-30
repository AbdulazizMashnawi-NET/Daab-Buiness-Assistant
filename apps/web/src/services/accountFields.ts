// Checks for the account forms, shown under the field in the app's own words instead of the
// browser's bubble (the forms are noValidate).
export type FieldProblem = 'name' | 'email' | 'emailInvalid' | 'password' | 'passwordShort';

export const PASSWORD_MIN = 6;

export const nameProblem = (name: string): FieldProblem | undefined => (name.trim() ? undefined : 'name');

export function emailProblem(email: string): FieldProblem | undefined {
  const value = email.trim();
  if (!value) return 'email';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? undefined : 'emailInvalid';
}

/** A new password has a minimum length; signing in only needs one to be typed. */
export function passwordProblem(password: string, isNew: boolean): FieldProblem | undefined {
  if (!password) return 'password';
  return isNew && password.length < PASSWORD_MIN ? 'passwordShort' : undefined;
}
