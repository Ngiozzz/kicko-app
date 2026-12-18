import { supabase } from "../config/supabase.js";
import { NOT_DELETED } from "./removeVenue.service.js";
import { enterMatchCode } from "../controllers/checkin.controller.js";
import { checkInState, loadGame, loadPayout, takeCodeAttempt, MAX_CODE_ATTEMPTS, type Game, type PayoutRow } from "./matchCode.service.js";
import { getPlatformSettings } from "./settings.service.js";
import { answerCallback, editMessage, sendRichToChat, sendTelegramRich, tgEscape as esc, type TelegramButton } from "./telegram.service.js";
import { errorOf, ok, runAs, type Handler } from "./telegramActions.js";
import { kes } from "./telegramMessages.js";

// The venue bot (decided 2026-12-04), for owners and managers:
//   - every alert their account gets (new booking, cancellation, payout,
//     review): notify() mirrors them here
//   - /today and /tomorrow: the schedule for their venue(s)
//   - "coming up" about an hour before each game (from the reminder job)
//   - check-in: type the players' 6-digit match code into the chat
//
// Check-in runs the app's own enterMatchCode as the linked account (runAs),
// so the bot has exactly the app's rules: same window, same 5-attempt lock.
//
// Callback data:  k:b|s:<bookingId|sessionId>:<code>   check this code in on that game

const BOT = "venue" as const;
const TZ = "Africa/Nairobi";
const KENYA_OFFSET_MS = 3 * 3600_000; // Kenya is UTC+3 all year

type VenueUser = { id: string; role: "owner" | "manager"; name: string; venue_id: string | null };

async function linkedVenueUser(chatId: number): Promise<VenueUser | null> {
  const { data: link } = await supabase.from("telegram_links").select("user_id").eq("bot", BOT).eq("chat_id", chatId).maybeSingle();
  if (!link) return null;
  const { data: user } = await supabase.from("users").select("id, role, name, venue_id, suspended").eq("id", link.user_id).maybeSingle();
  if (!user || user.suspended || (user.role !== "owner" && user.role !== "manager")) return null;
  return user as VenueUser;
}

/** The venues this person runs: all of an owner's, or the one a manager works at. */
async function venuesOf(user: VenueUser): Promise<{ id: string; name: string }[]> {
  if (user.role === "manager") {
    if (!user.venue_id) return [];
    const { data } = await supabase.from("venues").select("id, name").eq("id", user.venue_id);
    return data ?? [];
  }
  const { data } = await supabase.from("venues").select("id, name").eq("owner_id", user.id).or(NOT_DELETED).order("name");
  return data ?? [];
}

const NOT_CONNECTED = "Connect your Kicko venue account first: in Kicko, go to Settings → <b>Connect Telegram</b>.";

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-KE", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

// ── Games and who's playing ────────────────────────────────────────────────

type Row = {
  id: string;
  session_id: string | null;
  booking_type: "individual" | "split" | "session";
  start_at: string;
  end_at: string;
  player_id: string;
  subtotal: number;
  venue_id: string;
};
const ROW_COLUMNS = "id, session_id, booking_type, start_at, end_at, player_id, subtotal, venue_id";

async function gamesBetween(venueIds: string[], from: Date, to: Date): Promise<Row[]> {
  if (!venueIds.length) return [];
  const { data } = await supabase
    .from("bookings")
    .select(ROW_COLUMNS)
    .in("venue_id", venueIds)
    .eq("status", "confirmed")
    .gte("start_at", from.toISOString())
    .lt("start_at", to.toISOString())
    .order("start_at");
  return (data ?? []) as Row[];
}

/** "Glenn Ngio · split, 4 players" for each game: plain text, so escape it before putting it in a message. */
async function describe(rows: Row[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!rows.length) return out;
  const { data: people } = await supabase.from("users").select("id, name").in("id", [...new Set(rows.map((r) => r.player_id))]);
  const name = new Map((people ?? []).map((p) => [p.id, p.name as string]));
  const splitIds = rows.filter((r) => r.booking_type === "split").map((r) => r.id);
  const sessionIds = rows.filter((r) => r.session_id).map((r) => r.session_id!);
  const [splits, sessions] = await Promise.all([
    splitIds.length ? supabase.from("booking_participants").select("booking_id").in("booking_id", splitIds).eq("status", "accepted") : Promise.resolve({ data: [] as any[] }),
    sessionIds.length ? supabase.from("session_participants").select("session_id").in("session_id", sessionIds).eq("status", "accepted") : Promise.resolve({ data: [] as any[] }),
  ]);
  const count = (list: any[] | null, key: string, id: string) => (list ?? []).filter((x) => x[key] === id).length;
  for (const r of rows) {
    const players = r.session_id ? count(sessions.data, "session_id", r.session_id) : r.booking_type === "split" ? count(splits.data, "booking_id", r.id) : 0;
    const kind = r.session_id ? "match session" : r.booking_type === "split" ? "split" : "";
    const detail = [kind, players ? `${players} player${players === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
    out.set(r.id, [name.get(r.player_id) ?? "A player", detail].filter(Boolean).join(" · "));
  }
  return out;
}

const refOf = (r: Row) => (r.session_id ? { sessionId: r.session_id } : { bookingId: r.id });

// ── /today and /tomorrow ───────────────────────────────────────────────────

async function schedule(chatId: number, user: VenueUser, dayOffset: 0 | 1): Promise<void> {
  const venues = await venuesOf(user);
  if (!venues.length) {
    await sendRichToChat(chatId, { text: "There's no venue on this account yet." }, BOT);
    return;
  }
  const nowKenya = new Date(Date.now() + KENYA_OFFSET_MS);
  const dayStart = new Date(Date.UTC(nowKenya.getUTCFullYear(), nowKenya.getUTCMonth(), nowKenya.getUTCDate() + dayOffset) - KENYA_OFFSET_MS);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000);
  const rows = await gamesBetween(venues.map((v) => v.id), dayStart, dayEnd);
  const label = `${dayOffset === 0 ? "Today" : "Tomorrow"}, ${dayStart.toLocaleDateString("en-KE", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" })}`;
  const heading = `📅 <b>${label}</b>${venues.length === 1 ? ` · ${esc(venues[0].name)}` : ""}`;
  const buttons: TelegramButton[][] = [[{ text: "Open bookings in Kicko", app: `/${user.role}/bookings` }]];
  if (!rows.length) {
    await sendRichToChat(chatId, { text: `${heading}\n\nNo games booked.`, buttons }, BOT);
    return;
  }

  const about = await describe(rows);
  const settings = await getPlatformSettings();
  const lines: string[] = [];
  for (const v of venues) {
    const mine = rows.filter((r) => r.venue_id === v.id);
    if (!mine.length) continue;
    if (venues.length > 1) lines.push(`\n<b>${esc(v.name)}</b>`);
    for (const r of mine) {
      const game = await loadGame(refOf(r));
      const payout = game ? await loadPayout(game) : null;
      const state = payout ? checkInState(payout, r.start_at, settings) : null;
      const mark = payout?.code_entered_at ? " · ✅ checked in" : state === "open" ? " · 🔑 check-in open" : state === "missed" || state === "held" ? " · ⚠️ not checked in" : "";
      lines.push(`• ${time(r.start_at)}–${time(r.end_at)} · ${esc(about.get(r.id)!)}${mark}`);
    }
  }
  const total = rows.reduce((sum, r) => sum + Number(r.subtotal), 0);
  await sendRichToChat(chatId, { text: `${heading}\n${lines.join("\n")}\n\n${rows.length} game${rows.length === 1 ? "" : "s"} · ${kes(total)}`, buttons }, BOT);
}

// ── Check-in by typing the code ────────────────────────────────────────────

type Candidate = { row: Row; game: Game; payout: PayoutRow };

/** Games at this person's venues whose check-in window is open right now. */
async function openForCheckIn(user: VenueUser): Promise<Candidate[]> {
  const venues = await venuesOf(user);
  const now = Date.now();
  const rows = await gamesBetween(venues.map((v) => v.id), new Date(now - 6 * 3600_000), new Date(now + 6 * 3600_000));
  const settings = await getPlatformSettings();
  const out: Candidate[] = [];
  for (const row of rows) {
    const game = await loadGame(refOf(row));
    const payout = game ? await loadPayout(game) : null;
    if (game && payout && checkInState(payout, row.start_at, settings) === "open") out.push({ row, game, payout });
  }
  return out;
}

/** Enters the code exactly as the app's check-in screen would, and says what happened. */
async function checkIn(user: VenueUser, c: Candidate, code: string, about: string): Promise<string> {
  const body = c.game.sessionId ? { session_id: c.game.sessionId, code } : { booking_id: c.game.bookingId, code };
  const r = await runAs(user.id, enterMatchCode as Handler, { body });
  const what = `${time(c.row.start_at)} · ${esc(about)}`;
  if (!ok(r)) {
    const n = r.body?.attempts_left;
    const left = typeof n === "number" && n > 0 ? `\n${n} ${n === 1 ? "try" : "tries"} left before check-in locks for this game.` : "";
    return `❌ <b>${esc(errorOf(r))}</b>\n${what}${left}`;
  }
  const releaseAt = r.body?.release_at ? time(r.body.release_at) : null;
  const payout = user.role === "owner" ? `Your payout of ${kes(c.payout.amount)}` : "The owner's payout";
  return `✅ <b>Checked in</b>\n${what}\n\n${payout} goes out${releaseAt ? ` at about ${releaseAt}` : " shortly"}, once the hold ends with no problem reported.`;
}

async function typedCode(chatId: number, user: VenueUser, code: string): Promise<void> {
  const candidates = await openForCheckIn(user);
  if (!candidates.length) {
    const settings = await getPlatformSettings();
    await sendRichToChat(
      chatId,
      { text: `No game is open for check-in right now.\nCodes can be entered from ${settings.match_code_show_before_minutes} minutes before kick-off until ${settings.match_code_entry_after_minutes} minutes after. Send /today to see the schedule.` },
      BOT,
    );
    return;
  }
  const about = await describe(candidates.map((c) => c.row));
  // Locked games are left out, so a code can't be tested against them.
  const unlocked = candidates.filter((c) => c.payout.match_code_attempts < MAX_CODE_ATTEMPTS);
  // The code says which game when it matches one; otherwise a single open game is the obvious one.
  const pick = unlocked.find((c) => c.payout.match_code === code) ?? (candidates.length === 1 ? candidates[0] : null);
  if (pick) {
    await sendRichToChat(chatId, { text: await checkIn(user, pick, code, about.get(pick.row.id)!) }, BOT);
    return;
  }
  if (!unlocked.length) {
    await sendRichToChat(chatId, { text: "❌ <b>Too many wrong codes.</b>\nCheck-in is locked for the games open now. Kicko support will sort out the payouts." }, BOT);
    return;
  }
  // Several games open and the code matches none: it was checked against
  // each of them, so it's a wrong try on each. Otherwise someone could keep
  // typing codes without ever using a try.
  let fewestLeft = MAX_CODE_ATTEMPTS;
  for (const c of unlocked) {
    const used = await takeCodeAttempt(c.payout.id);
    fewestLeft = Math.min(fewestLeft, used === null ? 0 : MAX_CODE_ATTEMPTS - used);
  }
  const left =
    fewestLeft > 0
      ? `\n${fewestLeft} ${fewestLeft === 1 ? "try" : "tries"} left before check-in locks. Each wrong code counts against every game open now.`
      : "\nCheck-in is now locked for at least one of these games. Kicko support will sort out the payout.";
  await sendRichToChat(chatId, { text: `❌ <b>That code doesn't match any game open for check-in.</b>${left}` }, BOT);
}

// ── Entry points from telegram.service ─────────────────────────────────────

/** Text in the venue bot. Returns false for anything it doesn't handle (/start, /stop, help). */
export async function handleVenueMessage(chatId: number, text: string): Promise<boolean> {
  const command = text.trim().split(/\s+/)[0].replace(/@\w+$/, "").toLowerCase();
  const digits = text.replace(/[\s-]/g, "");
  const isSchedule = command === "/today" || command === "/tomorrow";
  if (!isSchedule && !/^\d{6}$/.test(digits)) return false;
  const user = await linkedVenueUser(chatId);
  if (!user) await sendRichToChat(chatId, { text: NOT_CONNECTED }, BOT);
  else if (isSchedule) await schedule(chatId, user, command === "/today" ? 0 : 1);
  else await typedCode(chatId, user, digits);
  return true;
}

export async function handleVenueCallback(cq: any): Promise<void> {
  const chatId = Number(cq.message?.chat?.id);
  const messageId = Number(cq.message?.message_id);
  const [kind, gameKind, id, code] = String(cq.data ?? "").split(":");
  if (!chatId || !messageId || kind !== "k" || !id || !/^\d{6}$/.test(code ?? "")) return answerCallback(cq.id, undefined, BOT);
  const user = await linkedVenueUser(chatId);
  if (!user) return answerCallback(cq.id, "Connect your Kicko venue account first.", BOT);
  try {
    const c = (await openForCheckIn(user)).find((x) => (gameKind === "s" ? x.game.sessionId === id : x.game.bookingId === id));
    if (!c) return answerCallback(cq.id, "That game isn't open for check-in any more.", BOT);
    const about = await describe([c.row]);
    await answerCallback(cq.id, undefined, BOT);
    await editMessage(chatId, messageId, { text: await checkIn(user, c, code, about.get(c.row.id)!) }, BOT);
  } catch (err) {
    console.error("telegram venue action error:", err);
    await answerCallback(cq.id, "Something went wrong. Please try again in Kicko.", BOT);
  }
}

/**
 * "Coming up" for the owner and the venue's managers, about an hour before a
 * game (called by the game reminder job). Only reaches people who connected
 * the venue bot; nothing else is sent.
 */
export async function venueComingUp(bookingId: string): Promise<void> {
  try {
    const { data } = await supabase.from("bookings").select(`${ROW_COLUMNS}, venue:venues(name, owner_id)`).eq("id", bookingId).maybeSingle();
    if (!data) return;
    const row = data as unknown as Row & { venue: { name: string; owner_id: string } };
    const { data: managers } = await supabase.from("users").select("id").eq("venue_id", row.venue_id).eq("role", "manager");
    const about = (await describe([row])).get(row.id)!;
    const game = await loadGame(refOf(row));
    const payout = game ? await loadPayout(game) : null;
    const codeLine = payout?.match_code_required ? "\n\nWhen they arrive, ask for their <b>6-digit match code</b> and type it here to check them in." : "";
    const text = `⏰ <b>Coming up at ${time(row.start_at)}</b>\n${esc(row.venue.name)} · ${esc(about)}${codeLine}`;
    for (const id of [row.venue.owner_id, ...(managers ?? []).map((m) => m.id)]) await sendTelegramRich(id, { text });
  } catch (err) {
    console.error("venueComingUp error:", err);
  }
}
