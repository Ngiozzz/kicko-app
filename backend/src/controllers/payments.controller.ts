import type { Request, Response } from "express";
import { kes } from "../services/telegramMessages.js";
import { sendTelegramRich, tgEscape } from "../services/telegram.service.js";
import { supabase } from "../config/supabase.js";
import { applySessionPayment, repairSessionPayment } from "./sessions.controller.js";
import { applySplitPayment, repairSplitPayment } from "./bookings.controller.js";
import { warnAdmins } from "../services/adminAlerts.service.js";
import { ensurePayout } from "../services/ensurePayout.service.js";
import { returnPayment, returnedMessage } from "../services/returnPayment.service.js";
import { confirmTournamentEntry } from "./tournaments.controller.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { sendSms } from "../services/sms.service.js";
import { saveVerifiedPhone } from "../services/phone.service.js";
import { activePaymentProvider } from "../services/stk.service.js";
import { finalizePayout } from "../jobs/resolvePayouts.js";
import { settleRefundFromWebhook } from "../jobs/processRefunds.js";
import { isValidWebhookSignature, PaystackError, toSubunits, verifyTransaction, type PaystackTransaction } from "../services/paystack.service.js";

type Payment = Record<string, any>;
type SettleResult = { status: number; body: unknown };
const result = (status: number, body: unknown): SettleResult => ({ status, body });

// A Paystack transaction still in one of these states may yet succeed — the
// payer just hasn't entered their PIN. "abandoned" also shows up before the
// payer acts, so it only counts as failed once the prompt is clearly dead.
const STILL_WAITING = new Set(["pending", "ongoing", "processing", "pay_offline", "send_otp"]);
const ABANDON_AFTER_MS = 5 * 60 * 1000;
// M-Pesa prompts expire within minutes, so one still "waiting" after this
// long is dead, and its slot goes back on sale. If the money does arrive
// later, settlePayment still handles it.
const GIVE_UP_AFTER_MS = 30 * 60 * 1000;

/**
 * Flips a pending payment to success exactly once, then confirms whatever
 * it was paying for. Both the Paystack webhook and the payer's own status
 * check can arrive for the same payment, so the flip is conditional on the
 * row still being pending — whoever loses the race just reads the result.
 * A payment we had given up on ('failed') can still come through late; that
 * money is real, so it settles the same way.
 */
async function settlePayment(payment: Payment, raw?: unknown, mpesaReceipt?: string | null): Promise<SettleResult> {
  const { data: claimed, error: claimError } = await supabase
    .from("payments")
    .update({
      status: "success",
      completed_at: new Date().toISOString(),
      ...(raw ? { raw_callback: raw } : {}),
      ...(mpesaReceipt ? { mpesa_receipt: mpesaReceipt } : {}),
    })
    .eq("id", payment.id)
    .in("status", ["pending", "failed"])
    .select("id");
  if (claimError) return result(500, { error: "Could not confirm payment." });
  if (!claimed?.length) return settledBody(payment);
  // The payer entered their M-Pesa PIN on this phone and said it's theirs: remember it, verified.
  if (payment.save_phone && payment.payer_id && payment.phone_number) {
    await saveVerifiedPhone(payment.payer_id, payment.phone_number, "mpesa").catch((err) => console.error("save phone after payment:", err));
  }
  const confirmed = await confirmPurpose({ ...payment, mpesa_receipt: mpesaReceipt ?? payment.mpesa_receipt ?? null });
  if (SHARE_PURPOSES.has(payment.purpose) && confirmed.status === 200) void telegramPaid(payment, mpesaReceipt ?? payment.mpesa_receipt ?? null, (confirmed.body as any)?.funded === true);
  return confirmed;
}

const SHARE_PURPOSES = new Set(["split_share", "session_share", "session_topup", "session_remainder"]);

/** "✅ Paid" on Telegram for players who connected it (they may have paid from the bot's button). */
async function telegramPaid(payment: Payment, receipt: string | null, funded: boolean) {
  let link = payment.booking_id ? `/player/bookings/${payment.booking_id}` : "/player/bookings";
  if (payment.session_participant_id) {
    const { data: part } = await supabase.from("session_participants").select("session_id").eq("id", payment.session_participant_id).maybeSingle();
    if (part) link = `/player/sessions/${part.session_id}`;
  }
  await sendTelegramRich(payment.payer_id, {
    text:
      `✅ <b>Paid ${tgEscape(kes(payment.amount))}</b>${receipt ? `
M-Pesa code: <code>${tgEscape(receipt)}</code>` : ""}

` +
      (funded ? "🎉 Everyone's paid. The game is booked!" : "We'll let you know once everyone has paid."),
    buttons: [[{ text: "Open in Kicko", app: link }]],
  });
}

/**
 * The M-Pesa code for a successful Paystack charge. Usually on the
 * transaction already; if a webhook arrives without it, ask Paystack once.
 */
async function receiptFor(tx: PaystackTransaction): Promise<string | null> {
  if (tx.receipt_number) return tx.receipt_number;
  try {
    return (await verifyTransaction(tx.reference)).receipt_number ?? null;
  } catch {
    return null;
  }
}

/** Adds the payment's M-Pesa code to a confirm response, so the "you're booked" screen can show it. */
async function withReceipt(paymentId: string, r: SettleResult): Promise<SettleResult> {
  if (r.status !== 200 || !r.body || typeof r.body !== "object") return r;
  const { data } = await supabase.from("payments").select("mpesa_receipt").eq("id", paymentId).maybeSingle();
  return { ...r, body: { ...(r.body as object), mpesa_receipt: data?.mpesa_receipt ?? null } };
}

/** The response for a payment that was already settled (by the webhook, usually). */
async function settledBody(payment: Payment): Promise<SettleResult> {
  const { data: fresh } = await supabase.from("payments").select("status").eq("id", payment.id).maybeSingle();
  if (fresh?.status === "cancelled") return returned(payment);
  if (payment.purpose === "booking" || payment.purpose === "split_share") {
    const { data: booking } = await supabase.from("bookings").select("*, venue:venues(id, name, owner_id, price_peak)").eq("id", payment.booking_id).maybeSingle();
    // Paid, but the booking isn't confirmed yet: another request is finishing
    // it now, or jobs/reconcilePayments.ts will. Keep the screen waiting.
    if (payment.purpose === "booking" && booking?.status === "pending_payment") return result(202, { pending: true });
    return result(200, payment.purpose === "booking" ? { booking } : { booking, funded: booking?.status === "confirmed" });
  }
  if (payment.purpose === "venue_photo_assist") {
    const { data: venue } = await supabase.from("venues").select("*").eq("id", payment.venue_id).maybeSingle();
    return result(200, { venue });
  }
  return result(200, { settled: true });
}

/** The payer's answer when their money came in but couldn't be used, and is on its way back. */
const returned = (payment: Payment) => result(409, { error: returnedMessage(payment.amount) });

async function confirmPurpose(payment: Payment): Promise<SettleResult> {
  if (payment.purpose === "booking") {
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .update({ status: "confirmed", payment_status: "paid" })
      .eq("id", payment.booking_id)
      .eq("status", "pending_payment")
      .select("*, venue:venues(id, name, owner_id, price_peak)")
      .maybeSingle();

    // Cancelled while the M-Pesa prompt was open: the slot may already be
    // someone else's, so the booking stays cancelled and the money goes back.
    if (!bookingError && !booking) {
      await returnPayment(payment as any, "The booking was cancelled before your payment came in.");
      return returned(payment);
    }
    if (bookingError || !booking) return result(500, { error: "Payment confirmed but the booking could not be updated." });

    await supabase.from("payouts").insert({
      booking_id: booking.id,
      venue_id: booking.venue_id,
      owner_id: booking.venue.owner_id,
      amount: booking.subtotal,
      status: "pending",
    });

    const when = new Date(booking.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    await notify({
      userId: payment.payer_id,
      type: "booking_confirmed",
      title: "Booking confirmed",
      body: `${booking.venue.name} · ${when}`,
      link: `/player/bookings/${booking.id}`,
    });

    const { data: player } = await supabase.from("users").select("name, email").eq("id", payment.payer_id).maybeSingle();
    if (player?.email) {
      await sendTemplatedEmail("booking_confirmed", player.email, {
        name: player.name,
        venueName: booking.venue.name,
        when,
        amount: `KES ${booking.total_amount.toLocaleString()}`,
        organizerName: player.name,
        bookingUrl: `${FRONTEND_URL}/player/bookings/${booking.id}`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
    await sendSms({
      to: payment.phone_number,
      message: `Kicko: your slot at ${booking.venue.name} on ${when} is confirmed. Paid KES ${booking.total_amount.toLocaleString()}${payment.mpesa_receipt ? ` (M-Pesa ${payment.mpesa_receipt})` : ""}.`,
    });

    // Owner and, if the venue has one, their assigned manager both run
    // day-to-day for this venue — both should know a slot just got booked.
    const { data: staff } = await supabase
      .from("users")
      .select("id, email")
      .eq("venue_id", booking.venue_id)
      .eq("role", "manager");
    const { data: owner } = await supabase.from("users").select("email").eq("id", booking.venue.owner_id).maybeSingle();
    const recipients = [{ id: booking.venue.owner_id, email: owner?.email, base: "/owner" }, ...(staff ?? []).map((s) => ({ id: s.id, email: s.email, base: "/manager" }))];
    for (const recipient of recipients) {
      await notify({
        userId: recipient.id,
        type: "new_booking",
        title: "New booking",
        body: `${booking.venue.name} · ${when} · KES ${booking.subtotal.toLocaleString()}`,
        link: `${recipient.base}/bookings`,
      });
      if (recipient.email) {
        await sendTemplatedEmail("new_booking", recipient.email, {
          venueName: booking.venue.name,
          when,
          amount: `KES ${booking.subtotal.toLocaleString()}`,
          dashboardUrl: `${FRONTEND_URL}${recipient.base === "/owner" ? "/owner/payments" : "/manager/bookings"}`,
          manageNotificationsUrl: `${FRONTEND_URL}${recipient.base}/settings`,
        });
      }
    }

    return result(200, { booking });
  }

  if (payment.purpose === "session_share" || payment.purpose === "session_topup" || payment.purpose === "session_remainder") {
    const { session, funded, wasReturned } = await applySessionPayment(payment as any);
    return wasReturned ? returned(payment) : result(200, { session, funded });
  }

  if (payment.purpose === "split_share") {
    const { booking, funded, wasReturned } = await applySplitPayment(payment as any);
    return wasReturned ? returned(payment) : result(200, { booking, funded });
  }

  if (payment.purpose === "tournament_entry") {
    const { registration } = await confirmTournamentEntry(payment.tournament_team_id);
    return result(200, { registration });
  }

  if (payment.purpose === "venue_photo_assist") {
    const { data: venue, error: venueError } = await supabase
      .from("venues")
      .update({ photo_assist_requested_at: new Date().toISOString() })
      .eq("id", payment.venue_id)
      .select("*")
      .single();
    if (venueError || !venue) return result(500, { error: "Payment confirmed but the venue could not be updated." });

    const { data: admins } = await supabase.from("users").select("id").in("role", ["admin", "ceo"]);
    for (const admin of admins ?? []) {
      await notify({
        userId: admin.id,
        type: "venue_photo_assist_requested",
        title: "Photo upload requested",
        body: `${venue.name} — owner paid KES ${Number(payment.amount).toLocaleString()} for admin to add photos`,
        link: `/admin-dashboard/venues/${venue.id}`,
      });
    }

    return result(200, { venue });
  }

  return { status: 200, body: { payment: { ...payment, status: "success" } } };
}

/**
 * Asks Paystack how a pending payment went and acts on the answer: settles
 * it, fails it, or answers 202 while the payer may still enter their PIN.
 */
export async function checkWithPaystack(payment: Payment): Promise<SettleResult> {
  const age = Date.now() - new Date(payment.initiated_at).getTime();
  let tx: PaystackTransaction;
  try {
    tx = await verifyTransaction(payment.provider_reference);
  } catch (err) {
    // Paystack never got this charge, so there's nothing to wait for.
    if (age > GIVE_UP_AFTER_MS && err instanceof PaystackError && /not found/i.test(err.message)) {
      await markFailed(payment);
      return result(400, { error: "The M-Pesa payment wasn't completed. Try again." });
    }
    // Not visible on Paystack's side yet, or Paystack is slow — keep waiting.
    return result(202, { pending: true });
  }

  if (tx.status === "success") {
    if (!amountMatches(payment, tx)) {
      console.error(`Paystack amount mismatch on payment ${payment.id}: expected ${toSubunits(payment.amount)} KES, got ${tx.amount} ${tx.currency}`);
      return result(400, { error: "This payment didn't match the amount due. Contact support." });
    }
    return withReceipt(payment.id, await settlePayment(payment, tx, await receiptFor(tx)));
  }

  const waiting = STILL_WAITING.has(tx.status) ? age <= GIVE_UP_AFTER_MS : tx.status === "abandoned" && age <= ABANDON_AFTER_MS;
  if (waiting) return result(202, { pending: true });

  await markFailed(payment, tx);
  return result(400, { error: tx.gateway_response || "The M-Pesa payment wasn't completed. Try again." });
}

/**
 * Finishes a payment that was recorded as received but whose booking, share
 * or payout was never completed, because the server stopped or the database
 * failed in between. Does nothing when everything is in order. Returns what
 * it fixed, if anything.
 */
export async function repairPayment(payment: Payment): Promise<string | null> {
  if (payment.purpose === "booking") {
    const { data: booking } = await supabase.from("bookings").select("id, status, payment_status, subtotal, venue_id, venue:venues(owner_id)").eq("id", payment.booking_id).maybeSingle<any>();
    if (!booking) return null;
    // "unpaid" tells this apart from a paid booking its player later cancelled.
    if (booking.status === "pending_payment" || (booking.status === "cancelled" && booking.payment_status === "unpaid")) {
      const r = await confirmPurpose(payment);
      if (r.status === 500) {
        await warnAdmins("A paid booking isn't confirmed", `KES ${Number(payment.amount).toLocaleString()} came in for booking ${booking.id}, but it can't be confirmed. Kicko keeps trying.`);
        return null;
      }
      return r.status === 409 ? "returned the money" : "confirmed the booking";
    }
    if (booking.status === "confirmed" && (await ensurePayout({ booking_id: booking.id, venue_id: booking.venue_id, owner_id: booking.venue.owner_id, amount: booking.subtotal }))) return "added the missing payout";
    return null;
  }
  if (payment.purpose === "split_share") return repairSplitPayment(payment as any);
  if (payment.session_participant_id) return repairSessionPayment(payment as any);
  return null;
}

async function markFailed(payment: Payment, raw?: unknown) {
  const { data: flipped } = await supabase
    .from("payments")
    .update({ status: "failed", completed_at: new Date().toISOString(), ...(raw ? { raw_callback: raw } : {}) })
    .eq("id", payment.id)
    .eq("status", "pending")
    .select("id");
  // A plain booking holds its slot from the moment it's created. If its only
  // payment failed, release the slot so the player (or anyone) can rebook it.
  if (flipped?.length && payment.purpose === "booking" && payment.booking_id) {
    await supabase
      .from("bookings")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", payment.booking_id)
      .eq("status", "pending_payment");
  }
}

function amountMatches(payment: Payment, tx: Pick<PaystackTransaction, "amount" | "currency">) {
  return tx.currency === "KES" && Number(tx.amount) === toSubunits(payment.amount);
}

/**
 * POST /api/payments/:id/confirm — the payer's "is it done yet?" check.
 *
 * Paystack payments: asks Paystack for the transaction's status and settles
 * it if it succeeded (the webhook normally beats us to it). Returns
 * { pending: true } with 202 while the payer still hasn't entered their PIN,
 * so screens poll this until it resolves.
 *
 * Stub payments (local development only): confirms immediately, standing in
 * for the phone prompt. Refused whenever PAYMENT_PROVIDER=paystack, so on the
 * live site nobody can mark their own payment paid.
 */
export async function confirmPayment(req: Request, res: Response) {
  const { data: payment, error: fetchError } = await supabase
    .from("payments")
    .select("*")
    .eq("id", req.params.id)
    .eq("payer_id", req.user!.id)
    .maybeSingle();

  if (fetchError) return res.status(500).json({ error: "Could not load payment." });
  if (!payment) return res.status(404).json({ error: "Payment not found." });

  if (payment.status === "success") {
    const r = await withReceipt(payment.id, await settledBody(payment));
    return res.status(r.status).json(r.body);
  }
  if (payment.status === "cancelled") return res.status(409).json({ error: returnedMessage(payment.amount) });
  if (payment.status !== "pending") return res.status(400).json({ error: `Payment ${payment.status}. Start it again to retry.` });

  if (payment.provider === "paystack") {
    const r = await checkWithPaystack(payment);
    return res.status(r.status).json(r.body);
  }

  if (activePaymentProvider() === "paystack") {
    return res.status(403).json({ error: "This payment can't be confirmed manually." });
  }
  const r = await settlePayment(payment);
  return res.status(r.status).json(r.body);
}

/**
 * POST /api/payments/paystack/webhook — Paystack calls this when a charge
 * finishes. Mounted with a raw body parser (app.ts) so the signature can be
 * checked against the exact bytes Paystack signed.
 */
export async function paystackWebhook(req: Request, res: Response) {
  const raw = req.body as Buffer;
  if (!Buffer.isBuffer(raw) || !isValidWebhookSignature(raw, req.header("x-paystack-signature"))) {
    return res.sendStatus(401);
  }

  let event: { event?: string; data?: PaystackTransaction };
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }

  // Acknowledge first: Paystack retries anything slow, and settling sends
  // emails/SMS. settlePayment is safe to run twice anyway.
  res.sendStatus(200);

  const tx = event.data;

  // Refunds finishing (data carries the refund's own id, not a reference).
  if (event.event === "refund.processed" || event.event === "refund.failed") {
    const refundId = (event.data as unknown as { id?: number | string } | undefined)?.id;
    if (refundId != null) {
      await settleRefundFromWebhook(String(refundId), event.event === "refund.processed" ? "processed" : "failed").catch((err) =>
        console.error("Paystack refund webhook failed:", err)
      );
    }
    return;
  }

  if (!tx?.reference) return;

  // Venue payouts (Paystack Transfers) finishing.
  if (event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") {
    if (!tx.reference.startsWith("kickopayout_")) return;
    try {
      const { data: payout } = await supabase.from("payouts").select("id").eq("provider_reference", tx.reference).eq("status", "pending").maybeSingle();
      if (!payout) return;
      await finalizePayout(
        payout.id,
        event.event === "transfer.success"
          ? { ok: true, reference: tx.reference }
          : { ok: false, reference: tx.reference, reason: tx.gateway_response || (event.event === "transfer.reversed" ? "The transfer was reversed." : "Paystack couldn't complete the transfer.") }
      );
    } catch (err) {
      console.error("Paystack transfer webhook failed:", err);
    }
    return;
  }

  if (event.event !== "charge.success" && event.event !== "charge.failed") return;

  try {
    const { data: payment } = await supabase.from("payments").select("*").eq("provider_reference", tx.reference).maybeSingle();
    const lateSuccess = payment?.status === "failed" && event.event === "charge.success";
    if (!payment || (payment.status !== "pending" && !lateSuccess)) return;

    if (event.event === "charge.success" && tx.status === "success") {
      if (!amountMatches(payment, tx)) {
        console.error(`Paystack webhook amount mismatch on payment ${payment.id}: expected ${toSubunits(payment.amount)} KES, got ${tx.amount} ${tx.currency}`);
        return;
      }
      await settlePayment(payment, event, await receiptFor(tx));
    } else if (event.event === "charge.failed") {
      await markFailed(payment, event);
    }
  } catch (err) {
    console.error("Paystack webhook processing failed:", err);
  }
}
