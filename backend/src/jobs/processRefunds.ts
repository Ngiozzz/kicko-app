import { supabase } from "../config/supabase.js";
import { activePaymentProvider } from "../services/stk.service.js";
import { createRefund, fetchRefund, PaystackError } from "../services/paystack.service.js";
import { notify } from "../services/notifications.service.js";
import { sendSms } from "../services/sms.service.js";
import { warnAdmins } from "../services/adminAlerts.service.js";

const CHECK_INTERVAL_MS = 60_000;
// A send whose outcome we never heard back about (network dropped mid-call)
// is only looked up on Paystack after this long, so we don't race it.
const ORPHAN_AFTER_MS = 2 * 60 * 1000;

type RefundRow = {
  id: string;
  booking_id: string | null;
  session_participant_id: string | null;
  payer_id: string | null;
  payment_id: string | null;
  amount: number;
  pct: number;
  requested_by: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  reason: string | null;
  status: string;
  provider_reference: string | null;
  sent_at: string | null;
};
type PaymentRow = { id: string; payer_id: string; amount: number; provider: string; provider_reference: string | null; phone_number: string; purpose: string };

/**
 * The status a newly owed refund is written with. With real collections it
 * starts 'approved' (owed) and this job sends it; in local development
 * (stub payments) no money ever came in, so it's 'completed' straight away
 * as before.
 */
export function refundStartStatus(): "approved" | "completed" {
  return activePaymentProvider() === "paystack" ? "approved" : "completed";
}

type RefundPart = { payment: PaymentRow; amount: number };

/**
 * Which payments this refund goes back against, and how much to each. Usually
 * one payment covers it. Someone who paid a share and then a top-up is owed
 * one amount bigger than either, and Paystack only refunds a payment up to
 * its own size, so that is spread over both. Null if it can't be covered.
 */
async function matchPayments(refund: RefundRow): Promise<RefundPart[] | null> {
  let query = supabase.from("payments").select("id, payer_id, amount, provider, provider_reference, phone_number, purpose").eq("status", "success");
  if (refund.session_participant_id) query = query.eq("session_participant_id", refund.session_participant_id);
  else if (refund.booking_id) {
    query = query.eq("booking_id", refund.booking_id);
    if (refund.payer_id) query = query.eq("payer_id", refund.payer_id);
  } else return null;

  const { data: payments } = await query;
  if (!payments?.length) return null;

  const { data: used } = await supabase
    .from("refunds")
    .select("payment_id, amount")
    .in("payment_id", payments.map((p) => p.id))
    .in("status", ["approved", "processing", "completed"])
    .neq("id", refund.id);
  const refundedFrom = new Map<string, number>();
  for (const u of used ?? []) refundedFrom.set(u.payment_id!, (refundedFrom.get(u.payment_id!) ?? 0) + Number(u.amount));

  const candidates = payments
    .map((p) => ({ p: p as PaymentRow, left: Number(p.amount) - (refundedFrom.get(p.id) ?? 0) }))
    .sort((a, b) => b.left - a.left);

  const parts: RefundPart[] = [];
  let toCover = Math.round(Number(refund.amount) * 100);
  for (const { p, left } of candidates) {
    const take = Math.min(toCover, Math.round(left * 100));
    if (take <= 0) break;
    parts.push({ payment: p, amount: take / 100 });
    toCover -= take;
  }
  return toCover === 0 && parts.length ? parts : null;
}

async function failRefund(refund: RefundRow, reason: string) {
  await supabase.from("refunds").update({ status: "failed", failure_reason: reason }).eq("id", refund.id).in("status", ["approved", "processing"]);
  await warnAdmins("Refunds need attention", `A KES ${Number(refund.amount).toLocaleString()} refund couldn't be sent: ${reason}`);
}

async function completeRefund(refundId: string) {
  const { data: refund } = await supabase
    .from("refunds")
    .update({ status: "completed", resolved_at: new Date().toISOString() })
    .eq("id", refundId)
    .eq("status", "processing")
    .select("amount, payer_id, payment:payments(payer_id, phone_number)")
    .maybeSingle<{ amount: number; payer_id: string | null; payment: { payer_id: string; phone_number: string } | null }>();
  if (!refund) return;
  const payerId = refund.payer_id ?? refund.payment?.payer_id;
  const amount = `KES ${Number(refund.amount).toLocaleString()}`;
  if (payerId) await notify({ userId: payerId, type: "refund_sent", title: "Refund sent", body: `${amount} is on its way back to your M-Pesa.`, link: "/player/bookings" });
  if (refund.payment?.phone_number) await sendSms({ to: refund.payment.phone_number, message: `Kicko: your refund of ${amount} has been sent back to your M-Pesa.` });
}

/** Owed refunds: claim each one, then ask Paystack to send it. */
async function sendOwed() {
  const { data: owed } = await supabase.from("refunds").select("*").eq("status", "approved").is("provider_reference", null).order("created_at").limit(50).returns<RefundRow[]>();
  for (const refund of owed ?? []) {
    let parts: RefundPart[] | null;
    if (refund.payment_id) {
      const { data } = await supabase.from("payments").select("id, payer_id, amount, provider, provider_reference, phone_number, purpose").eq("id", refund.payment_id).maybeSingle<PaymentRow>();
      parts = data && [{ payment: data, amount: Number(refund.amount) }];
    } else parts = await matchPayments(refund);
    if (!parts) {
      await failRefund(refund, "No M-Pesa payment found to send it back against.");
      continue;
    }
    const [{ payment, amount }, ...rest] = parts;
    if (parts.some((p) => p.payment.provider !== "paystack" || !p.payment.provider_reference)) {
      await failRefund(refund, "That payment was made before real payments went live — refund it by hand.");
      continue;
    }

    // Claim: only one run may send this refund.
    const { data: claimed } = await supabase
      .from("refunds")
      .update({ status: "processing", payment_id: payment.id, payer_id: refund.payer_id ?? payment.payer_id, sent_at: new Date().toISOString() })
      .eq("id", refund.id)
      .eq("status", "approved")
      .is("provider_reference", null)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    if (rest.length) {
      // This row keeps the first part; the others get their own rows, sent on the next run.
      const { error: splitError } = await supabase.from("refunds").insert(
        rest.map((part) => ({
          booking_id: refund.booking_id,
          session_participant_id: refund.session_participant_id,
          payment_id: part.payment.id,
          payer_id: refund.payer_id ?? part.payment.payer_id,
          amount: part.amount,
          pct: refund.pct,
          reason: refund.reason,
          status: "approved",
          requested_by: refund.requested_by,
          resolved_by: refund.resolved_by,
          resolved_at: refund.resolved_at,
        }))
      );
      if (splitError) {
        console.error("split refund failed:", refund.id, splitError);
        await supabase.from("refunds").update({ status: "approved", payment_id: null, sent_at: null }).eq("id", refund.id).eq("status", "processing");
        continue;
      }
      const { error: shrinkError } = await supabase.from("refunds").update({ amount }).eq("id", refund.id);
      if (shrinkError) {
        await failRefund(refund, `Only KES ${amount.toLocaleString()} of this is still to be sent by hand; the rest is going out on its own.`);
        continue;
      }
      refund.amount = amount;
    }

    try {
      const sent = await createRefund({ transactionReference: payment.provider_reference!, amountKes: amount, note: refund.reason ?? "Kicko refund" });
      await supabase.from("refunds").update({ provider_reference: String(sent.id) }).eq("id", refund.id);
      if (sent.status === "processed") await completeRefund(refund.id);
      else if (sent.status === "failed") await failRefund(refund, sent.message || "Paystack refused the refund.");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/balance|insufficient/i.test(message)) {
        // Nothing sent: back to owed so a later run tries again.
        await supabase.from("refunds").update({ status: "approved", sent_at: null }).eq("id", refund.id).eq("status", "processing");
        await warnAdmins("Refunds need attention", "Paystack balance is too low to send refunds. They'll go out once it's topped up.");
      } else if (err instanceof PaystackError) {
        await failRefund(refund, message);
      }
      // Anything else (network): leave it processing; settleInFlight looks it up on Paystack.
    }
  }
}

/** Refunds sent to Paystack: ask how they're doing, and recover any whose send we never heard back from. */
async function settleInFlight() {
  const { data: inFlight } = await supabase.from("refunds").select("*").eq("status", "processing").returns<RefundRow[]>();
  for (const refund of inFlight ?? []) {
    try {
      if (refund.provider_reference) {
        const r = await fetchRefund(refund.provider_reference);
        if (r.status === "processed") await completeRefund(refund.id);
        else if (r.status === "failed") await failRefund(refund, r.message || "Paystack couldn't complete the refund.");
        else if (r.status === "needs-attention") await warnAdmins("Refunds need attention", `Paystack flagged a KES ${Number(refund.amount).toLocaleString()} refund as needing attention. Check it in the Paystack dashboard.`);
        continue;
      }
      if (refund.sent_at && Date.now() - new Date(refund.sent_at).getTime() < ORPHAN_AFTER_MS) continue;
      // Sent but no reference saved: did Paystack get it?
      const { data: payment } = await supabase.from("payments").select("provider_reference").eq("id", refund.payment_id!).maybeSingle();
      const res = await fetch(`https://api.paystack.co/refund?transaction=${encodeURIComponent(payment?.provider_reference ?? "")}`, {
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
      });
      const body = (await res.json().catch(() => null)) as { data?: { id: number; amount: number }[] } | null;
      const match = body?.data?.find((r) => r.amount === Math.round(Number(refund.amount) * 100));
      if (match) await supabase.from("refunds").update({ provider_reference: String(match.id) }).eq("id", refund.id);
      else await supabase.from("refunds").update({ status: "approved", sent_at: null }).eq("id", refund.id).eq("status", "processing");
    } catch (err) {
      console.error("settle refund failed:", refund.id, err);
    }
  }
}

/** Called by the Paystack webhook (payments.controller.ts) for refund.* events. */
export async function settleRefundFromWebhook(providerRefundId: string, outcome: "processed" | "failed", message?: string) {
  const { data: refund } = await supabase.from("refunds").select("*").eq("provider_reference", providerRefundId).eq("status", "processing").maybeSingle<RefundRow>();
  if (!refund) return;
  if (outcome === "processed") await completeRefund(refund.id);
  else await failRefund(refund, message || "Paystack couldn't complete the refund.");
}

let running = false;

export async function runProcessRefundsOnce() {
  // A slow run must not overlap the next one.
  if (running || activePaymentProvider() !== "paystack") return;
  running = true;
  try {
    await sendOwed();
    await settleInFlight();
  } catch (err) {
    console.error("runProcessRefundsOnce error:", err);
  } finally {
    running = false;
  }
}

export function startProcessRefundsJob() {
  runProcessRefundsOnce();
  setInterval(runProcessRefundsOnce, CHECK_INTERVAL_MS);
}
