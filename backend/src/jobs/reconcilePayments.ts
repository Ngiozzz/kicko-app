import { supabase } from "../config/supabase.js";
import { checkWithPaystack, repairPayment } from "../controllers/payments.controller.js";
import { repairSessionCancellation } from "../controllers/sessions.controller.js";
import { repairBookingCancellation } from "../controllers/bookings.controller.js";
import { repairReturnedPayment } from "../services/returnPayment.service.js";

// Taking a payment is several steps: record the money, confirm the booking,
// owe the venue. If the server stops partway (a deploy, a crash), nothing
// else comes back to finish, so this does. It also asks Paystack about
// payments we never heard back on, in case its message was lost.

const CHECK_INTERVAL_MS = 60_000;
// Leave anything this fresh alone: the normal request is still working on it.
const SETTLING_MS = 2 * 60_000;
// Each run looks back a little; on startup and hourly, a whole day. Older
// than that is left for a person, who may already have sorted it out by hand.
const RECENT_MS = 20 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
// Long enough that no M-Pesa prompt for the booking can still be open.
const UNPAID_HOLD_MS = 30 * 60_000;
const FULL_SWEEP_EVERY_MS = 60 * 60_000;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

async function each<T extends { id: string }>(label: string, rows: T[] | null, fix: (row: T) => Promise<string | null>) {
  for (const row of rows ?? []) {
    try {
      const done = await fix(row);
      if (done) console.warn(`reconcile: ${label} ${row.id}: ${done}`);
    } catch (err) {
      console.error(`reconcile: ${label} ${row.id} failed:`, err);
    }
  }
}

/** Frees the slot of a solo booking with no payment under way, e.g. the server stopped before saving one. */
async function releaseUnpaidBooking(booking: { id: string }): Promise<string | null> {
  const { data: payments, error } = await supabase.from("payments").select("id").eq("booking_id", booking.id).in("status", ["pending", "success"]).limit(1);
  if (error || payments.length) return null;
  const { data: released } = await supabase.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", booking.id).eq("status", "pending_payment").select("id");
  return released?.length ? "released, nobody is paying for it" : null;
}

async function sweep(lookBackMs: number) {
  const [from, until] = [ago(lookBackMs), ago(SETTLING_MS)];

  // Always a full day: a payment leaves this list as soon as it has an answer.
  const { data: waiting } = await supabase.from("payments").select("*").eq("status", "pending").eq("provider", "paystack").not("provider_reference", "is", null).gte("initiated_at", ago(DAY_MS)).lte("initiated_at", until).order("initiated_at").limit(100);
  await each("payment", waiting, async (payment) => {
    const r = await checkWithPaystack(payment);
    return r.status === 202 ? null : r.status === 200 ? "settled, its Paystack message never arrived" : r.status === 409 ? "returned the money" : "closed, it was never paid";
  });

  const { data: unpaid } = await supabase.from("bookings").select("id").eq("booking_type", "individual").eq("status", "pending_payment").gte("end_at", ago(0)).lte("created_at", ago(UNPAID_HOLD_MS)).limit(1000);
  await each("booking", unpaid, releaseUnpaidBooking);

  const { data: paid } = await supabase.from("payments").select("*").eq("status", "success").gte("completed_at", from).lte("completed_at", until).order("completed_at").limit(1000);
  await each("payment", paid, repairPayment);

  // Also a full day: these are rare, and the payment may be hours older than its return.
  const { data: returned } = await supabase.from("payments").select("*").eq("status", "cancelled").gte("completed_at", ago(DAY_MS)).lte("completed_at", until).limit(1000);
  await each("returned payment", returned, repairReturnedPayment);

  const { data: bookings } = await supabase.from("bookings").select("*").eq("status", "cancelled").gte("cancelled_at", from).lte("cancelled_at", until).limit(1000);
  await each("cancelled booking", bookings, repairBookingCancellation);

  const { data: sessions } = await supabase.from("match_sessions").select("*").eq("phase", "cancelled").gte("updated_at", from).lte("updated_at", until).limit(1000);
  await each("cancelled game", sessions, repairSessionCancellation);
}

let running = false;
let lastFullSweep = 0;

export async function runReconcilePaymentsOnce() {
  if (running) return;
  running = true;
  try {
    const full = Date.now() - lastFullSweep >= FULL_SWEEP_EVERY_MS;
    await sweep(full ? DAY_MS : RECENT_MS);
    if (full) lastFullSweep = Date.now();
  } catch (err) {
    console.error("runReconcilePaymentsOnce error:", err);
  } finally {
    running = false;
  }
}

export function startReconcilePaymentsJob() {
  runReconcilePaymentsOnce();
  setInterval(runReconcilePaymentsOnce, CHECK_INTERVAL_MS);
}
