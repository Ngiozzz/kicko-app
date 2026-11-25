import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { getPlatformSettings } from "../services/settings.service.js";
import {
  PAYOUT_COLUMNS,
  adminRefund,
  adminRelease,
  canManageVenue,
  enterCode,
  loadGame,
  loadPayout,
  paidPlayerIds,
  playerView,
  reportProblem,
  venueView,
  type Game,
  type PayoutRow,
} from "../services/matchCode.service.js";

/** Match-code check-in. See services/matchCode.service.ts for the whole flow. */

function gameRef(req: Request): { bookingId?: string; sessionId?: string } {
  if (req.params.kind === "booking") return { bookingId: req.params.id };
  if (req.params.kind === "session") return { sessionId: req.params.id };
  const body = req.body ?? {};
  if (typeof body.booking_id === "string") return { bookingId: body.booking_id };
  if (typeof body.session_id === "string") return { sessionId: body.session_id };
  return {};
}

async function canSeeGame(userId: string, game: Game): Promise<boolean> {
  if (game.bookerId === userId) return true;
  if ((await paidPlayerIds(game)).includes(userId)) return true;
  if (game.sessionId) {
    const { data } = await supabase.from("session_participants").select("id").eq("session_id", game.sessionId).eq("user_id", userId).neq("status", "removed").maybeSingle();
    return Boolean(data);
  }
  if (game.bookingType === "split") {
    const { data } = await supabase.from("booking_participants").select("id").eq("booking_id", game.bookingId!).eq("user_id", userId).maybeSingle();
    return Boolean(data);
  }
  return false;
}

/** GET /api/checkin/:kind/:id — the player's check-in card. `checkin: null` until the game is fully paid. */
export async function getPlayerCheckIn(req: Request, res: Response) {
  const game = await loadGame(gameRef(req));
  if (!game) return res.status(404).json({ error: "Game not found." });
  if (!(await canSeeGame(req.user!.id, game))) return res.status(404).json({ error: "Game not found." });

  const payout = await loadPayout(game);
  if (!payout) return res.status(200).json({ checkin: null });

  const settings = await getPlatformSettings();
  res.status(200).json({ checkin: await playerView(game, payout, req.user!.id, settings) });
}

/** POST /api/checkin/enter { booking_id, code } — owner or manager types the players' code at the pitch. */
export async function enterMatchCode(req: Request, res: Response) {
  if (req.user!.role !== "owner" && req.user!.role !== "manager") return res.status(403).json({ error: "Only the venue's owner or manager can check a game in." });
  const code = typeof req.body?.code === "string" ? req.body.code.replace(/\s/g, "") : "";

  const game = await loadGame(gameRef(req));
  if (!game || !canManageVenue(req.user!, game)) return res.status(404).json({ error: "Booking not found." });
  const payout = await loadPayout(game);
  if (!payout) return res.status(400).json({ error: "This booking isn't fully paid, so there's nothing to check in." });

  const settings = await getPlatformSettings();
  const result = await enterCode(game, payout, code, req.user!.id, settings);
  if (!result.ok) return res.status(result.status).json({ error: result.error, attempts_left: result.attempts_left });
  res.status(200).json({ release_at: result.release_at, hold_minutes: settings.payout_hold_minutes });
}

/** POST /api/checkin/report { booking_id | session_id, note } — a paid player freezes the payout during the hold. */
export async function reportGameProblem(req: Request, res: Response) {
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (note.length < 5) return res.status(400).json({ error: "Tell us briefly what went wrong (at least a few words)." });

  const game = await loadGame(gameRef(req));
  if (!game) return res.status(404).json({ error: "Game not found." });
  const payout = await loadPayout(game);
  if (!payout) return res.status(400).json({ error: "There's no payment to hold for this game." });

  const settings = await getPlatformSettings();
  const result = await reportProblem(game, payout, req.user!.id, note, settings);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.status(200).json({ ok: true });
}

/** Adds a `checkin` summary to each owner/manager booking row (no codes). Used by listVenueBookings. */
export async function attachVenueCheckIns<T extends { id: string; session_id: string | null; start_at: string; venue_id: string; booking_type: string; player_id: string; venue?: any }>(bookings: T[]) {
  if (bookings.length === 0) return bookings;
  const settings = await getPlatformSettings();
  const bookingIds = bookings.filter((b) => !b.session_id).map((b) => b.id);
  const sessionIds = bookings.filter((b) => b.session_id).map((b) => b.session_id!) as string[];

  const [byBooking, bySession] = await Promise.all([
    bookingIds.length ? supabase.from("payouts").select(PAYOUT_COLUMNS).in("booking_id", bookingIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    sessionIds.length ? supabase.from("payouts").select(PAYOUT_COLUMNS).in("session_id", sessionIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  const latest = new Map<string, PayoutRow>();
  for (const p of [...(byBooking.data ?? []), ...(bySession.data ?? [])] as PayoutRow[]) {
    const key = p.session_id ? `s:${p.session_id}` : `b:${p.booking_id}`;
    if (!latest.has(key)) latest.set(key, p);
  }

  return bookings.map((b) => {
    const payout = latest.get(b.session_id ? `s:${b.session_id}` : `b:${b.id}`);
    if (!payout) return { ...b, checkin: null };
    const game: Game = {
      kind: b.session_id ? "session" : "booking",
      bookingType: b.booking_type as Game["bookingType"],
      bookingId: b.id,
      sessionId: b.session_id,
      venueId: b.venue_id,
      venueName: b.venue?.name ?? "",
      ownerId: b.venue?.owner_id ?? "",
      startAt: b.start_at,
      endAt: "",
      bookerId: b.player_id,
    };
    return { ...b, checkin: venueView(game, payout, settings) };
  });
}

// ---------------------------------------------------------------------------
// Admin

function isApprovedAdmin(req: Request): boolean {
  const { role, admin_approved_at } = req.user!;
  return role === "ceo" || (role === "admin" && Boolean(admin_approved_at));
}

/** GET /api/admin/payouts/held — every payout waiting on an admin decision. */
export async function listHeldPayouts(req: Request, res: Response) {
  if (!isApprovedAdmin(req)) return res.status(403).json({ error: "Admin access only." });
  const { data, error } = await supabase
    .from("payouts")
    .select(
      `${PAYOUT_COLUMNS}, venue:venues(id, name, location), owner:users!payouts_owner_id_fkey(name, phone), reporter:users!payouts_reported_by_fkey(name, phone), booking:bookings(start_at, end_at, booking_type, player:users!bookings_player_id_fkey(name, phone)), session:match_sessions(start_at, end_at, organizer:users!match_sessions_organizer_id_fkey(name, phone))`
    )
    .eq("status", "held")
    .order("held_at", { ascending: true });
  if (error) {
    console.error("listHeldPayouts:", error);
    return res.status(500).json({ error: "Could not load held payouts." });
  }
  res.status(200).json({ payouts: data });
}

/** POST /api/admin/payouts/:id/release — the game happened; pay the owner. */
export async function releaseHeldPayout(req: Request, res: Response) {
  if (!isApprovedAdmin(req)) return res.status(403).json({ error: "Admin access only." });
  const payout = await adminRelease(req.params.id, req.user!.id);
  if (!payout) return res.status(409).json({ error: "This payout isn't on hold any more." });
  res.status(200).json({ payout });
}

/** POST /api/admin/payouts/:id/refund — the game didn't happen properly; refund the players. */
export async function refundHeldPayout(req: Request, res: Response) {
  if (!isApprovedAdmin(req)) return res.status(403).json({ error: "Admin access only." });
  const settings = await getPlatformSettings();
  const game = await adminRefund(req.params.id, req.user!.id, settings);
  if (!game) return res.status(409).json({ error: "This payout isn't on hold any more." });
  res.status(200).json({ ok: true });
}
