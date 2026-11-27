-- ============================================================
-- TEAMS, part 2: "How are you playing?" when setting up a squad game.
--   kind 'versus' — two sides, home and away (every session until now)
--   kind 'team'   — one team playing among itself: no away side, no
--                   opponent; the whole team splits the pitch cost
-- home_team_id / away_team_id record which team a side was brought from
-- ("Use team X"), so the session page can say so. Purely descriptive:
-- each member is still an ordinary invited participant who accepts and
-- pays their own share. Set to null if the team is later deleted.
-- ============================================================

alter table public.match_sessions
  add column if not exists kind text not null default 'versus' check (kind in ('versus', 'team'));

alter table public.match_sessions
  add column if not exists home_team_id uuid references public.teams(id) on delete set null;

alter table public.match_sessions
  add column if not exists away_team_id uuid references public.teams(id) on delete set null;
