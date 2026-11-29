import webpush from "web-push";
import { supabase } from "../config/supabase.js";

const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const configured = Boolean(PUBLIC_KEY && PRIVATE_KEY);
if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://kicko-app.co.ke", PUBLIC_KEY!, PRIVATE_KEY!);

export const vapidPublicKey = PUBLIC_KEY ?? null;

export type PushPayload = {
  title: string;
  body?: string;
  /** In-app path the notification opens, e.g. /player/bookings/123. */
  link?: string;
  /** Same tag replaces an earlier notification instead of stacking (e.g. one reminder per booking). */
  tag?: string;
};

/** True when the user has at least one device subscribed — the reminder job uses this to decide whether SMS is needed as the backup. */
export async function hasPush(userId: string): Promise<boolean> {
  const { count } = await supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return (count ?? 0) > 0;
}

/**
 * Sends to every device the user subscribed. Returns how many it reached.
 * Like sendSms(), never throws, and logs instead of sending when the VAPID
 * keys aren't set. Dead subscriptions (404/410) are deleted on the spot.
 */
export async function sendPush(userId: string, payload: PushPayload): Promise<number> {
  try {
    const { data: subs } = await supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
    if (!subs?.length) return 0;
    if (!configured) {
      console.log(`[push:stub] user=${userId} devices=${subs.length} title="${payload.title}"`);
      return 0;
    }

    const body = JSON.stringify(payload);
    let delivered = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 6 * 3600, urgency: "high" });
          delivered++;
          await supabase.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await supabase.from("push_subscriptions").delete().eq("id", s.id);
          } else {
            console.error("sendPush error:", err?.statusCode, err?.body ?? err);
          }
        }
      }),
    );
    return delivered;
  } catch (err) {
    console.error("sendPush error:", err);
    return 0;
  }
}
