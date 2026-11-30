// The one-time code an account email's button brings to the app (built by server/email).
export interface AccountAction {
  mode: 'resetPassword' | 'verifyEmail';
  code: string;
}

export function readAccountAction(search: string): AccountAction | null {
  const params = new URLSearchParams(search);
  const mode = params.get('mode');
  const code = params.get('oobCode');
  return code && (mode === 'resetPassword' || mode === 'verifyEmail') ? { mode, code } : null;
}
