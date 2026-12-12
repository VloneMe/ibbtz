// IBB+ Community sign-ups (ibbplus.com/community) and prefilling forms from a guest's personal email link.

const API_BASE = import.meta.env.VITE_GALA_API_URL || '/api';

export interface GuestPrefill { name: string; email: string; phone: string; organisation: string; role: string }
export interface CommunityInput extends GuestPrefill { interests: string; website?: string; t?: string }

/** The guest's details for a personal link (?t=...), or null if the link is not valid. */
export async function guestPrefill(token: string | null): Promise<GuestPrefill | null> {
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/guest-prefill?t=${encodeURIComponent(token)}`);
    if (!res.ok) return null;
    const body = await res.json();
    return body?.data ?? null;
  } catch { return null; }
}

export class CommunityError extends Error {
  errors: Record<string, string>;
  constructor(message: string, errors: Record<string, string> = {}) { super(message); this.errors = errors; }
}

export async function joinCommunity(input: CommunityInput): Promise<{ updated: boolean }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/community`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  } catch {
    throw new CommunityError('Could not reach the server. Please check your connection and try again.');
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 429) throw new CommunityError('Too many sign-ups from this connection. Please try again in a few minutes.');
  if (!res.ok || !body.success) throw new CommunityError(body.message || 'Could not send your details. Please try again.', body.errors || {});
  return { updated: Boolean(body.updated) };
}
