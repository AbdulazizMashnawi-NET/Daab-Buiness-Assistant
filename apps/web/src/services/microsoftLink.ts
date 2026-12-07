// The account's Outlook connections as the browser sees them. Only removal is used so far: deleting the
// account takes them with it. The tokens Microsoft gives stay on the server.
import { apiFetch } from './apiFetch';

/** Removes both Outlook connections. True once nothing is kept, also when the server has none configured. */
export async function disconnectMicrosoft(fetchFn?: typeof fetch): Promise<boolean> {
  try {
    const res = await apiFetch('/api/integrations/microsoft', { method: 'DELETE' }, fetchFn);
    return res.ok || res.status === 503 || res.status === 404;
  } catch {
    return false;
  }
}
