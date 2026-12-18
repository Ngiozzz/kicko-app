import { returnPayment, splitCancelRefundId, isDuplicate } from "../services/returnPayment.service.js";
import { ensurePayout } from "../services/ensurePayout.service.js";
import type { Request, Response } from "express";
import { hasTelegram } from "../services/telegram.service.js";
import { splitInvite } from "../services/telegramMessages.js";
import { supabase } from "../config/supabase.js";
import { computeFeeInclusiveRefund, computeServiceFee, computeSessionSplit, computeRefundPct, wholeHoursBetween, MAX_BOOKING_HOURS } from "../services/pricing.service.js";
import { getPlatformSettings, type PlatformSettings } from "../services/settings.service.js";
import { refundStartStatus } from "../jobs/processRefunds.js";
import { initiateStkPush, StkPushError, type StkPushResult } from "../services/stk.service.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { sendSms } from "../services/sms.service.js";
import { isGameLocked, LOCKED_GAME_ERROR } from "../services/matchCode.service.js";
import { mayMessageInvite, messageName } from "../services/inviteMessages.service.js";
import { findPlayerByPhone } from "../services/phone.service.js";
import { rosterUser } from "../services/rosterUser.service.js";
import { attachVenueCheckIns } from "./checkin.controller.js";

const EXCLUSION_VIOLATION = "23P01";
// An unpaid solo booking holds its slot until the M-Pesa prompt runs out, so
// one player can only have this many at once.
const MAX_UNPAID_BOOKINGS = 3;
// Unpaid bookings are released within 30 minutes (jobs/reconcilePayments.ts).
// One older than this is stuck, and shouldn't lock its player out.
const UNPAID_COUNTS_FOR_MS = 60 * 60_000;
const VENUE_COLUMNS = "id, name, location, sport, photos, price_peak, price_off_peak, owner_id, status, place_id, lat, lng, directions_note";
const BOOKING_SELECT = `*, venue:venues(${VENUE_COLUMNS})`;
// Two FKs into users (user_id, invited_by) — must name the one we mean, same
// disambiguation session_participants needs.
const BOOKING_PARTICIPANT_SELECT = "*, user:users!booking_participants_user_id_fkey(id, name, email, phone)";

const PARTICIPANT_COUNTS: Record<string, number> = { singles: 2, doubles: 4 };

function hoursToKickoff(booking: { start_at: string }): number {
  return (new Date(booking.start_at).getTime() - Date.now()) / (1000 * 60 * 60);
}

async function getBookingParticipants(bookingId: string) {
  return supabase.from("booking_participants").select(BOOKING_PARTICIPANT_SELECT).eq("booking_id", bookingId);
}

function shapeParticipant(row: any, viewerId: string) {
  return {
    id: row.id,
    booking_id: row.booking_id,
    is_organizer: row.is_organizer,
    status: row.status,
    share_amount: row.share_amount,
    paid: row.paid,
    paid_amount: row.paid_amount,
    user: rosterUser(row, viewerId),
  };
}

/** A caller can see/act on a split booking if they organized it, are one of its named participants, or (like an open session) it's publicly open with a spot still to claim — no blind-roster rule either way, since everyone in a fixed 2/4-person group already knows who else is in it. */
async function loadAccessibleBooking(bookingId: string, userId: string) {
  const { data: booking, error } = await supabase.from("bookings").select(BOOKING_SELECT).eq("id", bookingId).maybeSingle();
  if (error || !booking) return { booking: null, error };
  if (booking.player_id === userId) return { booking, error: null };
  const { data: participant } = await supabase.from("booking_participants").select("id").eq("booking_id", bookingId).eq("user_id", userId).maybeSingle();
  if (participant) return { booking, error: null };
  if (booking.booking_type === "split" && booking.is_open && booking.status === "pending_payment") return { booking, error: null };
  return { booking: null, error: null };
}

/** Refunds every split-booking participant who's paid something — a single failure is logged, not fatal to the rest. `onlyMissing` skips anyone who already has a refund. Returns how many it added. Mirrors sessions.controller.ts's refundAllPaidParticipants. */
async function refundAllPaidBookingParticipants(booking: { id: string; start_at: string; created_at: string; is_walk_in: boolean }, reason: string, settings: PlatformSettings, onlyMissing = false): Promise<number> {
  let added = 0;
  const { data: participants } = await getBookingParticipants(booking.id);
  for (const participant of participants ?? []) {
    if (!participant.paid || participant.paid_amount <= 0) continue;
    const refundAmount = computeFeeInclusiveRefund(participant.paid_amount, booking.is_walk_in, hoursToKickoff(booking), settings);
    if (refundAmount <= 0) continue;
    // A share that landed during the cancellation may already be going back whole (returnPayment).
    if (participant.user?.id) {
      const { data: kept, error: keptError } = await supabase.from("payments").select("id").eq("booking_id", booking.id).eq("payer_id", participant.user.id).eq("status", "success").limit(1);
      if (!keptError && !kept?.length) continue;
    }
    if (onlyMissing) {
      const { data: earlier, error: earlierError } = await supabase.from("refunds").select("id").eq("booking_id", booking.id).eq("payer_id", participant.user?.id ?? "").limit(1);
      if (earlierError || earlier?.length) continue;
    }
    const { error } = await supabase.from("refunds").insert({
      // Same id as a late payment's return (applySplitPayment), so only one of them is kept.
      ...(participant.user?.id ? { id: splitCancelRefundId(booking.id, participant.user.id) } : {}),
      booking_id: booking.id,
      amount: refundAmount,
      pct: computeRefundPct(booking.is_walk_in, hoursToKickoff(booking), settings),
      reason: `${reason} (${participant.user?.name ?? "participant"})`,
      payer_id: participant.user?.id ?? null,
      status: refundStartStatus(),
      resolved_at: new Date().toISOString(),
    });
    if (isDuplicate(error)) continue;
    if (error) console.error(`refundAllPaidBookingParticipants: failed for participant ${participant.id}`, error);
    else added++;
  }
  return added;
}

/** Adds refunds a cancelled booking still owes because the server stopped partway through cancelling it. */
export async function repairBookingCancellation(booking: any): Promise<string | null> {
  if (booking.booking_type === "split") {
    const added = await refundAllPaidBookingParticipants(booking, "Booking cancelled", await getPlatformSettings(), true);
    return added ? `added ${added} missing refund(s)` : null;
  }
  if (booking.booking_type !== "individual" || !(Number(booking.refund_amount) > 0)) return null;
  const { data: refunds, error } = await supabase.from("refunds").select("id").eq("booking_id", booking.id).limit(1);
  if (error || refunds?.length) return null;
  const { error: insertError } = await supabase.from("refunds").insert({
    booking_id: booking.id,
    amount: booking.refund_amount,
    pct: booking.refund_pct ?? 100,
    reason: "Player cancellation",
    payer_id: booking.player_id,
    status: refundStartStatus(),
    resolved_at: new Date().toISOString(),
  });
  return insertError ? null : "added the missing refund";
}

/** The split booking half of payments.controller.ts#repairPayment. */
export async function repairSplitPayment(payment: { id: string; payer_id: string; amount: number; booking_id: string }): Promise<string | null> {
  const { data: participant } = await supabase.from("booking_participants").select("paid").eq("booking_id", payment.booking_id).eq("user_id", payment.payer_id).maybeSingle();
  if (!participant) return null;
  if (!participant.paid) {
    const { wasReturned } = await applySplitPayment(payment);
    return wasReturned ? "returned the money" : "counted the player's share";
  }
  const { booking, funded } = await recomputeSplitBookingFunding(payment.booking_id);
  if (!booking || !funded) return null;
  const added = await ensurePayout({ booking_id: booking.id, venue_id: booking.venue_id, owner_id: booking.venue.owner_id, amount: booking.subtotal });
  return added ? "added the missing payout" : null;
}

/** Whether this new solo booking is within its player's unpaid limit. Run after saving it, so bookings started at the same moment see each other. */
async function withinUnpaidLimit(playerId: string, bookingId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("bookings")
    .select("id")
    .eq("player_id", playerId)
    .eq("booking_type", "individual")
    .eq("status", "pending_payment")
    .gte("created_at", new Date(Date.now() - UNPAID_COUNTS_FOR_MS).toISOString())
    .order("created_at")
    .order("id")
    .limit(MAX_UNPAID_BOOKINGS);
  if (error) throw error;
  return data.length < MAX_UNPAID_BOOKINGS || data.some((b) => b.id === bookingId);
}

/** Shared by the organizer's own cancel action, a declined invite, and the auto-expiry job. Claims the cancellation first so it can't cross with a last payment; returns null if the booking had moved on. */
export async function finalizeSplitBookingCancellation(booking: any, reason: string) {
  const settings = await getPlatformSettings();
  const { data: claimed } = await supabase
    .from("bookings")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", booking.id)
    .eq("status", booking.status)
    .select("id");
  if (!claimed?.length) return null;
  await refundAllPaidBookingParticipants(booking, reason, settings);
  await supabase.from("payouts").delete().eq("booking_id", booking.id).eq("status", "pending");

  const anyPaid = (await getBookingParticipants(booking.id)).data?.some((p) => p.paid_amount > 0) ?? false;
  const { data: updated } = await supabase
    .from("bookings")
    .update({ payment_status: anyPaid ? "refunded" : "unpaid" })
    .eq("id", booking.id)
    .select(BOOKING_SELECT)
    .single();
  if (!updated) return updated;

  const { data: participants } = await getBookingParticipants(booking.id);
  const organizerName = participants?.find((p) => p.is_organizer)?.user?.name ?? "the organizer";
  for (const p of participants ?? []) {
    // An 'open' slot never had anyone in it — nothing to notify. Declined/
    // removed participants already know; only accepted/invited real people
    // need telling.
    if (!p.user || p.status === "declined" || p.status === "removed" || p.status === "open") continue;
    await notify({ userId: p.user.id, type: "booking_cancelled", title: "Booking cancelled", body: `${updated.venue.name} — ${reason}`, link: `/player/bookings/${booking.id}` });
    if (p.user.email) {
      await sendTemplatedEmail("booking_cancelled", p.user.email, {
        venueName: updated.venue.name,
        refundLine: reason,
        organizerName,
        browseUrl: `${FRONTEND_URL}/player/explore`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
  }
  return updated;
}

/** Called from payments.controller.ts once a split_share payment has come in. Returns the money in full if the booking was cancelled, or the share already paid, while the M-Pesa prompt was open. */
export async function applySplitPayment(payment: { id: string; payer_id: string; amount: number; booking_id: string }): Promise<{ booking: any; funded: boolean; wasReturned: boolean }> {
  const { data: booking } = await supabase.from("bookings").select(BOOKING_SELECT).eq("id", payment.booking_id).maybeSingle();
  if (!booking) return { booking: null, funded: false, wasReturned: false };
  if (booking.status === "cancelled") {
    await returnPayment(payment, "The booking was cancelled before your payment came in.");
    return { booking, funded: false, wasReturned: true };
  }
  const { data: marked, error } = await supabase
    .from("booking_participants")
    .update({ paid: true, paid_amount: payment.amount })
    .eq("booking_id", payment.booking_id)
    .eq("user_id", payment.payer_id)
    .eq("paid", false)
    .select("id");
  if (!error && !marked?.length) {
    await returnPayment(payment, "You had already paid your share.");
    return { booking, funded: booking.status === "confirmed", wasReturned: true };
  }

  const outcome = await recomputeSplitBookingFunding(payment.booking_id);
  if (outcome.booking?.status !== "cancelled") return { ...outcome, wasReturned: false };
  // Cancelled while this was settling. Give it back unless the cancellation
  // refunds this player: the shared refund id lets only one of them through.
  await returnPayment(payment, "The booking was cancelled before your payment came in.", splitCancelRefundId(payment.booking_id, payment.payer_id));
  return { ...outcome, wasReturned: true };
}

/** Recomputes whether every accepted participant has now paid and, if so, confirms the booking. Mirrors sessions.controller.ts#recomputeSessionFunding, but far simpler: the booking row already exists (created up front, not materialized on funding), so this only ever flips status, never inserts one. */
async function recomputeSplitBookingFunding(bookingId: string) {
  const { data: booking } = await supabase.from("bookings").select(BOOKING_SELECT).eq("id", bookingId).maybeSingle();
  if (!booking) return { booking: null, funded: false };
  if (booking.status !== "pending_payment") return { booking, funded: booking.status === "confirmed" };

  const rows = (await getBookingParticipants(bookingId)).data ?? [];
  // Funded means every seat is both filled AND paid — a still-pending
  // invite or an unclaimed open slot must block this exactly like an
  // unpaid accepted participant does, otherwise a doubles booking could
  // confirm one player short just because the other three already paid.
  const stillFilling = rows.some((p) => p.status === "invited" || p.status === "open");
  const accepted = rows.filter((p) => p.status === "accepted");
  const allPaid = !stillFilling && accepted.length > 0 && accepted.every((p) => p.paid);
  if (!allPaid) return { booking, funded: false };

  const { data: updated, error } = await supabase
    .from("bookings")
    .update({ status: "confirmed", payment_status: "paid" })
    .eq("id", bookingId)
    .eq("status", "pending_payment")
    .select(BOOKING_SELECT)
    .single();
  if (error || !updated) return { booking, funded: false };

  await supabase.from("payouts").insert({ booking_id: updated.id, venue_id: updated.venue_id, owner_id: updated.venue.owner_id, amount: updated.subtotal, status: "pending" });

  const when = new Date(updated.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const organizerName = accepted.find((p) => p.is_organizer)?.user?.name ?? "the organizer";
  for (const p of accepted) {
    if (!p.user?.email) continue;
    await sendTemplatedEmail("booking_confirmed", p.user.email, {
      name: p.user.name,
      venueName: updated.venue.name,
      when,
      amount: `KES ${p.share_amount.toLocaleString()}`,
      organizerName,
      bookingUrl: `${FRONTEND_URL}/player/bookings/${updated.id}`,
      manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
    });
    await notify({ userId: p.user.id, type: "booking_confirmed", title: "Booking confirmed", body: `${updated.venue.name} · ${when}`, link: `/player/bookings/${updated.id}` });
  }

  const { data: staff } = await supabase.from("users").select("id, email").eq("venue_id", updated.venue_id).eq("role", "manager");
  const { data: owner } = await supabase.from("users").select("email").eq("id", updated.venue.owner_id).maybeSingle();
  for (const recipient of [{ id: updated.venue.owner_id, email: owner?.email, base: "/owner" }, ...(staff ?? []).map((s) => ({ id: s.id, email: s.email, base: "/manager" }))]) {
    await notify({ userId: recipient.id, type: "new_booking", title: "New booking", body: `${updated.venue.name} · ${when} · KES ${updated.subtotal.toLocaleString()}`, link: `${recipient.base}/bookings` });
    if (recipient.email) {
      await sendTemplatedEmail("new_booking", recipient.email, {
        venueName: updated.venue.name,
        when,
        amount: `KES ${updated.subtotal.toLocaleString()}`,
        dashboardUrl: `${FRONTEND_URL}${recipient.base === "/owner" ? "/owner/payments" : "/manager/bookings"}`,
        manageNotificationsUrl: `${FRONTEND_URL}${recipient.base}/settings`,
      });
    }
  }

  return { booking: updated, funded: true };
}

/** Individual booking: pick a slot, pay via STK push, auto-confirm on payment success. */
export async function createBooking(req: Request, res: Response) {
  if (req.user!.role !== "player") {
    return res.status(403).json({ error: "Only players can book venues." });
  }

  const { venue_id, start_at, end_at, phone_number, format } = req.body;
  if (typeof venue_id !== "string" || typeof start_at !== "string" || typeof end_at !== "string" || typeof phone_number !== "string" || !phone_number.trim()) {
    return res.status(400).json({ error: "venue_id, start_at, end_at, and phone_number are required." });
  }
  if (format !== undefined && format !== null && typeof format !== "string") {
    return res.status(400).json({ error: "format must be a string." });
  }

  const start = new Date(start_at);
  const end = new Date(end_at);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return res.status(400).json({ error: "Invalid booking time range." });
  }
  const hours = wholeHoursBetween(start, end);
  if (hours === null) return res.status(400).json({ error: `Bookings must be between 1 and ${MAX_BOOKING_HOURS} whole hours.` });
  if (start.getTime() < Date.now()) {
    return res.status(400).json({ error: "You can't book a slot in the past." });
  }

  const { data: venue, error: venueError } = await supabase.from("venues").select(VENUE_COLUMNS).eq("id", venue_id).maybeSingle();
  if (venueError) return res.status(500).json({ error: "Could not load venue." });
  if (!venue || venue.status !== "verified") return res.status(404).json({ error: "Venue not found." });

  const settings = await getPlatformSettings();
  const subtotal = venue.price_peak * hours;
  const serviceFee = computeServiceFee(subtotal, settings.service_fee_tiers);
  const isWalkIn = start.toDateString() === new Date().toDateString();

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .insert({
      venue_id,
      player_id: req.user!.id,
      booking_type: "individual",
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      subtotal,
      service_fee: serviceFee,
      total_amount: subtotal + serviceFee,
      is_walk_in: isWalkIn,
      format: format ?? null,
    })
    .select(BOOKING_SELECT)
    .single();

  if (bookingError) {
    if (bookingError.code === EXCLUSION_VIOLATION) {
      return res.status(409).json({ error: "That slot was just taken. Pick another." });
    }
    return res.status(500).json({ error: "Could not create booking." });
  }

  let stk: StkPushResult;
  try {
    if (!(await withinUnpaidLimit(req.user!.id, booking.id))) {
      await supabase.from("bookings").delete().eq("id", booking.id);
      return res.status(409).json({ error: `You already have ${MAX_UNPAID_BOOKINGS} bookings waiting for payment. Pay for one, cancel one, or wait a few minutes and try again.` });
    }
    stk = await initiateStkPush({ phoneNumber: phone_number, amount: booking.total_amount, accountReference: booking.id, email: req.user!.email, payerId: req.user!.id });
  } catch (err) {
    await supabase.from("bookings").delete().eq("id", booking.id);
    if (err instanceof StkPushError) return res.status(400).json({ error: err.message });
    console.error("initiateStkPush failed:", err);
    return res.status(502).json({ error: "Could not start M-Pesa payment. Try again." });
  }

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      booking_id: booking.id,
      payer_id: req.user!.id,
      purpose: "booking",
      amount: booking.total_amount,
      phone_number,
      save_phone: req.body?.save_phone === true,
      provider: stk.provider,

      provider_reference: stk.providerReference,
      status: "pending",
    })
    .select()
    .single();

  if (paymentError) return res.status(500).json({ error: "Could not start payment." });

  res.status(201).json({ booking, payment });
}

/**
 * Split booking: a fixed-size, mostly-known group (tennis singles = 2
 * total players, doubles = 4) splits one venue slot's cost. The organizer
 * names who else is playing by phone up front — no invite link needed for
 * a named slot, no strangers, no home/away sides. A slot can also be left
 * `null` ("open") instead of named, if the organizer doesn't have that
 * many players yet — any logged-in player can then claim it directly (see
 * claimOpenBookingSlot), same idea as an open session, just for a fixed-
 * size group instead of an open-ended squad. Every named phone must
 * already belong to a Kicko player account; if any doesn't, nothing is
 * created.
 */
export async function createSplitBooking(req: Request, res: Response) {
  if (req.user!.role !== "player") return res.status(403).json({ error: "Only players can book venues." });

  const { venue_id, start_at, end_at, format, partner_phones } = req.body;
  const participantCount = PARTICIPANT_COUNTS[format];
  if (typeof venue_id !== "string" || typeof start_at !== "string" || typeof end_at !== "string" || !participantCount) {
    return res.status(400).json({ error: "venue_id, start_at, end_at, and a format of 'singles' or 'doubles' are required." });
  }
  if (
    !Array.isArray(partner_phones) ||
    partner_phones.length !== participantCount - 1 ||
    partner_phones.some((p) => p !== null && (typeof p !== "string" || !p.trim()))
  ) {
    return res.status(400).json({ error: `${format} needs exactly ${participantCount - 1} other player slot(s) — each one a phone number or left open.` });
  }

  const start = new Date(start_at);
  const end = new Date(end_at);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return res.status(400).json({ error: "Invalid booking time range." });
  }
  const hours = wholeHoursBetween(start, end);
  if (hours === null) return res.status(400).json({ error: `Bookings must be between 1 and ${MAX_BOOKING_HOURS} whole hours.` });
  if (start.getTime() < Date.now()) return res.status(400).json({ error: "You can't book a slot in the past." });

  const { data: venue, error: venueError } = await supabase.from("venues").select(VENUE_COLUMNS).eq("id", venue_id).maybeSingle();
  if (venueError) return res.status(500).json({ error: "Could not load venue." });
  if (!venue || venue.status !== "verified") return res.status(404).json({ error: "Venue not found." });

  // Every named phone must resolve to a real, distinct Kicko player before
  // anything is created — no partial group, no anonymous placeholders. A
  // null entry is deliberately left open rather than named.
  const partners: { id: string; name: string; phone: string | null; email: string | null }[] = [];
  const openSlotCount = partner_phones.filter((p) => p === null).length;
  for (const phone of partner_phones) {
    if (phone === null) continue;
    const { player: partner, status, error: lookupError } = await findPlayerByPhone(phone);
    if (!partner) return res.status(status).json({ error: status === 404 ? `No Kicko player found with phone ${phone.trim()}. They'll need an account first.` : `${phone.trim()}: ${lookupError}` });
    if (partner.id === req.user!.id || partners.some((p) => p.id === partner.id)) {
      return res.status(400).json({ error: "Each player can only be added once." });
    }
    partners.push(partner);
  }

  const settings = await getPlatformSettings();
  const subtotal = venue.price_peak * hours;
  const { perPersonShare, totalTarget } = computeSessionSplit(subtotal, participantCount, settings.service_fee_tiers);
  const isWalkInBooking = start.toDateString() === new Date().toDateString();

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .insert({
      venue_id,
      player_id: req.user!.id,
      booking_type: "split",
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      subtotal,
      service_fee: +(totalTarget - subtotal).toFixed(2),
      total_amount: totalTarget,
      is_walk_in: isWalkInBooking,
      is_open: openSlotCount > 0,
      payment_deadline: new Date(Date.now() + settings.session_pay_window_minutes * 60_000).toISOString(),
    })
    .select(BOOKING_SELECT)
    .single();

  if (bookingError) {
    if (bookingError.code === EXCLUSION_VIOLATION) return res.status(409).json({ error: "That slot was just taken. Pick another." });
    return res.status(500).json({ error: "Could not create booking." });
  }

  const { error: participantsError } = await supabase.from("booking_participants").insert([
    { booking_id: booking.id, user_id: req.user!.id, is_organizer: true, status: "accepted", share_amount: perPersonShare, responded_at: new Date().toISOString() },
    ...partners.map((p) => ({ booking_id: booking.id, user_id: p.id, is_organizer: false, status: "invited" as const, share_amount: perPersonShare, invited_by: req.user!.id })),
    ...Array.from({ length: openSlotCount }, () => ({ booking_id: booking.id, user_id: null, is_organizer: false, status: "open" as const, share_amount: perPersonShare })),
  ]);
  if (participantsError) {
    await supabase.from("bookings").delete().eq("id", booking.id);
    return res.status(500).json({ error: "Could not add the other players." });
  }

  const when = new Date(booking.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  for (const p of partners) {
    await notify({
      userId: p.id,
      type: "split_booking_invite",
      title: `${req.user!.name} invited you to split a booking`,
      body: `${venue.name} · ${when} · your share: KES ${perPersonShare.toLocaleString()}`,
      link: `/player/bookings/${booking.id}`,
      telegram: splitInvite({ bookingId: booking.id, inviterName: req.user!.name, venueName: venue.name, startAt: booking.start_at, share: perPersonShare }),
    });
    if (!(await mayMessageInvite(p.id, `/player/bookings/${booking.id}`))) continue;
    const inviterName = messageName(req.user!.name, "A player");
    // Players on Telegram get the invite there, with buttons: no SMS needed.
    if (p.phone && !(await hasTelegram(p.id))) {
      await sendSms({
        to: p.phone,
        message: `Kicko: ${inviterName} invited you to split a ${format} booking at ${venue.name} on ${when}. Your share: KES ${perPersonShare.toLocaleString()}. Open Kicko to accept and pay.`,
      });
    }
    if (p.email) {
      await sendTemplatedEmail("split_booking_invite", p.email, {
        inviterName,
        venueName: venue.name,
        when,
        shareAmount: `KES ${perPersonShare.toLocaleString()}`,
        acceptUrl: `${FRONTEND_URL}/player/bookings/${booking.id}`,
        declineUrl: `${FRONTEND_URL}/player/bookings/${booking.id}`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
  }

  const { data: participants } = await getBookingParticipants(booking.id);
  res.status(201).json({ booking, participants: (participants ?? []).map((p) => shapeParticipant(p, req.user!.id)) });
}

/** Lists the caller's own bookings, most recent first — both bookings they made and split bookings they're a named participant in. */
export async function listMyBookings(req: Request, res: Response) {
  const { data: participantRows } = await supabase.from("booking_participants").select("booking_id").eq("user_id", req.user!.id);
  const participantBookingIds = (participantRows ?? []).map((r) => r.booking_id);

  let query = supabase.from("bookings").select(BOOKING_SELECT);
  query = participantBookingIds.length > 0 ? query.or(`player_id.eq.${req.user!.id},id.in.(${participantBookingIds.join(",")})`) : query.eq("player_id", req.user!.id);
  const { data, error } = await query.order("start_at", { ascending: false });

  if (error) return res.status(500).json({ error: "Could not load bookings." });
  res.status(200).json({ bookings: data });
}

/**
 * The caller's own successful payments toward a booking, shaped as a
 * receipt: amount, the phone it came from (middle digits hidden) and the
 * provider reference to quote to support. Never other players' payments.
 */
async function loadMyReceipts(bookingId: string, userId: string) {
  const { data } = await supabase
    .from("payments")
    .select("id, amount, phone_number, provider, provider_reference, mpesa_receipt, completed_at")
    .eq("booking_id", bookingId)
    .eq("payer_id", userId)
    .eq("status", "success")
    .order("completed_at", { ascending: true });
  return (data ?? []).map((p) => {
    const digits = String(p.phone_number ?? "").replace(/\D/g, "");
    return {
      id: p.id as string,
      amount: Number(p.amount),
      phone: digits.length >= 9 ? `${digits.slice(0, 4)} ••• ${digits.slice(-3)}` : (p.phone_number as string),
      method: "M-Pesa",
      reference: p.provider_reference as string | null,
      mpesa_code: p.mpesa_receipt as string | null,
      paid_at: p.completed_at as string | null,
    };
  });
}

/** Fetches a single booking — must belong to the caller, either as the one who made it or (for a split booking) as one of its named participants. */
export async function getMyBooking(req: Request, res: Response) {
  const { booking, error } = await loadAccessibleBooking(req.params.id, req.user!.id);
  if (error) return res.status(500).json({ error: "Could not load booking." });
  if (!booking) return res.status(404).json({ error: "Booking not found." });

  const my_payments = await loadMyReceipts(booking.id, req.user!.id);
  if (booking.booking_type !== "split") return res.status(200).json({ booking, my_payments });

  const { data: participants } = await getBookingParticipants(booking.id);
  const shaped = (participants ?? []).map((p) => shapeParticipant(p, req.user!.id));
  const myParticipant = shaped.find((p) => p.user?.id === req.user!.id) ?? null;
  res.status(200).json({
    booking,
    my_payments,
    participants: shaped,
    my_participant: myParticipant,
    is_organizer: booking.player_id === req.user!.id,
    can_claim_open_slot: !myParticipant && booking.is_open && booking.status === "pending_payment" && shaped.some((p) => p.status === "open"),
  });
}

/** Any logged-in player can claim an "open" (unnamed) slot in a publicly open split booking directly — no invite needed, same idea as joinOpenSession but for a fixed-size group instead of an open-ended side. */
export async function claimOpenBookingSlot(req: Request, res: Response) {
  const { data: booking, error: bookingError } = await supabase.from("bookings").select("*").eq("id", req.params.id).eq("booking_type", "split").maybeSingle();
  if (bookingError) return res.status(500).json({ error: "Could not load booking." });
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  if (!booking.is_open) return res.status(403).json({ error: "This booking isn't open to the public." });
  if (booking.status !== "pending_payment") return res.status(400).json({ error: "This booking isn't accepting new players anymore." });

  const { data: existing } = await supabase.from("booking_participants").select("id").eq("booking_id", booking.id).eq("user_id", req.user!.id).maybeSingle();
  if (existing) return res.status(400).json({ error: "You're already part of this booking." });

  const { data: openSlot } = await supabase.from("booking_participants").select("id").eq("booking_id", booking.id).eq("status", "open").limit(1).maybeSingle();
  if (!openSlot) return res.status(409).json({ error: "No open spot left — someone just took the last one." });

  // Re-checking status = 'open' at write time (not just at the read above)
  // is what makes this safe against two people claiming the same slot at
  // once: whichever request loses the race updates zero rows and .single()
  // surfaces that as an error instead of silently double-booking the spot.
  const { data: claimed, error: claimError } = await supabase
    .from("booking_participants")
    .update({ user_id: req.user!.id, status: "accepted", responded_at: new Date().toISOString() })
    .eq("id", openSlot.id)
    .eq("status", "open")
    .select(BOOKING_PARTICIPANT_SELECT)
    .single();
  if (claimError || !claimed) return res.status(409).json({ error: "That spot was just taken. Try another open game." });

  res.status(201).json({ booking, participant: shapeParticipant(claimed, req.user!.id) });
}

/**
 * Publicly browsable — every still-open split booking with a spot left to
 * claim, across every venue, minus ones the caller's already part of.
 */
export async function listOpenSplitBookings(req: Request, res: Response) {
  const { data: bookings, error } = await supabase
    .from("bookings")
    .select(BOOKING_SELECT)
    .eq("booking_type", "split")
    .eq("is_open", true)
    .eq("status", "pending_payment")
    .order("start_at", { ascending: true });
  if (error) return res.status(500).json({ error: "Could not load open bookings." });

  const results = [];
  for (const booking of bookings ?? []) {
    const { data: participants } = await getBookingParticipants(booking.id);
    const rows = participants ?? [];
    const alreadyIn = rows.some((p) => p.user?.id === req.user!.id);
    const openCount = rows.filter((p) => p.status === "open").length;
    if (alreadyIn || openCount === 0) continue;
    if (new Date(booking.start_at).getTime() <= Date.now()) continue;
    // Every slot's share is set when the booking is made, fee included.
    const share = rows.find((p) => p.status === "open")?.share_amount ?? null;
    results.push({ booking, open_slots: openCount, total_players: rows.length, share_amount: share });
  }
  res.status(200).json({ bookings: results });
}

/** Cancels a booking. If it was paid, auto-refunds per the tiered policy. */
export async function cancelMyBooking(req: Request, res: Response) {
  const { data: booking, error: fetchError } = await supabase
    .from("bookings")
    .select("*")
    .eq("id", req.params.id)
    .eq("player_id", req.user!.id)
    .maybeSingle();

  if (fetchError) return res.status(500).json({ error: "Could not load booking." });
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  if (booking.status === "cancelled" || booking.status === "completed") {
    return res.status(400).json({ error: `Booking is already ${booking.status}.` });
  }
  if (await isGameLocked(booking.session_id ? { sessionId: booking.session_id } : { bookingId: booking.id })) {
    return res.status(400).json({ error: LOCKED_GAME_ERROR });
  }

  // A group game's booking only exists because everyone paid their share, and
  // that money is recorded per player on the session. Cancelling it here would
  // free the pitch while the game still looked paid, with nobody refunded.
  if (booking.booking_type === "session" || booking.session_id) {
    return res.status(400).json({ error: "Everyone in this group game has paid, so it can't be cancelled like an ordinary booking. If it can't go ahead, contact support." });
  }

  // Split bookings don't have a single payer to refund — a fixed 2/4-person
  // group either all pays or the whole thing falls through, so cancelling
  // means refunding whoever (if anyone) already paid their own share.
  if (booking.booking_type === "split") {
    const updated = await finalizeSplitBookingCancellation(booking, "Cancelled by organizer");
    if (!updated) return res.status(409).json({ error: "This booking just changed. Refresh and try again." });
    return res.status(200).json({ booking: updated });
  }

  const settings = await getPlatformSettings();
  const hoursToKickoff = (new Date(booking.start_at).getTime() - Date.now()) / (1000 * 60 * 60);
  const wasPaid = booking.payment_status === "paid";
  const refundPct = wasPaid ? computeRefundPct(booking.is_walk_in, hoursToKickoff, settings) : 0;
  const refundAmount = wasPaid ? +(booking.subtotal * (refundPct / 100)).toFixed(2) : 0;

  const { data: updated, error: updateError } = await supabase
    .from("bookings")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: req.user!.id,
      payment_status: wasPaid ? (refundAmount >= booking.subtotal ? "refunded" : refundAmount > 0 ? "partially_refunded" : "paid") : "unpaid",
      refund_amount: wasPaid ? refundAmount : null,
      refund_pct: wasPaid ? refundPct : null,
    })
    .eq("id", booking.id)
    // Only if it's still as we read it: a payment landing right now changes what's owed.
    .eq("status", booking.status)
    .eq("payment_status", booking.payment_status)
    .select(BOOKING_SELECT)
    .maybeSingle();

  if (updateError) return res.status(500).json({ error: "Could not cancel booking." });
  if (!updated) return res.status(409).json({ error: "This booking just changed. Refresh and try again." });

  if (wasPaid && refundAmount > 0) {
    await supabase.from("refunds").insert({
      booking_id: booking.id,
      amount: refundAmount,
      pct: refundPct,
      reason: "Player cancellation",
      payer_id: booking.player_id,
      status: refundStartStatus(),
      requested_by: req.user!.id,
      resolved_by: req.user!.id,
      resolved_at: new Date().toISOString(),
    });
  }

  if (wasPaid) {
    // A payout may already exist for this booking (payment succeeded before
    // cancellation) — withdraw it since the venue never hosted the game.
    await supabase.from("payouts").delete().eq("booking_id", booking.id).eq("status", "pending");
  }

  const refundLine =
    wasPaid && refundAmount > 0
      ? `KES ${refundAmount.toLocaleString()} (${refundPct}%) will be refunded to your M-Pesa.`
      : "No refund applies to this booking.";

  await notify({
    userId: req.user!.id,
    type: "booking_cancelled",
    title: "Booking cancelled",
    body:
      wasPaid && refundAmount > 0
        ? `${updated.venue.name} · KES ${refundAmount.toLocaleString()} refunded (${refundPct}%)`
        : `${updated.venue.name}`,
    link: `/player/bookings/${booking.id}`,
  });
  if (req.user!.email) {
    await sendTemplatedEmail("booking_cancelled", req.user!.email, {
      venueName: updated.venue.name,
      refundLine,
      organizerName: req.user!.name,
      browseUrl: `${FRONTEND_URL}/player/explore`,
      manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
    });
  }

  res.status(200).json({ booking: updated });
}

/** A named participant accepts or declines their invite to a split booking. Declining is fixed-group-fatal — you can't play doubles with 3 — so it cancels the whole booking immediately, refunding anyone who'd already paid. */
export async function respondToSplitBookingInvite(req: Request, res: Response) {
  const { data: booking, error: bookingError } = await supabase.from("bookings").select("*").eq("id", req.params.id).eq("booking_type", "split").maybeSingle();
  if (bookingError) return res.status(500).json({ error: "Could not load booking." });
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  if (booking.status !== "pending_payment") return res.status(400).json({ error: "This booking isn't awaiting a response anymore." });

  const { accept } = req.body;
  if (typeof accept !== "boolean") return res.status(400).json({ error: "accept must be true or false." });

  const { data: participant, error: participantError } = await supabase
    .from("booking_participants")
    .select("*")
    .eq("booking_id", booking.id)
    .eq("user_id", req.user!.id)
    .eq("status", "invited")
    .maybeSingle();
  if (participantError) return res.status(500).json({ error: "Could not load your invite." });
  if (!participant) return res.status(404).json({ error: "You don't have a pending invite to this booking." });

  await supabase.from("booking_participants").update({ status: accept ? "accepted" : "declined", responded_at: new Date().toISOString() }).eq("id", participant.id);

  if (!accept) {
    const updated = await finalizeSplitBookingCancellation(booking, "An invited player declined");
    if (!updated) return res.status(409).json({ error: "This booking just changed. Refresh and try again." });
    return res.status(200).json({ booking: updated });
  }

  const { booking: refreshed } = await loadAccessibleBooking(booking.id, req.user!.id);
  res.status(200).json({ booking: refreshed });
}

/** A named, accepted participant pays their own share via M-Pesa STK push. */
export async function paySplitBookingShare(req: Request, res: Response) {
  const { data: booking, error: bookingError } = await supabase.from("bookings").select("*").eq("id", req.params.id).eq("booking_type", "split").maybeSingle();
  if (bookingError) return res.status(500).json({ error: "Could not load booking." });
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  if (booking.status !== "pending_payment") return res.status(400).json({ error: "This booking isn't awaiting payment anymore." });

  const { phone_number } = req.body;
  if (typeof phone_number !== "string" || !phone_number.trim()) return res.status(400).json({ error: "phone_number is required." });

  const { data: participant, error: participantError } = await supabase
    .from("booking_participants")
    .select("*")
    .eq("booking_id", booking.id)
    .eq("user_id", req.user!.id)
    .eq("status", "accepted")
    .maybeSingle();
  if (participantError) return res.status(500).json({ error: "Could not load your spot in this booking." });
  if (!participant) return res.status(404).json({ error: "You don't have an accepted spot in this booking." });
  if (participant.paid) return res.status(400).json({ error: "You've already paid your share." });

  let stk: StkPushResult;
  try {
    stk = await initiateStkPush({ phoneNumber: phone_number, amount: participant.share_amount, accountReference: booking.id, email: req.user!.email, payerId: req.user!.id });
  } catch (err) {
    if (err instanceof StkPushError) return res.status(400).json({ error: err.message });
    console.error("initiateStkPush failed:", err);
    return res.status(502).json({ error: "Could not start M-Pesa payment. Try again." });
  }
  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      booking_id: booking.id,
      payer_id: req.user!.id,
      purpose: "split_share",
      amount: participant.share_amount,
      phone_number,
      save_phone: req.body?.save_phone === true,
      provider: stk.provider,

      provider_reference: stk.providerReference,
      status: "pending",
    })
    .select()
    .single();
  if (paymentError) return res.status(500).json({ error: "Could not start payment." });

  res.status(201).json({ payment });
}

/** Owner view: every booking across the venues they own. Manager view: bookings for just the one venue they're assigned to. */
export async function listVenueBookings(req: Request, res: Response) {
  if (req.user!.role !== "owner" && req.user!.role !== "manager") {
    return res.status(403).json({ error: "Only venue owners and managers can view venue bookings." });
  }

  let venueIds: string[];
  if (req.user!.role === "manager") {
    venueIds = req.user!.venue_id ? [req.user!.venue_id] : [];
  } else {
    const { data: venues, error: venuesError } = await supabase.from("venues").select("id").eq("owner_id", req.user!.id);
    if (venuesError) return res.status(500).json({ error: "Could not load venues." });
    venueIds = (venues ?? []).map((v) => v.id);
  }

  if (venueIds.length === 0) return res.status(200).json({ bookings: [] });

  const { data, error } = await supabase
    .from("bookings")
    .select(
      `*, venue:venues(${VENUE_COLUMNS}), player:users!bookings_player_id_fkey(id, name, email, phone), payouts(status, amount), refunds(status, amount, pct)`
    )
    .in("venue_id", venueIds)
    .order("start_at", { ascending: false });

  if (error) return res.status(500).json({ error: "Could not load bookings." });
  res.status(200).json({ bookings: await attachMpesaCodes(await attachVenueCheckIns(data ?? [])) });
}

/**
 * Adds `mpesa_codes` to each venue booking: the M-Pesa confirmation codes of
 * the payments that paid for it, so an owner (or admin) can match a
 * player's quoted code to a booking. Only the codes — never who paid or from which phone.
 * A plain booking has one; a split booking or an open session has one per
 * payer (session payments hang off its participants, not the booking).
 */
export async function attachMpesaCodes<T extends { id: string; session_id?: string | null }>(bookings: T[]): Promise<(T & { mpesa_codes: string[] })[]> {
  const byBooking = new Map<string, string[]>();
  const add = (bookingId: string, code: string | null) => {
    if (!code) return;
    const list = byBooking.get(bookingId) ?? [];
    if (!list.includes(code)) list.push(code);
    byBooking.set(bookingId, list);
  };

  const bookingIds = bookings.map((b) => b.id);
  if (bookingIds.length) {
    const { data } = await supabase.from("payments").select("booking_id, mpesa_receipt").in("booking_id", bookingIds).eq("status", "success").not("mpesa_receipt", "is", null);
    for (const p of data ?? []) add(p.booking_id as string, p.mpesa_receipt as string);
  }

  const bookingBySession = new Map(bookings.filter((b) => b.session_id).map((b) => [b.session_id as string, b.id]));
  if (bookingBySession.size) {
    const { data: participants } = await supabase.from("session_participants").select("id, session_id").in("session_id", [...bookingBySession.keys()]);
    const sessionByParticipant = new Map((participants ?? []).map((p) => [p.id as string, p.session_id as string]));
    if (sessionByParticipant.size) {
      const { data } = await supabase
        .from("payments")
        .select("session_participant_id, mpesa_receipt")
        .in("session_participant_id", [...sessionByParticipant.keys()])
        .eq("status", "success")
        .not("mpesa_receipt", "is", null);
      for (const p of data ?? []) {
        const bookingId = bookingBySession.get(sessionByParticipant.get(p.session_participant_id as string) ?? "");
        if (bookingId) add(bookingId, p.mpesa_receipt as string);
      }
    }
  }

  return bookings.map((b) => ({ ...b, mpesa_codes: byBooking.get(b.id) ?? [] }));
}
