import { supabase } from "../config/supabase.js";
import { initiateB2CPayout, PAYOUTS_SEND_REAL_MONEY } from "../services/b2c.service.js";
import { activePaymentProvider } from "../services/stk.service.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { sendSms } from "../services/sms.service.js";
import { getPlatformSettings } from "../services/settings.service.js";
import { PAYOUT_COLUMNS, checkInState, holdForNoCode, notifyCodeReady, type Game, type PayoutRow } from "../services/matchCode.service.js";

const CHECK_INTERVAL_MS = 60_000;

type DuePayout = PayoutRow & {
  payout_details_reminder_sent_at: string | null;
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
 */
async function resolveDuePayouts() {
  const { data: due, error } = await supabase
    .from("payouts")
    .select(
      `${PAYOUT_COLUMNS}, payout_details_reminder_sent_at, booking:bookings(id, start_at, end_at, booking_type, player_id), session:match_sessions(id, start_at, end_at, organizer_id), venue:venues(name, owner_id, payout_type, payout_number, payout_account_ref), owner:users!payouts_owner_id_fkey(email, phone)`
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

    // Real money came in but payouts are still the stub: don't pretend.
    // The payout stays pending (owners see the truth) until Kicko pays it
    // by hand or real payouts are built — see b2c.service.ts.
    if (activePaymentProvider() === "paystack" && !PAYOUTS_SEND_REAL_MONEY) continue;

    const result = await initiateB2CPayout({
      payoutType: venue.payout_type,
      payoutNumber: venue.payout_number,
      payoutAccountRef: venue.payout_account_ref,
      amount: payout.amount,
      occasion: `Kicko payout ${payout.id}`,
    });

    // Scoped on status='pending' so this can't double-pay a row another
    // process already resolved between the select above and this update.
    const { data: resolved } = await supabase
      .from("payouts")
      .update(
        result.status === "success"
          ? { status: "paid", resolved_at: new Date().toISOString(), provider_reference: result.providerReference }
          : { status: "failed", failure_reason: result.failureReason ?? "Payout failed.", provider_reference: result.providerReference }
      )
      .eq("id", payout.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (resolved) {
      const venueName = venue.name ?? "your venue";
      const failureReason = result.failureReason ?? "needs attention";
      await notify(
        result.status === "success"
          ? { userId: payout.owner_id, type: "payout_paid", title: "Payout sent", body: `${venueName} · KES ${payout.amount.toLocaleString()}`, link: "/owner/payments" }
          : {
              userId: payout.owner_id,
              type: "payout_failed",
              title: "Payout failed",
              body: `${venueName} · KES ${payout.amount.toLocaleString()} — ${failureReason}`,
              link: "/owner/payments",
            }
      );

      const owner = payout.owner;
      if (owner?.email) {
        if (result.status === "success") {
          await sendTemplatedEmail("payout_paid", owner.email, {
            venueName,
            amount: `KES ${payout.amount.toLocaleString()}`,
            payoutHistoryUrl: `${FRONTEND_URL}/owner/payments`,
            manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
          });
        } else {
          await sendTemplatedEmail("payout_failed", owner.email, {
            venueName,
            amount: `KES ${payout.amount.toLocaleString()}`,
            reason: failureReason,
            payoutSettingsUrl: `${FRONTEND_URL}/owner/venues/${payout.venue_id}/edit`,
            manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
          });
        }
      }
      if (owner?.phone) {
        await sendSms({
          to: owner.phone,
          message:
            result.status === "success"
              ? `Kicko: KES ${payout.amount.toLocaleString()} payout for ${venueName} sent to your M-Pesa.`
              : `Kicko: payout of KES ${payout.amount.toLocaleString()} for ${venueName} failed — ${failureReason}. Check your dashboard.`,
        });
      }
    }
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
