-- ============================================================
-- TEAMS, part 3: Plan — availability before anything is booked.
-- An organiser (captain or a member with can_organize) proposes a venue
-- and time ("Saturday 16:00–18:00 at Nyali?"). Members answer In or Out.
-- When enough are in, one tap starts the game (a match_session, kind
-- 'team' or 'versus') and invites exactly the people who said In.
-- Nothing is charged by a plan; money only moves once the game exists,
-- through the normal session payment flow.
-- ============================================================

create table public.team_plans (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  created_by  uuid not null references public.users(id) on delete cascade,
  venue_id    uuid not null references public.venues(id) on delete cascade,
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  kind        text not null default 'team' check (kind in ('team', 'versus')),
  note        text,
  status      text not null default 'open' check (status in ('open', 'booked', 'cancelled')),
  session_id  uuid references public.match_sessions(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (end_at > start_at)
);

create index idx_team_plans_team on public.team_plans(team_id, start_at);

create table public.team_plan_votes (
  plan_id     uuid not null references public.team_plans(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  answer      text not null check (answer in ('in', 'out')),
  updated_at  timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create index idx_team_plan_votes_user on public.team_plan_votes(user_id);

-- Backend-only access (service role), same as teams and team_members.
alter table public.team_plans enable row level security;
alter table public.team_plan_votes enable row level security;
