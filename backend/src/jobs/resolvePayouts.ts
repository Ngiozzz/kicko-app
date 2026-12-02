import { supabase } from "../config/supabase.js";
import { initiateB2CPayout, payoutsSendRealMoney, payoutReference } from "../services/b2c.service.js";
import { activePaymentProvider } from "../services/stk.service.js";
import { verifyTransfer } from "../services/paystack.service.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { sendSms } from "../services/sms.service.js";
import { getPlatformSettings } from "../services/settings.service.js";
import { PAYOUT_COLUMNS, checkInState, holdForNoCode, notifyCodeReady, type Game, type PayoutRow } from "../services/matchCode.service.js";

const CHECK_INTERVAL_MS = 60_000;

type DuePayout = PayoutRow & {
  payout_details_reminder_sent_at: string | null;
  provider_reference: string | null;
  booking: { id: string; start_at: string; end_at: string; booking_type: Game["bookingType"]; player_id: string } | null;
  session: { id: string; start_at: string; end_at: string; organizer_id: string } | null;
  venue: { name: string; owner_id: string; payout_type: "phone" | "paybill" | "till" | null; payout_number: string | null; payout_account_ref: string | null } | null;
  owner: { email: string | null; phone: string | null } | null;
};

function gameOf(payout: DuePayout): Game | null {
  const venueName = payout.venue?.name ?? "your venue";
  if (payout.session) {
    const s = payout.session;
    return { kind: "session", bookingType: "session", bookingId: null, sessionId: s.id, venueId: payout.venue_id, venueName, ownerId: payout.owner_id, startAt: s.start_at, endAt: s.end_at, bookerId: s.organizer_id };
  }
  if (payout.booking) {
    const b = payout.booking;
    return { kind: "booking", bookingType: b.booking_type, bookingId: b.id, sessionId: null, venueId: payout.venue_id, venueName, ownerId: payout.owner_id, startAt: b.start_at, endAt: b.end_at, bookerId: b.player_id };
  }
  return null; // tournament entry fees: no single game, paid out by an admin
}

/**
 * Moves every pending venue payout along. With match codes (every payout
 * since 20261125000000_match_codes.sql):
 *
 *   window opens        → tell the booker their code is ready
 *   window closes, no code → hold for an admin (matchCode.service.ts)
 *   code entered + hold over → pay the owner
 *
 * Older payouts (match_code_required = false) keep the original rule: paid
 * once the game's end time has passed. Either way a payout is never sent
 * before the game, so a late cancellation's refund (see cancelBooking's
 * payout delete) never races an already-sent payout. A due payout with no
 * payout details on file is left pending until the owner adds them — see
 * VenueForm.tsx's payout section.
 *
 * Paying the owner: with PAYMENT_PROVIDER=paystack and
 * PAYSTACK_TRANSFERS_ENABLED=true, a Paystack Transfer from the Paystack
 * balance to the owner's M-Pesa phone / Till / Paybill (b2c.service.ts).
 * With real collections but transfers off, due payouts stay pending for
 * Kicko to pay by hand — never marked paid without money moving.
 */
async function resolveDuePayouts() {
  const { data: due, error } = await supabase
    .from("payouts")
    .select(
      `${PAYOUT_COLUMNS}, payout_details_reminder_sent_at, provider_reference, booking:bookings(id, start_at, end_at, booking_type, player_id), session:match_sessions(id, start_at, end_at, organizer_id), venue:venues(name, owner_id, payout_type, payout_number, payout_account_ref), owner:users!payouts_owner_id_fkey(email, phone)`
    )
    .eq("status", "pending")
    .returns<DuePayout[]>();

  if (error) {
    console.error("resolveDuePayouts fetch error:", error);
    return;
  }

  const settings = await getPlatformSettings();
  const now = new Date();
  for (const payout of due ?? []) {
    const game = gameOf(payout);
    if (!game) continue;

    // Already sent and waiting on Paystack: settleInFlight finishes it.
    if (payout.provider_reference?.startsWith("kickopayout_")) continue;

    const state = checkInState(payout, game.startAt, settings, now);
    if (state === "not_required") {
      if (new Date(game.endAt).getTime() > now.getTime()) continue; // legacy rule: wait for full time
    } else if (state === "open") {
      if (!payout.match_code_notified_at) await notifyCodeReady(game, payout);
      continue;
    } else if (state === "missed") {
      await holdForNoCode(game, payout);
      continue;
    } else if (state !== "releasing") {
      continue; // upcoming, or the hold is still running
    }

    const venue = payout.venue;
    if (!venue?.payout_type || !venue.payout_number) {
      if (!payout.payout_details_reminder_sent_at) {
        await notify({
          userId: payout.owner_id,
          type: "payout_details_missing",
          title: "We can't pay you out yet",
          body: `${venue?.name ?? "your venue"} · KES ${payout.amount.toLocaleString()} — add payout details to receive it`,
          link: "/owner/venues",
        });
        if (payout.owner?.email) {
          await sendTemplatedEmail("payout_details_missing", payout.owner.email, {
            venueName: venue?.name ?? "your venue",
            amount: `KES ${payout.amount.toLocaleString()}`,
            payoutSettingsUrl: `${FRONTEND_URL}/owner/venues/${payout.venue_id}/edit`,
            manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
          });
        }
        await supabase.from("payouts").update({ payout_details_reminder_sent_at: new Date().toISOString() }).eq("id", payout.id);
      }
      continue; // no payout details on file yet
    }

    // Real money came in but payouts can't send real money yet: don't
    // pretend. The payout stays pending (owners see the truth) for Kicko
    // to pay by hand, until PAYSTACK_TRANSFERS_ENABLED is switched on.
    if (activePaymentProvider() === "paystack" && !payoutsSendRealMoney()) continue;

    await sendPayout(payout, venue);
  }

  await settleInFlight();
}

/**
 * Sends one due payout exactly once. With real transfers the row is first
 * claimed by writing its transfer reference (only if it has none), so two
 * job runs can't both send it — and Paystack itself refuses a second
 * transfer with the same reference.
 */
async function sendPayout(payout: DuePayout, venue: NonNullable<DuePayout["venue"]>) {
  if (payoutsSendRealMoney()) {
    const { data: claimed } = await supabase
      .from("payouts")
      .update({ provider_reference: payoutReference(payout.id) })
      .eq("id", payout.id)
      .eq("status", "pending")
      .is("provider_reference", null)
      .select("id")
      .maybeSingle();
    if (!claimed) return;
  }

  const result = await initiateB2CPayout({
    payoutId: payout.id,
    payoutType: venue.payout_type!,
    payoutNumber: venue.payout_number!,
    payoutAccountRef: venue.payout_account_ref,
    recipientName: venue.name ?? "Kicko venue",
    amount: payout.amount,
    occasion: `Kicko payout - ${venue.name ?? "venue"}`,
  });

  if (result.status === "retry") {
    // Nothing was sent: release the claim so a later run tries again.
    await supabase.from("payouts").update({ provider_reference: null }).eq("id", payout.id).eq("status", "pending");
    await warnAdmins(result.failureReason ?? "Payouts are waiting to be sent.");
    return;
  }
  if (result.status === "pending") return; // in flight: the webhook or settleInFlight finishes it

  await finalizePayout(
    payout.id,
    result.status === "success"
      ? { ok: true, reference: result.providerReference }
      : { ok: false, reference: result.providerReference, reason: result.failureReason ?? "Payout failed." }
  );
}

/** Payouts sent to Paystack whose webhook hasn't arrived: ask Paystack directly. */
async function settleInFlight() {
  if (!payoutsSendRealMoney()) return;
  const { data: inFlight } = await supabase
    .from("payouts")
    .select("id, provider_reference")
    .eq("status", "pending")
    .like("provider_reference", "kickopayout_%");
  for (const row of inFlight ?? []) {
    try {
      const transfer = await verifyTransfer(row.provider_reference!);
      if (transfer.status === "success") {
        await finalizePayout(row.id, { ok: true, reference: row.provider_reference! });
      } else if (transfer.status === "failed" || transfer.status === "reversed") {
        await finalizePayout(row.id, { ok: false, reference: row.provider_reference!, reason: transfer.reason || "Paystack couldn't complete the transfer." });
      } else if (transfer.status === "otp") {
        await warnAdmins("Paystack is asking for an OTP on every transfer. Turn off transfer OTP in Paystack so payouts go out automatically.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Paystack has no transfer with this reference: the send never landed. Release it to be sent again.
      if (/not found/i.test(message)) {
        await supabase.from("payouts").update({ provider_reference: null }).eq("id", row.id).eq("status", "pending");
      }
    }
  }
}

// At most one admin alert per few hours for the same payout problem.
const WARN_EVERY_MS = 6 * 60 * 60 * 1000;
const lastWarned = new Map<string, number>();
async function warnAdmins(message: string) {
  const last = lastWarned.get(message) ?? 0;
  if (Date.now() - last < WARN_EVERY_MS) return;
  lastWarned.set(message, Date.now());
  console.warn("Payouts:", message);
  const { data: admins } = await supabase.from("users").select("id").in("role", ["admin", "ceo"]);
  for (const admin of admins ?? []) {
    await notify({ userId: admin.id, type: "payout_attention", title: "Payouts need attention", body: message, link: "/admin-dashboard/payments" });
  }
}

/**
 * Marks a payout paid or failed — once, scoped to status=pending — and
 * tells the owner. Called by this job and by the Paystack webhook
 * (payments.controller.ts) when a transfer finishes.
 */
export async function finalizePayout(payoutId: string, outcome: { ok: true; reference: string } | { ok: false; reference: string; reason: string }) {
  const { data: payout } = await supabase
    .from("payouts")
    .update(
      outcome.ok
        ? { status: "paid", resolved_at: new Date().toISOString(), provider_reference: outcome.reference }
        : { status: "failed", failure_reason: outcome.reason, provider_reference: outcome.reference }
    )
    .eq("id", payoutId)
    .eq("status", "pending")
    .select("id, amount, venue_id, owner_id, venue:venues(name), owner:users!payouts_owner_id_fkey(email, phone)")
    .maybeSingle<{ id: string; amount: number; venue_id: string; owner_id: string; venue: { name: string } | null; owner: { email: string | null; phone: string | null } | null }>();
  if (!payout) return;

  const venueName = payout.venue?.name ?? "your venue";
  const amount = `KES ${Number(payout.amount).toLocaleString()}`;
  const failureReason = outcome.ok ? "" : outcome.reason;

  await notify(
    outcome.ok
      ? { userId: payout.owner_id, type: "payout_paid", title: "Payout sent", body: `${venueName} · ${amount}`, link: "/owner/payments" }
      : { userId: payout.owner_id, type: "payout_failed", title: "Payout failed", body: `${venueName} · ${amount} — ${failureReason}`, link: "/owner/payments" }
  );

  const owner = payout.owner;
  if (owner?.email) {
    if (outcome.ok) {
      await sendTemplatedEmail("payout_paid", owner.email, {
        venueName,
        amount,
        payoutHistoryUrl: `${FRONTEND_URL}/owner/payments`,
        manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
      });
    } else {
      await sendTemplatedEmail("payout_failed", owner.email, {
        venueName,
        amount,
        reason: failureReason,
        payoutSettingsUrl: `${FRONTEND_URL}/owner/venues/${payout.venue_id}/edit`,
        manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
      });
    }
  }
  if (owner?.phone) {
    await sendSms({
      to: owner.phone,
      message: outcome.ok
        ? `Kicko: ${amount} payout for ${venueName} sent to your M-Pesa.`
        : `Kicko: payout of ${amount} for ${venueName} failed — ${failureReason}. Check your dashboard.`,
    });
  }
}

export async function runResolvePayoutsOnce() {
  try {
    await resolveDuePayouts();
  } catch (err) {
    console.error("runResolvePayoutsOnce error:", err);
  }
}

export function startResolvePayoutsJob() {
  runResolvePayoutsOnce();
  setInterval(runResolvePayoutsOnce, CHECK_INTERVAL_MS);
}
