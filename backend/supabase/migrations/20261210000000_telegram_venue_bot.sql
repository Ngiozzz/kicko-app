-- A second Telegram bot for venue work (decided 2026-12-04): owners and
-- managers connect to the venue bot, players to @KickoAppBot. A Kicko account
-- still has at most one link (user_id stays the key, and the bot follows the
-- account's role). The same Telegram account can now be linked once per bot,
-- so someone who plays AND manages a venue keeps both: their player account in
-- the player bot, their manager account in the venue bot.
alter table public.telegram_links
  add column bot text not null default 'app' check (bot in ('app', 'venue'));
alter table public.telegram_links drop constraint telegram_links_chat_id_key;
alter table public.telegram_links add constraint telegram_links_bot_chat_id_key unique (bot, chat_id);

-- A connect link only works in the bot it was made for.
alter table public.telegram_link_codes
  add column bot text not null default 'app' check (bot in ('app', 'venue'));
