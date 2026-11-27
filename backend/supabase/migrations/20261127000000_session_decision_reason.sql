-- Why a match session is waiting for its organizer's decision.
--
-- Until now a session only reached awaiting_decision when the PAYMENT
-- window ran out unfunded. Now it also pauses there when the ROSTER window
-- runs out (players didn't organise in time), so the organizer can choose:
-- go to payment with whoever joined, give everyone more time, pay for the
-- whole game themselves, or abandon it.
--
--   'roster'  — join window ended (from expireMatchSessions' joining check)
--   'payment' — payment window ended unfunded (the original case)
--   null      — not waiting on a decision. Existing awaiting_decision rows
--               are treated as 'payment', which is what they were.
alter table public.match_sessions
  add column if not exists decision_reason text
    check (decision_reason in ('roster', 'payment'));

-- Extra roster time the organizer has given so far. One hour in total per
-- session, used up in 15/30/60-minute steps (see extendRoster): after
-- using 15, only 15 or 30 are offered; once 60 is used, no more.
alter table public.match_sessions
  add column if not exists roster_extension_minutes integer not null default 0
    check (roster_extension_minutes between 0 and 60);
