-- ============================================================
-- TEAMS, part 1 of the "play as a team" work:
--   * invite_token — a shareable link (WhatsApp etc.) so a captain can
--     bring in friends who don't have a Kicko account yet. Anyone with the
--     link who signs in joins straight away; the captain can reset it.
--   * can_organize — the captain can let a member set up games for the
--     team ("Use team X" when booking). The captain always can.
-- Both additive with defaults, so existing teams keep working unchanged.
-- ============================================================

alter table public.teams
  add column invite_token text not null unique default substr(md5(gen_random_uuid()::text), 1, 12);

alter table public.team_members
  add column can_organize boolean not null default false;
