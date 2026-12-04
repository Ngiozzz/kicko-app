-- "Invite the owner": a player asks a venue that isn't on Kicko yet to
-- join. The player shares a link (/?for=owners&invite=<code>) on WhatsApp;
-- if the owner signs up from it and lists the venue, the invite is linked
-- to that venue. Once the venue is verified (live), the inviting player
-- gets KES 1,000 off their first game there. Kicko pays the discount: the
-- owner's payout stays the full slot price.
--
-- Status is worked out from the linked venue, not stored:
--   venue_id null                -> sent
--   venue pending / suspended    -> owner signed up
--   venue verified               -> live, discount ready (until redeemed)
--
-- Every player who invites the same venue gets the discount (decided
-- 2026-12-04); each has their own row and code.

create table public.venue_invites (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique default substr(md5(gen_random_uuid()::text), 1, 10),
  inviter_id          uuid not null references public.users(id) on delete cascade,
  venue_name          text not null check (char_length(venue_name) between 2 and 120),
  area                text check (area is null or char_length(area) <= 120),
  venue_id            uuid references public.venues(id) on delete set null,
  discount_kes        integer not null default 1000 check (discount_kes >= 0),
  -- Set when the discount is used on a booking (redemption comes next).
  redeemed_booking_id uuid references public.bookings(id) on delete set null,
  created_at          timestamptz not null default now(),
  linked_at           timestamptz
);

create index idx_venue_invites_inviter on public.venue_invites(inviter_id, created_at desc);
create index idx_venue_invites_venue on public.venue_invites(venue_id) where venue_id is not null;

-- Only the backend (service role) reads and writes invites.
alter table public.venue_invites enable row level security;
