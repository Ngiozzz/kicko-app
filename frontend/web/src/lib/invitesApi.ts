import { apiFetch } from '@kicko/shared';

// "Invite the owner": a player invites a venue that isn't on Kicko yet.
// See backend/src/controllers/invites.controller.ts.

export type InviteStatus = 'sent' | 'signed_up' | 'live' | 'used';

export type VenueInvite = {
  id: string;
  code: string;
  venue_name: string;
  area: string | null;
  venue_id: string | null;
  discount_kes: number;
  created_at: string;
  status: InviteStatus;
  venue: { id: string; name: string; status: string } | null;
};

export type PublicInvite = { venue_name: string; area: string | null; inviter_first_name: string | null };

export const invitesApi = {
  create: (input: { venue_name: string; area?: string; code?: string; place_id?: string }) =>
    apiFetch<{ invite: VenueInvite }>('/api/invites', { method: 'POST', body: JSON.stringify(input) }),
  mine: () => apiFetch<{ invites: VenueInvite[] }>('/api/invites/mine'),
  // No login: for the owner's landing page.
  publicGet: (code: string) => apiFetch<{ invite: PublicInvite }>(`/api/public/invites/${encodeURIComponent(code)}`),
};

/** 10 hex characters, made in the app so the share sheet can open at once (see createInvite on the backend). */
export function newInviteCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The owners page. With a code it says who invited them; without one (sent by someone not signed in) it's the plain page. */
export function inviteLink(code: string | null): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.kicko-app.co.ke';
  return code ? `${origin}/?for=owners&invite=${code}` : `${origin}/?for=owners`;
}

export function inviteMessage(venueName: string, code: string | null): string {
  return (
    `Hi! I play at ${venueName} and book my games on Kicko. ` +
    'Players book and pay for the pitch by M-Pesa, and the venue gets paid after each game. ' +
    `It's free to list and you keep the full slot price. Have a look: ${inviteLink(code)}`
  );
}

// The owner may open the link today and list their venue days later, so
// the code is kept in localStorage (not sessionStorage) until a venue is
// created with it.
const OWNER_INVITE_KEY = 'kicko_owner_invite';

export function saveOwnerInvite(code: string) {
  try {
    localStorage.setItem(OWNER_INVITE_KEY, code);
  } catch {
    // Storage unavailable: the invite just won't be linked automatically.
  }
}

export function readOwnerInvite(): string | undefined {
  try {
    return localStorage.getItem(OWNER_INVITE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function clearOwnerInvite() {
  try {
    localStorage.removeItem(OWNER_INVITE_KEY);
  } catch {
    // ignore
  }
}
