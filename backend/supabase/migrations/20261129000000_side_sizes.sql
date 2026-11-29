-- How many players a side of a match session can hold, by sport.
--
-- Until now one platform-wide number (session_max_per_side, 40) applied to
-- every sport, so a padel game would take 40 a side. This adds:
--   * platform_settings.sport_side_limits: per sport, the players on the
--     field and how many subs a side may add on top (admin-editable).
--   * venues.players_per_side: a football venue's own format (5, 7, 11-a-side
--     and so on). Overrides the sport default for that venue.
-- Rugby's per-session format (sevens / fifteens / touch) already exists on
-- match_sessions.format and is applied in code (services/sideSize.service.ts).
-- session_max_per_side stays as an overall safety ceiling.

alter table public.platform_settings
  add column if not exists sport_side_limits jsonb not null default '{
    "football":   {"players": 5,  "subs": 5},
    "basketball": {"players": 5,  "subs": 3},
    "volleyball": {"players": 6,  "subs": 2},
    "rugby":      {"players": 15, "subs": 5},
    "tennis":     {"players": 2,  "subs": 0},
    "padel":      {"players": 2,  "subs": 0}
  }'::jsonb;

alter table public.venues
  add column if not exists players_per_side smallint
    check (players_per_side is null or players_per_side between 2 and 15);
