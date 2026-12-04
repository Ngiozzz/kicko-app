-- The M-Pesa confirmation code (e.g. UL1EM4OO93) for a successful payment:
-- the same code the payer sees in their M-Pesa SMS. Shown to the player on
-- their receipt, to the owner on their Payments page, and to admins,
-- instead of Kicko's own KCK-… reference.
--
-- Paystack returns it as `receipt_number` on the transaction. Null for
-- stub payments (local development) and any payment Paystack didn't
-- return one for.

alter table public.payments add column mpesa_receipt text;

-- Past Paystack payments: raw_callback already holds Paystack's reply —
-- either the verify response (the transaction itself) or the webhook
-- event (the transaction under data).
update public.payments
set mpesa_receipt = coalesce(raw_callback->>'receipt_number', raw_callback->'data'->>'receipt_number')
where status = 'success'
  and provider = 'paystack'
  and mpesa_receipt is null
  and raw_callback is not null;

-- Owners and admins search by the code a player quotes.
create index idx_payments_mpesa_receipt on public.payments(mpesa_receipt) where mpesa_receipt is not null;
