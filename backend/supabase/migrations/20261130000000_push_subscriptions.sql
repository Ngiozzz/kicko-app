-- Web push: one row per browser/device that said "Allow notifications".
-- The endpoint is the address Google/Apple/Mozilla gave that browser; p256dh
-- and auth are its encryption keys. A user signed in on two phones has two
-- rows. Rows are deleted when the push service says the address is gone
-- (404/410 — permission revoked, app uninstalled) or the user turns push off.
--
-- endpoint is unique so a shared device that switches accounts moves to the
-- new user instead of notifying both (see push.controller.ts#subscribe).

create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create index idx_push_subscriptions_user on public.push_subscriptions(user_id);

-- Backend-only (service role); no client policies.
alter table public.push_subscriptions enable row level security;
