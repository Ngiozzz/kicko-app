import { supabase } from "../config/supabase.js";
import { notify } from "./notifications.service.js";

// At most one alert every few hours for the same problem, so a job that
// runs every minute (payouts, refunds) can't flood admins.
const WARN_EVERY_MS = 6 * 60 * 60 * 1000;
const lastWarned = new Map<string, number>();

/** Tells every admin/CEO that money isn't moving and why (in-app + push). */
export async function warnAdmins(title: string, message: string) {
  const key = `${title}|${message}`;
  const last = lastWarned.get(key) ?? 0;
  if (Date.now() - last < WARN_EVERY_MS) return;
  lastWarned.set(key, Date.now());
  console.warn(`${title}: ${message}`);
  const { data: admins } = await supabase.from("users").select("id").in("role", ["admin", "ceo"]);
  for (const admin of admins ?? []) {
    await notify({ userId: admin.id, type: "payout_attention", title, body: message, link: "/admin-dashboard/payments" });
  }
}
