import { apiFetch } from '@kicko/shared';
import type { Venue } from './venuesApi';
import type { Payment, PaymentPending } from './bookingsApi';

export type SessionPhase = 'joining' | 'paying' | 'awaiting_decision' | 'funded' | 'cancelled';
export type SessionSide = 'home' | 'away';
export type ParticipantStatus = 'invited' | 'accepted' | 'declined' | 'removed';

export type MatchSession = {
  id: string;
  venue_id: string;
  organizer_id: string;
  start_at: string;
  end_at: string;
  total_cost: number;
  phase: SessionPhase;
  phase_deadline: string;
  resplit_active: boolean;
  // Why it's waiting on the organizer: 'roster' (join window ran out) or 'payment'. Null otherwise.
  decision_reason?: 'roster' | 'payment' | null;
  // Extra roster time used so far, out of one hour per session.
  roster_extension_minutes?: number;
  // Private (default) means invite-link/phone only, like every session
  // before this existed. Open means publicly listed under "Open Sessions"
  // and joinable by any logged-in player with no invite at all.
  is_open: boolean;
  // Purely descriptive game-type (e.g. rugby's sevens/fifteens/touch) —
  // see sportContent.ts#SessionFormat. Null for sports with only one shape.
  format: string | null;
  // versus: two sides. team: one team playing among itself, no away side.
  kind?: 'versus' | 'team';
  // The team each side was brought from with Use team X, if any.
  home_team_id?: string | null;
  away_team_id?: string | null;
  home_team?: { id: string; name: string } | null;
  away_team?: { id: string; name: string } | null;
  cancellation_reason: string | null;
  home_invite_token: string;
  away_invite_token: string;
  home_roster_completed_at: string | null;
  away_roster_completed_at: string | null;
  created_at: string;
  updated_at: string;
  venue: Pick<Venue, 'id' | 'name' | 'location' | 'sport' | 'photos' | 'price_peak' | 'price_off_peak' | 'owner_id' | 'status' | 'place_id' | 'lat' | 'lng' | 'directions_note'>;
  organizer: { name: string };
  // Only populated on the sessionsApi.mine() list view — a cheap headcount
  // for the card, not the full roster (that's getSession's job).
  accepted_count?: number;
};

export type SessionParticipant = {
  id: string;
  session_id: string;
  side: SessionSide;
  is_captain: boolean;
  status: ParticipantStatus;
  paid: boolean;
  paid_amount: number;
  joined_at: string;
  display_name: string | null;
  is_unclaimed: boolean;
  user: { id: string; name: string; email: string; phone: string | null } | null;
};

type RosterSide = SessionParticipant[] | { redacted: true; count: number };

export type SessionDetail = {
  session: MatchSession;
  // Null only when browsing an open session you haven't joined yet.
  caller_side: SessionSide | null;
  is_organizer: boolean;
  is_captain: boolean;
  my_participant: SessionParticipant | null;
  home: RosterSide;
  away: RosterSide;
  home_join_link: string | null;
  away_join_link: string | null;
  per_person_share: number;
  total_target: number;
  amount_paid_so_far: number;
  can_join_open: boolean;
  home_full: boolean;
  away_full: boolean;
  side_cap?: { home: number; away: number };
};

// The lightweight shape listOpen() returns — a headcount per side, not the
// full (possibly still-redacted) roster getSession() gives once you're in.
export type OpenSessionSummary = {
  session: MatchSession;
  home_count: number;
  away_count: number;
  // Most players the game can take, both sides together.
  capacity: number;
  // What the next player to join pays right now, fee included. Drops as more join.
  share_if_you_join: number;
};

export type JoinInfo = {
  session_id: string;
  venue: MatchSession['venue'];
  organizer_name: string;
  start_at: string;
  end_at: string;
  side: SessionSide;
  headcount: number;
  will_become_captain: boolean;
  phase: SessionPhase;
};

/** What kind of game a session is, in plain words: "Team game · Nyali Sevens", "Versus · Nyali Sevens", or "Match session". */
export function sessionKindLabel(s: Pick<MatchSession, 'kind' | 'home_team' | 'away_team'>): string {
  if (s.kind === 'team') return s.home_team ? `Team game · ${s.home_team.name}` : 'Team game';
  const team = s.home_team ?? s.away_team;
  return team ? `Versus · ${team.name}` : 'Versus';
}

export function isRedacted(side: RosterSide): side is { redacted: true; count: number } {
  return !Array.isArray(side);
}

export const sessionsApi = {
  mine: () => apiFetch<{ sessions: MatchSession[] }>('/api/sessions/mine'),
  awaitingDecision: () => apiFetch<{ sessions: MatchSession[] }>('/api/sessions/awaiting-decision/mine'),
  awaitingCompletion: () => apiFetch<{ sessions: MatchSession[] }>('/api/sessions/awaiting-completion/mine'),
  get: (id: string) => apiFetch<SessionDetail>(`/api/sessions/${id}`),
  open: () => apiFetch<{ sessions: OpenSessionSummary[] }>('/api/sessions/open'),
  create: (input: { venue_id: string; start_at: string; end_at: string; is_open?: boolean; format?: string; kind?: 'versus' | 'team'; team_id?: string }) =>
    apiFetch<{ session: MatchSession }>('/api/sessions', { method: 'POST', body: JSON.stringify(input) }),
  joinOpen: (id: string, side: SessionSide) =>
    apiFetch<{ session: MatchSession; participant: SessionParticipant }>(`/api/sessions/${id}/join-open`, { method: 'POST', body: JSON.stringify({ side }) }),
  invite: (id: string, input: { side: SessionSide; phone: string }) =>
    apiFetch<{ participant: SessionParticipant }>(`/api/sessions/${id}/invite`, { method: 'POST', body: JSON.stringify(input) }),
  respond: (id: string, accept: boolean) =>
    apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/respond`, { method: 'POST', body: JSON.stringify({ accept }) }),
  bringTeam: (id: string, teamId: string) =>
    apiFetch<{ session: MatchSession; invited: number; skippedFull: number }>(`/api/sessions/${id}/bring-team`, { method: 'POST', body: JSON.stringify({ team_id: teamId }) }),
  completeRoster: (id: string) => apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/complete-roster`, { method: 'POST' }),
  resplit: (id: string) => apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/resplit`, { method: 'POST' }),
  extendRoster: (id: string, minutes: 15 | 30 | 60) =>
    apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/extend-roster`, { method: 'POST', body: JSON.stringify({ minutes }) }),
  proceedToPayment: (id: string) => apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/proceed-to-payment`, { method: 'POST' }),
  cancel: (id: string) => apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/cancel`, { method: 'POST' }),
  topupOwed: (id: string) => apiFetch<{ owed: number; purpose: 'session_topup' | 'session_remainder' }>(`/api/sessions/${id}/topup-owed`),
  pay: (id: string, phoneNumber: string, savePhone = false) =>
    apiFetch<{ payment: Payment }>(`/api/sessions/${id}/pay`, { method: 'POST', body: JSON.stringify({ phone_number: phoneNumber, save_phone: savePhone }) }),
  payTopup: (id: string, phoneNumber: string, savePhone = false) =>
    apiFetch<{ payment: Payment }>(`/api/sessions/${id}/pay-topup`, { method: 'POST', body: JSON.stringify({ phone_number: phoneNumber, save_phone: savePhone }) }),
  removeParticipant: (id: string, participantId: string) =>
    apiFetch<{ session: MatchSession }>(`/api/sessions/${id}/participants/${participantId}`, { method: 'DELETE' }),
  joinInfo: (token: string) => apiFetch<JoinInfo>(`/api/sessions/join-info?token=${encodeURIComponent(token)}`),
  join: (input: { token: string; display_name?: string; website?: string }) =>
    apiFetch<{ session: MatchSession; participant: SessionParticipant; claim_token?: string }>('/api/sessions/join', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  // Same /api/payments/:id/confirm endpoint bookingsApi's paymentsApi hits —
  // called separately here because confirming a session payment returns
  // { session, funded }, not { booking }, so it needs its own response type.
  confirmPayment: (paymentId: string) =>
    apiFetch<{ session?: MatchSession; funded?: boolean } | PaymentPending>(`/api/payments/${paymentId}/confirm`, { method: 'POST' }),
  claim: (id: string, claimToken: string) =>
    apiFetch<{ participant: SessionParticipant }>(`/api/sessions/${id}/claim`, { method: 'POST', body: JSON.stringify({ claim_token: claimToken }) }),
};
