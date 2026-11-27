-- ============================================================
-- TEAMS, part 4: a plan offers up to three options.
-- "Sat 16:00 at Test Turf, or Sun 10:00 at Kicko Arena?" Each option is
-- its own venue and time; members answer In or Out on each one (tick
-- every option that works), and the organiser books the option most
-- people can make.
--
-- Venue and time move from team_plans onto team_plan_options, and votes
-- now belong to an option. Existing plans become one-option plans with
-- their votes carried over, so nothing is lost.
-- ============================================================

create table public.team_plan_options (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.team_plans(id) on delete cascade,
  venue_id    uuid not null references public.venues(id) on delete cascade,
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  position    smallint not null default 0,
  created_at  timestamptz not null default now(),
  check (end_at > start_at)
);

create index idx_team_plan_options_plan on public.team_plan_options(plan_id);

-- Every existing plan becomes a single option, same id so votes map across.
insert into public.team_plan_options (id, plan_id, venue_id, start_at, end_at, position)
select id, id, venue_id, start_at, end_at, 0 from public.team_plans;

-- Votes move from the plan to an option.
alter table public.team_plan_votes add column option_id uuid references public.team_plan_options(id) on delete cascade;
update public.team_plan_votes set option_id = plan_id;
alter table public.team_plan_votes alter column option_id set not null;
alter table public.team_plan_votes drop constraint team_plan_votes_pkey;
alter table public.team_plan_votes add primary key (option_id, user_id);
create index idx_team_plan_votes_plan on public.team_plan_votes(plan_id);

-- Which option was booked, once one is.
alter table public.team_plans add column booked_option_id uuid references public.team_plan_options(id) on delete set null;

-- Venue and time now live on the options.
alter table public.team_plans drop column venue_id;
alter table public.team_plans drop column start_at;
alter table public.team_plans drop column end_at;

alter table public.team_plan_options enable row level security;
