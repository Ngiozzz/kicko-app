-- Real refunds through Paystack. Until now every refund row was written
-- straight as 'completed' and no money moved. With real collections
-- (PAYMENT_PROVIDER=paystack) a refund is written 'approved' (owed), and
-- jobs/processRefunds.ts sends it back to the payer's M-Pesa through
-- Paystack's refund API:
--
--   approved  → owed, not sent yet (or sent and bounced for a low balance)
--   processing → sent to Paystack, waiting for it to finish
--   completed → Paystack confirmed the money went back
--   failed    → Paystack refused it; failure_reason says why, an admin acts
--
-- Additive only: existing rows and the old code keep working.

alter table public.refunds add column payment_id uuid references public.payments(id) on delete set null;
-- Who the money goes back to. Needed for split bookings, where one booking
-- has several payers and the row has no session_participant_id to tell
-- them apart. Null on older rows.
alter table public.refunds add column payer_id uuid references public.users(id) on delete set null;
alter table public.refunds add column provider_reference text;
alter table public.refunds add column failure_reason text;
alter table public.refunds add column sent_at timestamptz;

alter table public.refunds drop constraint refunds_status_check;
alter table public.refunds
  add constraint refunds_status_check
  check (status in ('pending', 'approved', 'processing', 'denied', 'completed', 'failed'));

create index idx_refunds_payment on public.refunds(payment_id);
