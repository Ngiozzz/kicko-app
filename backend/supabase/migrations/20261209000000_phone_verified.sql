-- Verified phone numbers. A number is verified when its owner proved it's
-- theirs, at no SMS cost (decided 2026-12-04, SMS blocked by Safaricom DND):
--   - a successful M-Pesa payment from it (the PIN was entered on that phone)
--     that the payer marked as their own number, or
--   - sharing it from Telegram (@KickoAppBot's "Share my number"), which
--     Telegram confirms belongs to that Telegram account.
-- Editing the number by hand in Settings clears it.
alter table public.users add column phone_verified_at timestamptz;

-- Payer said "this is my number" at checkout: once the payment succeeds,
-- the number is saved to their account as verified (payments.controller.ts).
alter table public.payments add column save_phone boolean not null default false;
