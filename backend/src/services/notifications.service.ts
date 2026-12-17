import { supabase } from "../config/supabase.js";
import { sendPush } from "./push.service.js";
import { linkFor, sendTelegram, sendTelegramRich, type TelegramRich } from "./telegram.service.js";

export type NotificationType =
  | "booking_confirmed"
  | "booking_cancelled"
  | "payment_returned"
  | "new_booking"
  | "payout_paid"
  | "payout_failed"
  | "payout_attention" // admins: payouts/refunds can't go out (balance too low, transfer OTP on)
  | "refund_sent" // player: a refund is on its way back to their M-Pesa
  | "venue_status_changed"
  | "new_review"
  | "split_booking_invite"
  | "team_invite"
  | "tournament_entry_confirmed"
  | "fixture_scheduled"
  | "session_cancelled"
  | "payout_details_missing"
  | "tournament_withdrawal"
  | "venue_submitted"
  | "resplit_topup_owed"
  | "venue_photo_assist_requested"
  | "venue_photos_updated"
  | "admin_approval_requested"
  | "admin_approved"
  | "match_code_ready"
  | "game_checked_in"
  | "payout_held"
  | "game_refunded"
  | "game_reminder"
  | "session_pay_now" // player: a session moved to paying, their share is due
  | "phone_removed" // their unproven number was verified by someone else
  | "password_removed" // first Google sign-in on an account made with an unproven password
  | "player_cant_make_it"; // organiser: someone on their game says they can't make it

/**
 * Inserts one notification row. Called directly from whatever controller
 * action caused the event (payment confirmation, payout job, admin venue
 * review, etc.) — not a generic event bus, just a plain insert at the
 * point it happens, same directness as the rest of this backend.
 *
 * Deliberately swallows its own errors: a notification failing to save
 * should never fail the request that triggered it (a confirmed payment
 * must still succeed even if the notification insert has a hiccup).
 *
 * Every notification also goes out as a web push to the user's subscribed
 * devices, so nothing in the bell is missed while Kicko is closed. When push
 * reaches no device (none subscribed, or all gone), it goes to Telegram
 * instead, for people who connected @KickoAppBot. Never both, so nobody
 * gets the same alert twice.
 */
export async function notify(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /**
   * An action message for Telegram (buttons: accept, pay, rate…). Players who
   * connected Telegram always get it there; push still sends its short
   * heads-up. Without it, Telegram is only the fallback when push can't reach.
   */
  telegram?: TelegramRich;
}): Promise<void> {
  const { error } = await supabase.from("notifications").insert({
    user_id: params.userId,
    type: params.type,
    title: params.title,
    body: params.body ?? null,
    link: params.link ?? null,
  });
  if (error) console.error("notify insert error:", error);
  // Not awaited: the request that caused this shouldn't wait on Google/Apple/Telegram. Neither throws.
  if (params.telegram) {
    void sendPush(params.userId, { title: params.title, body: params.body, link: params.link, tag: params.type });
    void sendTelegramRich(params.userId, params.telegram);
    return;
  }
  // Owners and managers who connected the venue bot asked for their work alerts there: always send.
  // Players: Telegram only when push reached no device.
  void Promise.all([sendPush(params.userId, { title: params.title, body: params.body, link: params.link, tag: params.type }), linkFor(params.userId)]).then(([delivered, link]) => {
    if (link && (link.bot === "venue" || delivered === 0)) return sendTelegram(params.userId, { title: params.title, body: params.body, link: params.link });
  });
}
