-- Google Maps (decided 2026-12-04). The key lives only on the backend: the
-- website calls /api/places/* and /api/public/venues/:id/map.png, never
-- Google directly. See backend/src/services/places.service.ts.

-- Where a venue really is. `location` stays as the short area label shown
-- on cards ("Karen, Nairobi"); these pin the exact spot.
alter table public.venues
  add column place_id text,
  add column address  text,
  add column lat      double precision check (lat is null or lat between -90 and 90),
  add column lng      double precision check (lng is null or lng between -180 and 180);

-- The Google place a player picked when inviting its owner. Lets every
-- player who invited the same place be linked when the venue is listed.
alter table public.venue_invites
  add column place_id text;

create index idx_venue_invites_place on public.venue_invites(place_id) where place_id is not null and venue_id is null;

-- How many Google calls Kicko made each day (Kenya time), per API. The
-- backend stops calling Google once a day's count passes its cap, so a bug
-- or an abuser can't run up the bill.
create table public.google_api_usage (
  day   date not null,
  api   text not null,
  calls integer not null default 0,
  primary key (day, api)
);

alter table public.google_api_usage enable row level security;

-- Adds one call and returns the new total, in one step (no race between
-- two backend instances).
create or replace function public.bump_google_api_usage(p_api text)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.google_api_usage as u (day, api, calls)
  values ((now() at time zone 'Africa/Nairobi')::date, p_api, 1)
  on conflict (day, api) do update set calls = u.calls + 1
  returning u.calls;
$$;

revoke all on function public.bump_google_api_usage(text) from public, anon, authenticated;
