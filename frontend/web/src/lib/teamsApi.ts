import { apiFetch } from '@kicko/shared';

export type TeamMemberRole = 'captain' | 'member';
export type TeamMemberStatus = 'invited' | 'accepted' | 'declined' | 'removed';

// A persistent roster players build once and reuse — unlike a session or
// split booking's per-occasion participant list. First real use is
// registering a squad for a tournament. Deliberately no shared wallet —
// see the migration comment for why that's a separate discussion.
export type Team = {
  id: string;
  name: string;
  sport: string | null;
  captain_id: string;
  created_at: string;
  updated_at: string;
  // Only present on teamsApi.mine()'s list view.
  my_role?: TeamMemberRole;
  my_status?: TeamMemberStatus;
  my_can_organize?: boolean;
  member_count?: number;
  // Waiting on this player: game invites and plans not answered yet.
  pending_games?: number;
  pending_plans?: number;
};

// The most teams one player can be on (backend MAX_TEAMS).
export const MAX_TEAMS = 5;

type GameVenue = { id: string; name: string; location: string; sport: string; photos: string[] };

export type TeamGame = {
  session: {
    id: string;
    kind: 'versus' | 'team';
    phase: 'joining' | 'paying' | 'awaiting_decision' | 'funded' | 'cancelled';
    start_at: string;
    end_at: string;
    is_open: boolean;
    format: string | null;
    venue: GameVenue;
    home_team: { id: string; name: string } | null;
    away_team: { id: string; name: string } | null;
  };
  side: 'home' | 'away';
  counts: { in: number; out: number; waiting: number; paid: number };
  my_status: 'invited' | 'accepted' | 'declined' | 'removed' | null;
  my_paid: boolean;
};

type Person = { user_id: string; name: string };

// One choice in a plan: a venue and a time, with everyone's answer to it.
export type TeamPlanOption = {
  id: string;
  plan_id: string;
  venue_id: string;
  start_at: string;
  end_at: string;
  position: number;
  venue: GameVenue & { price_peak: number };
  in: Person[];
  out: Person[];
  no_answer: Person[];
  my_answer: 'in' | 'out' | null;
};

// "Sat 16:00 at Test Turf, or Sun 10:00 at Kicko Arena?" One to three options.
export type TeamPlan = {
  id: string;
  team_id: string;
  kind: 'team' | 'versus';
  note: string | null;
  status: 'open' | 'booked' | 'cancelled';
  session_id: string | null;
  booked_option_id: string | null;
  created_at: string;
  creator: { name: string } | null;
  options: TeamPlanOption[];
};

export type NewPlanOption = { venue_id: string; start_at: string; end_at: string };

export type TeamMember = {
  id: string;
  team_id: string;
  role: TeamMemberRole;
  status: TeamMemberStatus;
  // Can set up games for the team. Always true for the captain.
  can_organize: boolean;
  joined_at: string;
  // Until they accept, name is a stand-in like "Player ending 678".
  user: { id: string; name: string };
};

export type TeamDetail = {
  team: Team;
  members: TeamMember[];
  my_membership: TeamMember;
  is_captain: boolean;
  can_organize: boolean;
  // Null until you've accepted.
  invite_token: string | null;
};

export type TeamJoinInfo = { team_id: string; name: string; sport: string | null; captain_name: string; member_count: number };

/** The shareable invite link for a team token, on whatever host Kicko is served from. */
export function teamInviteUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://kicko-app.co.ke';
  return `${origin}/join-team?token=${token}`;
}

export const teamsApi = {
  mine: () => apiFetch<{ teams: Team[] }>('/api/teams/mine'),
  create: (input: { name: string; sport?: string | null }) => apiFetch<{ team: Team }>('/api/teams', { method: 'POST', body: JSON.stringify(input) }),
  get: (id: string) => apiFetch<TeamDetail>(`/api/teams/${id}`),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/teams/${id}`, { method: 'DELETE' }),
  games: (id: string) => apiFetch<{ games: TeamGame[] }>(`/api/teams/${id}/games`),
  plans: (id: string) => apiFetch<{ plans: TeamPlan[]; can_organize: boolean; member_count: number }>(`/api/teams/${id}/plans`),
  createPlan: (id: string, input: { options: NewPlanOption[]; kind: 'team' | 'versus'; note?: string }) =>
    apiFetch<{ plan: TeamPlan }>(`/api/teams/${id}/plans`, { method: 'POST', body: JSON.stringify(input) }),
  vote: (id: string, planId: string, optionId: string, answer: 'in' | 'out') =>
    apiFetch<{ ok: true }>(`/api/teams/${id}/plans/${planId}/options/${optionId}/vote`, { method: 'POST', body: JSON.stringify({ answer }) }),
  bookPlan: (id: string, planId: string, optionId: string, isOpen = false) =>
    apiFetch<{ session: { id: string } }>(`/api/teams/${id}/plans/${planId}/options/${optionId}/book`, { method: 'POST', body: JSON.stringify({ is_open: isOpen }) }),
  cancelPlan: (id: string, planId: string) => apiFetch<{ ok: true }>(`/api/teams/${id}/plans/${planId}/cancel`, { method: 'POST' }),
  joinInfo: (token: string) => apiFetch<TeamJoinInfo>(`/api/teams/join-info?token=${encodeURIComponent(token)}`),
  join: (token: string) => apiFetch<{ team_id: string; already: boolean }>('/api/teams/join', { method: 'POST', body: JSON.stringify({ token }) }),
  resetLink: (id: string) => apiFetch<{ invite_token: string }>(`/api/teams/${id}/invite-link/reset`, { method: 'POST' }),
  setCanOrganize: (id: string, memberId: string, canOrganize: boolean) =>
    apiFetch<{ member: TeamMember }>(`/api/teams/${id}/members/${memberId}`, { method: 'PATCH', body: JSON.stringify({ can_organize: canOrganize }) }),
  makeCaptain: (id: string, memberId: string) => apiFetch<{ ok: true }>(`/api/teams/${id}/members/${memberId}/make-captain`, { method: 'POST' }),
  update: (id: string, input: { name?: string; sport?: string | null }) =>
    apiFetch<{ team: Team }>(`/api/teams/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  invite: (id: string, phone: string) => apiFetch<{ member: TeamMember }>(`/api/teams/${id}/invite`, { method: 'POST', body: JSON.stringify({ phone }) }),
  respond: (id: string, accept: boolean) => apiFetch<{ member: TeamMember }>(`/api/teams/${id}/respond`, { method: 'POST', body: JSON.stringify({ accept }) }),
  removeMember: (id: string, memberId: string) => apiFetch<{ ok: true }>(`/api/teams/${id}/members/${memberId}`, { method: 'DELETE' }),
};
