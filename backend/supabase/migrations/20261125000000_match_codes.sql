-- Match codes: the owner is only paid once the game has actually happened.
--
-- The booker (solo/split booking) or captain (match session organizer) sees
-- a 6-digit code from shortly before kick-off. The venue owner or manager
-- types it in at the pitch; that starts a short hold during which any paid
-- player can report a problem. If nobody reports, the payout is released.
-- No code entered in time, or a report, puts the payout on hold for an
-- admin to decide (pay the owner or refund the players).
--
-- One code per payout row: every booking/session that pays a venue owner
-- already has exactly one payouts row, so the code lives there instead of
-- in a new table.

alter table public.payouts drop constraint if exists payouts_status_check;
alter table public.payouts
  add constraint payouts_status_check
  check (status in ('pending', 'held', 'paid', 'failed', 'cancelled'));

alter table public.payouts
  -- Payouts that existed before this migration keep the old rule (paid
  -- once the game's end time passes); every new payout needs the code.
  add column match_code_required boolean not null default true,
  -- Generated lazily the first time anyone asks for it (see
  -- services/matchCode.service.ts), so no payout insert site had to change.
  add column match_code text check (match_code ~ '^[0-9]{6}$'),
  add column match_code_attempts int not null default 0,
  -- When the booker was told "your match code is ready" (once per payout).
  add column match_code_notified_at timestamptz,
  add column code_entered_at timestamptz,
  add column code_entered_by uuid references public.users(id),
  -- code_entered_at + hold; an admin "pay owner" decision sets it to now().
  add column release_at timestamptz,
  add column hold_reason text check (hold_reason in ('reported', 'no_code')),
  add column held_at timestamptz,
  add column reported_by uuid references public.users(id),
  add column report_note text;

update public.payouts set match_code_required = false;

create index idx_payouts_release_at on public.payouts(release_at) where status = 'pending';

alter table public.platform_settings
  add column match_code_show_before_minutes int not null default 15 check (match_code_show_before_minutes between 0 and 240),
  add column match_code_entry_after_minutes int not null default 30 check (match_code_entry_after_minutes between 5 and 240),
  add column payout_hold_minutes int not null default 30 check (payout_hold_minutes between 0 and 240);
