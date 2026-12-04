-- Telegram alerts (@KickoAppBot): a free channel for people push can't
-- reach, until SMS gets its KICKO sender ID. See services/telegram.service.ts.
--
-- telegram_links: one row per Kicko account that tapped Start in the bot.
-- chat_id is unique so one Telegram account can't be linked to two Kicko
-- accounts at once (connecting again moves it to the newer account).
create table public.telegram_links (
  user_id    uuid primary key references public.users(id) on delete cascade,
  chat_id    bigint not null unique,
  first_name text,
  linked_at  timestamptz not null default now()
);

-- One-time codes carried in the t.me/KickoAppBot?start=<code> link, so the
-- bot knows which Kicko account is connecting. Short-lived, deleted on use.
create table public.telegram_link_codes (
  code       text primary key check (code ~ '^[a-f0-9]{24}$'),
  user_id    uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null
);

create index idx_telegram_link_codes_user on public.telegram_link_codes(user_id);

-- Backend-only (service role); no client policies.
alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;
