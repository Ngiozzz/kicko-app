import { createHash } from "node:crypto";
import { supabase } from "../config/supabase.js";
import { refundStartStatus } from "../jobs/processRefunds.js";
import { notify } from "./notifications.service.js";
import { warnAdmins } from "./adminAlerts.service.js";

type ReturnablePayment = { id: string; payer_id: string; amount: number; booking_id?: string | null; session_participant_id?: string | null };

export const returnedMessage = (amount: number) =>
  `This payment came in after the game was cancelled or already paid for, so your KES ${Number(amount).toLocaleString()} is being sent back in full.`;

/**
 * Sends a whole payment back, booking fee included, because it bought
 * nothing: the game was cancelled, the player had left, or it was already
 * paid for. The refund job does the sending.
 *
 * The payment moves from 'success' to 'cancelled', which means "received and
 * returned". That makes this safe to call twice, and keeps the money out of
 * every total that adds up successful payments.
 */
/**
 * One fixed refund id per player per split booking cancellation. A
 * cancellation and a payment landing during it can both decide to send that
 * player's money back; with the same id the database keeps only the first.
 */
export function splitCancelRefundId(bookingId: string, payerId: string): string {
  const h = createHash("sha256").update(`split-cancel:${bookingId}:${payerId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * One fixed refund id per payment when a group game is cancelled. The
 * cancellation's refund for that payment and a whole return of it (because it
 * landed while the game was being cancelled) share this id, so the database
 * keeps only whichever came first and the money can't go back twice.
 */
export function sessionCancelRefundId(paymentId: string): string {
  const h = createHash("sha256").update(`session-cancel:${paymentId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Postgres "already exists": the refund with this fixed id was recorded first by the other path. */
export const isDuplicate = (error: { code?: string } | null | undefined) => error?.code === "23505";

/** `refundId` is for a split booking cancelled while this payment settled: see splitCancelRefundId. */
export async function returnPayment(payment: ReturnablePayment, reason: string, refundId?: string): Promise<void> {
  const { data: claimed, error } = await supabase.from("payments").update({ status: "cancelled" }).eq("id", payment.id).eq("status", "success").select("id");
  if (!error && !claimed?.length) return;

  const { error: refundError } = error
    ? { error }
    : await supabase.from("refunds").insert({
        ...(payment.session_participant_id ? { session_participant_id: payment.session_participant_id } : { booking_id: payment.booking_id }),
        ...(refundId ? { id: refundId } : {}),
        payment_id: payment.id,
        payer_id: payment.payer_id,
        amount: payment.amount,
        pct: 100,
        reason,
        status: refundStartStatus(),
        resolved_at: new Date().toISOString(),
      });
  if (refundError && isDuplicate(refundError)) {
    // The cancellation already refunded this player, so this payment is kept and counted there.
    await supabase.from("payments").update({ status: "success" }).eq("id", payment.id).eq("status", "cancelled");
    return;
  }
  if (refundError) {
    console.error(`returnPayment: could not record the refund for payment ${payment.id}`, refundError);
    await supabase.from("payments").update({ status: "success" }).eq("id", payment.id).eq("status", "cancelled");
    await warnAdmins("Refunds need attention", `KES ${Number(payment.amount).toLocaleString()} has to go back to a player by hand (payment ${payment.id}): ${reason}`);
    return;
  }
  await notify({
    userId: payment.payer_id,
    type: "payment_returned",
    title: "Your payment is being sent back",
    body: `KES ${Number(payment.amount).toLocaleString()} in full. ${reason}`,
    link: "/player/bookings",
  });
}

/** Finishes a return that stopped between marking the payment and recording its refund. */
export async function repairReturnedPayment(payment: ReturnablePayment): Promise<string | null> {
  if (!payment.session_participant_id && !payment.booking_id) return null;
  const { data: refunds, error } = await supabase.from("refunds").select("id").eq("payment_id", payment.id).limit(1);
  if (error || refunds?.length) return null;
  await supabase.from("payments").update({ status: "success" }).eq("id", payment.id).eq("status", "cancelled");
  await returnPayment(payment, "It came in after the game was cancelled or already paid for.");
  return "finished returning the money";
}
