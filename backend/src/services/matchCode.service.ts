import crypto from "node:crypto";
import { matchCode } from "./telegramMessages.js";
import { refundStartStatus } from "../jobs/processRefunds.js";
import { supabase } from "../config/supabase.js";
import { reverseServiceFee } from "./pricing.service.js";
import type { PlatformSettings } from "./settings.service.js";
import { notify } from "./notifications.service.js";

/**
 * Match codes — the owner is only paid once the game actually happened.
 *
 *   booker/captain sees a 6-digit code  (from kick-off − show_before)
 *   owner/manager types it in           (until kick-off + entry_after)
 *   hold starts                         (payout_hold_minutes)
 *   any paid player can report a problem during the hold → payout held
 *   hold ends, nobody reported          → jobs/resolvePayouts.ts pays out
 *   no code by the end of the window    → payout held for an admin
 *
 * One code per payouts row (every booking/session that pays an owner has
 * exactly one), generated lazily the first time anyone needs it.
 */

export const MAX_CODE_ATTEMPTS = 5;

export const PAYOUT_COLUMNS =
  "id, booking_id, session_id, tournament_team_id, venue_id, owner_id, amount, status, failure_reason, created_at, resolved_at, match_code_required, match_code, match_code_attempts, match_code_notified_at, code_entered_at, code_entered_by, release_at, hold_reason, held_at, reported_by, report_note";

export type PayoutRow = {
  id: string;
  booking_id: string | null;
  session_id: string | null;
  tournament_team_id: string | null;
  venue_id: string;
  owner_id: string;
  amount: number;
  status: "pending" | "held" | "paid" | "failed" | "cancelled";
  failure_reason: string | null;
  created_at: string;
  resolved_at: string | null;
  match_code_required: boolean;
  match_code: string | null;
  match_code_attempts: number;
  match_code_notified_at: string | null;
  code_entered_at: string | null;
  code_entered_by: string | null;
  release_at: string | null;
  hold_reason: "reported" | "no_code" | null;
  held_at: string | null;
  reported_by: string | null;
  report_note: string | null;
};

/** What a game looks like to this feature, whichever table it lives in. */
export type Game = {
  kind: "booking" | "session";
  bookingType: "individual" | "split" | "session";
  bookingId: string | null;
  sessionId: string | null;
  venueId: string;
  venueName: string;
  ownerId: string;
  startAt: string;
  endAt: string;
  bookerId: string;
};

export type CheckInState =
  | "not_required" // payout from before match codes existed — paid at full time as before
  | "upcoming" // code not shown yet
  | "open" // code showing, waiting for the owner to enter it
  | "missed" // window closed with no code; the payout job is about to hold it
  | "holding" // code entered, hold running, players can report
  | "releasing" // hold over, payout goes out on the next job run (≤ 1 min)
  | "held" // reported or no code — an admin decides
  | "paid"
  | "failed"
  | "cancelled";

export function codeWindow(startAt: string, settings: PlatformSettings) {
  const start = new Date(startAt).getTime();
  return {
    showsAt: new Date(start - settings.match_code_show_before_minutes * 60_000),
    closesAt: new Date(start + settings.match_code_entry_after_minutes * 60_000),
  };
}

export function checkInState(payout: PayoutRow, startAt: string, settings: PlatformSettings, now = new Date()): CheckInState {
  if (payout.status === "held") return "held";
  if (payout.status === "paid") return "paid";
  if (payout.status === "failed") return "failed";
  if (payout.status === "cancelled") return "cancelled";
  if (!payout.match_code_required) return "not_required";
  if (payout.release_at) return new Date(payout.release_at) > now ? "holding" : "releasing";
  const { showsAt, closesAt } = codeWindow(startAt, settings);
  if (now < showsAt) return "upcoming";
  if (now <= closesAt) return "open";
  return "missed";
}

function newCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** Gives the payout a code if it has none yet. Safe against two requests racing: only the first write wins and both read back the same code. */
export async function ensureMatchCode(payout: PayoutRow): Promise<string> {
  if (payout.match_code) return payout.match_code;
  await supabase.from("payouts").update({ match_code: newCode() }).eq("id", payout.id).is("match_code", null);
  const { data } = await supabase.from("payouts").select("match_code").eq("id", payout.id).single();
  return data!.match_code as string;
}

/** Constant-time compare so response timing can't leak how many digits were right. */
export function codesMatch(entered: string, actual: string): boolean {
  const a = Buffer.from(entered.padEnd(6, " ").slice(0, 6));
  const b = Buffer.from(actual);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Loading games and their payouts

const VENUE_JOIN = "venue:venues(id, name, owner_id)";

function gameFromBooking(b: any): Game {
  return {
    kind: b.session_id ? "session" : "booking",
    bookingType: b.booking_type,
    bookingId: b.id,
    sessionId: b.session_id,
    venueId: b.venue_id,
    venueName: b.venue?.name ?? "the venue",
    ownerId: b.venue?.owner_id,
    startAt: b.start_at,
    endAt: b.end_at,
    bookerId: b.player_id,
  };
}

function gameFromSession(s: any): Game {
  return {
    kind: "session",
    bookingType: "session",
    bookingId: null,
    sessionId: s.id,
    venueId: s.venue_id,
    venueName: s.venue?.name ?? "the venue",
    ownerId: s.venue?.owner_id,
    startAt: s.start_at,
    endAt: s.end_at,
    bookerId: s.organizer_id,
  };
}

export async function loadGame(ref: { bookingId?: string; sessionId?: string }): Promise<Game | null> {
  if (ref.bookingId) {
    const { data } = await supabase.from("bookings").select(`*, ${VENUE_JOIN}`).eq("id", ref.bookingId).maybeSingle();
    return data ? gameFromBooking(data) : null;
  }
  if (ref.sessionId) {
    const { data } = await supabase.from("match_sessions").select(`*, ${VENUE_JOIN}`).eq("id", ref.sessionId).maybeSingle();
    return data ? gameFromSession(data) : null;
  }
  return null;
}

/** The live payout for a game — a reopened-then-refunded session can leave older cancelled rows behind, so prefer the newest. */
export async function loadPayout(game: Game): Promise<PayoutRow | null> {
  const query = supabase.from("payouts").select(PAYOUT_COLUMNS).order("created_at", { ascending: false }).limit(1);
  const { data } = game.sessionId ? await query.eq("session_id", game.sessionId) : await query.eq("booking_id", game.bookingId!);
  return (data?.[0] as PayoutRow | undefined) ?? null;
}

/** Players who actually paid towards the game — the people allowed to report a problem, and who get told about check-in. */
export async function paidPlayerIds(game: Game): Promise<string[]> {
  if (game.sessionId) {
    const { data } = await supabase.from("session_participants").select("user_id").eq("session_id", game.sessionId).eq("paid", true).neq("status", "removed");
    return [...new Set((data ?? []).map((p) => p.user_id).filter(Boolean) as string[])];
  }
  if (game.bookingType === "split") {
    const { data } = await supabase.from("booking_participants").select("user_id").eq("booking_id", game.bookingId!).eq("paid", true);
    return [...new Set((data ?? []).map((p) => p.user_id).filter(Boolean) as string[])];
  }
  return [game.bookerId];
}

/**
 * True once the venue has checked the game in (or the payout is held or
 * paid). From then on, cancelling or leaving for a refund would take money
 * back out of a game that already happened, so those actions are refused.
 */
export async function isGameLocked(ref: { bookingId?: string; sessionId?: string }): Promise<boolean> {
  const query = supabase.from("payouts").select("status, code_entered_at").order("created_at", { ascending: false }).limit(1);
  const { data } = ref.sessionId ? await query.eq("session_id", ref.sessionId) : await query.eq("booking_id", ref.bookingId!);
  const payout = data?.[0];
  if (!payout) return false;
  return Boolean(payout.code_entered_at) || payout.status === "held" || payout.status === "paid";
}

export const LOCKED_GAME_ERROR = "This game has been checked in at the venue, so it can't be cancelled here. If something went wrong, use Report a problem.";

export function canManageVenue(user: { id: string; role: string; venue_id: string | null }, game: Game): boolean {
  if (user.role === "owner") return game.ownerId === user.id;
  if (user.role === "manager") return user.venue_id === game.venueId;
  return false;
}

function playerLink(game: Game): string {
  return game.sessionId ? `/player/sessions/${game.sessionId}` : `/player/bookings/${game.bookingId}`;
}

function kickoffLabel(startAt: string): string {
  return new Date(startAt).toLocaleString("en-KE", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Nairobi" });
}

// ---------------------------------------------------------------------------
// What each side sees

export type CheckInView = {
  state: CheckInState;
  shows_at: string;
  entry_closes_at: string;
  release_at: string | null;
  hold_reason: PayoutRow["hold_reason"];
  amount: number;
  // Only the booker/captain, and only once the window is open.
  code: string | null;
  is_booker: boolean;
  can_report: boolean;
  attempts_left: number;
};

export async function playerView(game: Game, payout: PayoutRow, userId: string, settings: PlatformSettings): Promise<CheckInView> {
  const state = checkInState(payout, game.startAt, settings);
  const { showsAt, closesAt } = codeWindow(game.startAt, settings);
  const isBooker = game.bookerId === userId;
  const code = isBooker && state === "open" ? await ensureMatchCode(payout) : null;
  const canReport = state === "holding" && (await paidPlayerIds(game)).includes(userId);
  return {
    state,
    shows_at: showsAt.toISOString(),
    entry_closes_at: closesAt.toISOString(),
    release_at: payout.release_at,
    hold_reason: payout.hold_reason,
    amount: Number(payout.amount),
    code,
    is_booker: isBooker,
    can_report: canReport,
    attempts_left: Math.max(0, MAX_CODE_ATTEMPTS - payout.match_code_attempts),
  };
}

/** Owner/manager view: never includes the code itself. */
export function venueView(game: Game, payout: PayoutRow, settings: PlatformSettings): Omit<CheckInView, "code" | "is_booker" | "can_report"> {
  const { showsAt, closesAt } = codeWindow(game.startAt, settings);
  return {
    state: checkInState(payout, game.startAt, settings),
    shows_at: showsAt.toISOString(),
    entry_closes_at: closesAt.toISOString(),
    release_at: payout.release_at,
    hold_reason: payout.hold_reason,
    amount: Number(payout.amount),
    attempts_left: Math.max(0, MAX_CODE_ATTEMPTS - payout.match_code_attempts),
  };
}

// ---------------------------------------------------------------------------
// Actions

export type EnterResult =
  | { ok: true; release_at: string }
  | { ok: false; status: number; error: string; attempts_left?: number };

/**
 * Uses up one of a game's code tries before the code is compared, so codes
 * sent at the same moment can't share one try. Reads the stored count fresh
 * (not a copy loaded earlier) and only moves it up by one if nobody else
 * did first. Returns how many tries are now used, or null if none were left.
 */
export async function takeCodeAttempt(payoutId: string): Promise<number | null> {
  for (let i = 0; i < 20; i++) {
    const { data: row, error } = await supabase.from("payouts").select("match_code_attempts").eq("id", payoutId).maybeSingle();
    if (error || !row) return null;
    const used = Number(row.match_code_attempts ?? 0);
    if (used >= MAX_CODE_ATTEMPTS) return null;
    const { data: took } = await supabase.from("payouts").update({ match_code_attempts: used + 1 }).eq("id", payoutId).eq("match_code_attempts", used).select("id");
    if (took?.length) return used + 1;
  }
  return null;
}

/** The message for a wrong code, given how many tries are now used. */
export function wrongCodeResult(used: number): EnterResult {
  const left = Math.max(0, MAX_CODE_ATTEMPTS - used);
  return {
    ok: false,
    status: left === 0 ? 423 : 400,
    error: left === 0 ? "That code is wrong, and check-in is now locked for this game. Kicko support will sort out the payout." : `That code is wrong. ${left} ${left === 1 ? "try" : "tries"} left.`,
    attempts_left: left,
  };
}

const LOCKED: EnterResult = { ok: false, status: 423, error: "Too many wrong codes. Check-in is locked for this game; Kicko support will sort out the payout.", attempts_left: 0 };

export async function enterCode(game: Game, payout: PayoutRow, entered: string, userId: string, settings: PlatformSettings): Promise<EnterResult> {
  const state = checkInState(payout, game.startAt, settings);
  if (state === "not_required") return { ok: false, status: 400, error: "This game was booked before match codes started. It's paid out at full time as before." };
  if (state === "upcoming") return { ok: false, status: 400, error: `The code isn't showing yet. Ask the players for it from ${settings.match_code_show_before_minutes} minutes before kick-off.` };
  if (state === "missed") return { ok: false, status: 400, error: "The check-in window has closed. Kicko support will sort out this payout." };
  if (state !== "open") return { ok: false, status: 400, error: "This game is already checked in." };
  if (payout.match_code_attempts >= MAX_CODE_ATTEMPTS) return LOCKED;
  if (!/^\d{6}$/.test(entered)) return { ok: false, status: 400, error: "The code is 6 digits." };

  const actual = await ensureMatchCode(payout);
  const used = await takeCodeAttempt(payout.id);
  if (used === null) return LOCKED;
  if (!codesMatch(entered, actual)) return wrongCodeResult(used);

  const now = new Date();
  const releaseAt = new Date(now.getTime() + settings.payout_hold_minutes * 60_000).toISOString();
  const { data: updated } = await supabase
    .from("payouts")
    .update({ code_entered_at: now.toISOString(), code_entered_by: userId, release_at: releaseAt })
    .eq("id", payout.id)
    .eq("status", "pending")
    .is("code_entered_at", null)
    .select("id")
    .maybeSingle();
  if (!updated) return { ok: false, status: 409, error: "This game was just checked in from another device." };
  // The right code isn't a wrong try: give it back (the count is shown to admins as wrong tries).
  await supabase.from("payouts").update({ match_code_attempts: used - 1 }).eq("id", payout.id).eq("match_code_attempts", used);

  const holdMins = settings.payout_hold_minutes;
  for (const playerId of await paidPlayerIds(game)) {
    await notify({
      userId: playerId,
      type: "game_checked_in",
      title: "Checked in, enjoy the game",
      body: `${game.venueName} is paid in ${holdMins} min. If something's wrong with the pitch, report it before then.`,
      link: playerLink(game),
    });
  }
  return { ok: true, release_at: releaseAt };
}

export async function reportProblem(game: Game, payout: PayoutRow, userId: string, note: string, settings: PlatformSettings) {
  if (checkInState(payout, game.startAt, settings) !== "holding") {
    return { ok: false as const, status: 400, error: "You can only report a problem in the time between check-in and the venue being paid." };
  }
  if (!(await paidPlayerIds(game)).includes(userId)) return { ok: false as const, status: 403, error: "Only players who paid for this game can report a problem." };

  const { data: updated } = await supabase
    .from("payouts")
    .update({ status: "held", hold_reason: "reported", held_at: new Date().toISOString(), reported_by: userId, report_note: note.slice(0, 500) || null })
    .eq("id", payout.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (!updated) return { ok: false as const, status: 409, error: "This payout has already gone out or been held." };

  await notifyHeld(game, payout, "reported", note);
  return { ok: true as const };
}

/** Called by the payout job when the window closes with no code. */
export async function holdForNoCode(game: Game, payout: PayoutRow) {
  const { data: updated } = await supabase
    .from("payouts")
    .update({ status: "held", hold_reason: "no_code", held_at: new Date().toISOString() })
    .eq("id", payout.id)
    .eq("status", "pending")
    .is("code_entered_at", null)
    .select("id")
    .maybeSingle();
  if (updated) await notifyHeld(game, payout, "no_code", null);
}

async function notifyHeld(game: Game, payout: PayoutRow, reason: "reported" | "no_code", note: string | null) {
  const amount = `KES ${Number(payout.amount).toLocaleString()}`;
  const when = kickoffLabel(game.startAt);
  const why = reason === "reported" ? `a player reported a problem${note ? `: "${note.slice(0, 120)}"` : ""}` : "no match code was entered";

  const { data: admins } = await supabase.from("users").select("id").in("role", ["admin", "ceo"]);
  for (const admin of admins ?? []) {
    await notify({ userId: admin.id, type: "payout_held", title: "Payout needs a decision", body: `${game.venueName} · ${when} · ${amount}: ${why}`, link: "/admin-dashboard/payments" });
  }
  await notify({
    userId: game.ownerId,
    type: "payout_held",
    title: "Payout on hold",
    body: `${game.venueName} · ${when} · ${amount}: ${why}. Kicko will review it and let you know.`,
    link: "/owner/payments",
  });
  await notify({
    userId: game.bookerId,
    type: "payout_held",
    title: reason === "reported" ? "Problem reported" : "No check-in for your game",
    body: reason === "reported" ? `Kicko is holding the venue's payment for ${game.venueName} while we look into it.` : `The venue never checked your game in at ${game.venueName}. Kicko is holding the payment while we look into it.`,
    link: playerLink(game),
  });
}

/** Admin: the game happened, pay the owner. The payout job sends it within a minute. */
export async function adminRelease(payoutId: string, adminId: string) {
  const { data } = await supabase
    .from("payouts")
    .update({ status: "pending", release_at: new Date().toISOString(), resolved_by: adminId })
    .eq("id", payoutId)
    .eq("status", "held")
    .select(PAYOUT_COLUMNS)
    .maybeSingle();
  return data as PayoutRow | null;
}

/**
 * Admin: the game didn't happen properly, refund the players. Refunds the
 * full venue portion of what each paid player put in; the booking fee is
 * kept, same as every other refund in Kicko (see pricing.service.ts).
 * Like the rest of the app today, refunds are recorded, not sent — the
 * real M-Pesa reversal arrives with the payment provider.
 */
export async function adminRefund(payoutId: string, adminId: string, settings: PlatformSettings) {
  const { data: payout } = await supabase.from("payouts").select(PAYOUT_COLUMNS).eq("id", payoutId).eq("status", "held").maybeSingle();
  if (!payout) return null;
  const game = await loadGame(payout.session_id ? { sessionId: payout.session_id } : { bookingId: payout.booking_id! });
  if (!game) return null;

  const { data: claimed } = await supabase
    .from("payouts")
    .update({ status: "cancelled", resolved_by: adminId, resolved_at: new Date().toISOString(), failure_reason: "Refunded to players after review." })
    .eq("id", payoutId)
    .eq("status", "held")
    .select("id")
    .maybeSingle();
  if (!claimed) return null;

  const reason = "Refunded after a Kicko review of the game";
  const now = new Date().toISOString();
  const tiers = settings.service_fee_tiers;

  if (game.sessionId) {
    const { data: participants } = await supabase.from("session_participants").select("id, user_id").eq("session_id", game.sessionId).eq("paid", true).neq("status", "removed");
    for (const p of participants ?? []) {
      const { data: payments } = await supabase.from("payments").select("amount").eq("status", "success").eq("session_participant_id", p.id);
      const paid = (payments ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
      const amount = +(paid - reverseServiceFee(paid, tiers)).toFixed(2);
      if (amount > 0) await supabase.from("refunds").insert({ session_participant_id: p.id, amount, pct: 100, reason, status: refundStartStatus(), requested_by: adminId, resolved_by: adminId, resolved_at: now });
    }
    await supabase.from("bookings").update({ status: "cancelled", payment_status: "refunded", cancelled_at: now }).eq("session_id", game.sessionId).neq("status", "cancelled");
    await supabase.from("match_sessions").update({ phase: "cancelled", cancellation_reason: reason }).eq("id", game.sessionId);
  } else if (game.bookingType === "split") {
    const { data: participants } = await supabase.from("booking_participants").select("paid_amount, user_id").eq("booking_id", game.bookingId!).eq("paid", true);
    for (const p of participants ?? []) {
      const paid = Number(p.paid_amount);
      const amount = +(paid - reverseServiceFee(paid, tiers)).toFixed(2);
      if (amount > 0) await supabase.from("refunds").insert({ booking_id: game.bookingId, payer_id: p.user_id, amount, pct: 100, reason, status: refundStartStatus(), requested_by: adminId, resolved_by: adminId, resolved_at: now });
    }
    await supabase.from("bookings").update({ status: "cancelled", payment_status: "refunded", cancelled_at: now }).eq("id", game.bookingId!);
  } else {
    const { data: booking } = await supabase.from("bookings").select("subtotal").eq("id", game.bookingId!).single();
    const amount = Number(booking?.subtotal ?? payout.amount);
    await supabase.from("refunds").insert({ booking_id: game.bookingId, amount, pct: 100, reason, status: refundStartStatus(), requested_by: adminId, resolved_by: adminId, resolved_at: now });
    await supabase.from("bookings").update({ status: "cancelled", payment_status: "refunded", cancelled_at: now, refund_amount: amount, refund_pct: 100 }).eq("id", game.bookingId!);
  }

  for (const playerId of await paidPlayerIds(game)) {
    await notify({ userId: playerId, type: "game_refunded", title: "You've been refunded", body: `${game.venueName} · ${kickoffLabel(game.startAt)}: Kicko refunded what you paid for the pitch.`, link: playerLink(game) });
  }
  await notify({ userId: game.ownerId, type: "game_refunded", title: "Payout cancelled", body: `${game.venueName} · ${kickoffLabel(game.startAt)}: after review, the players were refunded.`, link: "/owner/payments" });
  return game;
}

/** Tells the booker their code is ready, once, when the window opens. Called by the payout job. */
export async function notifyCodeReady(game: Game, payout: PayoutRow) {
  const { data: claimed } = await supabase
    .from("payouts")
    .update({ match_code_notified_at: new Date().toISOString() })
    .eq("id", payout.id)
    .is("match_code_notified_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return;
  const code = await ensureMatchCode(payout);
  await notify({
    userId: game.bookerId,
    type: "match_code_ready",
    title: "Your match code is ready",
    body: `${game.venueName} · ${kickoffLabel(game.startAt)}. Show it to the venue staff when you arrive. Don't share it before then.`,
    link: playerLink(game),
    // Only the booker ever gets this message, same as the code in the app.
    telegram: matchCode({ venueName: game.venueName, startAt: game.startAt, code, link: playerLink(game) }),
  });
}
