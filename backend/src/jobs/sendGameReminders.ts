import { supabase } from "../config/supabase.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { notify } from "../services/notifications.service.js";
import { hasPush } from "../services/push.service.js";
import { sendSms } from "../services/sms.service.js";
import { hasTelegram } from "../services/telegram.service.js";

// SMS is the backup channel: only players with no device subscribed to push
// (e.g. iPhone users who haven't added Kicko to their Home Screen) and no
// Telegram connected (notify() sends there when push can't) get a text,
// so the SMS bill only covers people push can't reach. GAME_REMINDER_SMS=false
// switches the texts off entirely.
const SMS_BACKUP = process.env.GAME_REMINDER_SMS !== "false";

const CHECK_INTERVAL_MS = 5 * 60_000;
const REMINDER_WINDOW_MS = 60 * 60_000;

const VENUE_COLUMNS = "id, name, location";
const BOOKING_SELECT = `id, session_id, booking_type, start_at, player_id, venue:venues(${VENUE_COLUMNS})`;

function formatWhen(startAt: string): string {
  return new Date(startAt).toLocaleString("en-KE", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

type Recipient = { id: string; name: string; email: string | null; phone: string | null; organizerName: string };

/** Every accepted participant on a session or split booking, or just the solo player otherwise — each paired with who organized the game, for the "organized by" line in the reminder email. */
async function recipientsFor(booking: { id: string; booking_type: string; session_id: string | null; player_id: string }): Promise<Recipient[]> {
  if (booking.booking_type === "session" && booking.session_id) {
    const { data: session } = await supabase.from("match_sessions").select("organizer:organizer_id(name)").eq("id", booking.session_id).maybeSingle();
    const organizerName = (session as any)?.organizer?.name ?? "the organizer";
    const { data } = await supabase
      .from("session_participants")
      .select("status, user:users!session_participants_user_id_fkey(id, name, email, phone)")
      .eq("session_id", booking.session_id);
    return (data ?? [])
      .filter((p: any) => p.status === "accepted" && p.user)
      .map((p: any) => ({ id: p.user.id, name: p.user.name, email: p.user.email ?? null, phone: p.user.phone ?? null, organizerName }));
  }

  if (booking.booking_type === "split") {
    const { data } = await supabase
      .from("booking_participants")
      .select("status, is_organizer, user:users!booking_participants_user_id_fkey(id, name, email, phone)")
      .eq("booking_id", booking.id)
      .returns<{ status: string; is_organizer: boolean; user: { id: string; name: string; email: string | null; phone: string | null } | null }[]>();
    const rows = data ?? [];
    const organizerName = rows.find((p) => p.is_organizer)?.user?.name ?? "the organizer";
    return rows
      .filter((p) => p.status === "accepted" && p.user)
      .map((p) => ({ id: p.user!.id, name: p.user!.name, email: p.user!.email, phone: p.user!.phone, organizerName }));
  }

  const { data: player } = await supabase.from("users").select("id, name, email, phone").eq("id", booking.player_id).maybeSingle();
  return player ? [{ id: player.id, name: player.name, email: player.email ?? null, phone: player.phone ?? null, organizerName: player.name }] : [];
}

/** Reminds everyone on a confirmed booking about an hour before kickoff — in-app + push (via notify), email, and an SMS only when push can't reach them — solo bookings and funded sessions both land in `bookings`, so one pass covers both. */
export async function runGameReminderOnce() {
  try {
    const now = Date.now();
    const { data: due, error } = await supabase
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("status", "confirmed")
      .is("reminder_sent_at", null)
      .gte("start_at", new Date(now).toISOString())
      .lte("start_at", new Date(now + REMINDER_WINDOW_MS).toISOString());
    if (error) {
      console.error("runGameReminderOnce: could not load due bookings", error);
      return;
    }

    for (const booking of due ?? []) {
      const when = formatWhen(booking.start_at);
      const venue = booking.venue as any;
      const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.location ?? venue.name)}`;
      const recipients = await recipientsFor(booking);
      const link = booking.booking_type === "session" && booking.session_id ? `/player/sessions/${booking.session_id}` : `/player/bookings/${booking.id}`;
      const time = new Date(booking.start_at).toLocaleTimeString("en-KE", { timeZone: "Africa/Nairobi", hour: "numeric", minute: "2-digit" });
      for (const r of recipients) {
        await notify({ userId: r.id, type: "game_reminder", title: `Your game at ${venue.name} starts at ${time}`, body: "Tap for directions and your match code.", link });
        if (SMS_BACKUP && r.phone && !(await hasPush(r.id)) && !(await hasTelegram(r.id))) {
          await sendSms({ to: r.phone, message: `Kicko: Your game at ${venue.name.slice(0, 28)} starts at ${time}. Details: ${FRONTEND_URL.replace(/^https?:\/\//, "")}${link}` });
        }
        if (!r.email) continue;
        await sendTemplatedEmail("game_reminder", r.email, {
          name: r.name,
          venueName: venue.name,
          when,
          organizerName: r.organizerName,
          directionsUrl,
          manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
        });
      }
      await supabase.from("bookings").update({ reminder_sent_at: new Date().toISOString() }).eq("id", booking.id);
    }
  } catch (err) {
    console.error("runGameReminderOnce error:", err);
  }
}

export function startGameReminderJob() {
  runGameReminderOnce();
  setInterval(runGameReminderOnce, CHECK_INTERVAL_MS);
}
