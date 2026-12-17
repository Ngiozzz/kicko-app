import { supabase } from "../config/supabase.js";

// Deleting a venue never erases its row: the database would erase its
// bookings, payments, refunds and payouts along with it. Instead the venue is
// suspended with this reason, which hides it from players, its owner and its
// managers. An admin can still see it and bring it back.
export const VENUE_DELETED = "Deleted from Kicko";
/** For `.or()`: leaves out deleted venues. */
export const NOT_DELETED = `rejection_reason.is.null,rejection_reason.neq."${VENUE_DELETED}"`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Why this venue can't be deleted yet, or null if nothing stands in the way. Throws if it can't tell. */
async function whatBlocksRemoval(venueId: string): Promise<string | null> {
  const now = new Date().toISOString();
  const [bookings, sessions, payouts, bookingRefunds, sessionRefunds] = await Promise.all([
    // A paid group game is also a booking, so it's counted there, not under sessions.
    supabase.from("bookings").select("id").eq("venue_id", venueId).in("status", ["pending_payment", "confirmed"]).gte("end_at", now),
    supabase.from("match_sessions").select("id").eq("venue_id", venueId).in("phase", ["joining", "paying", "awaiting_decision"]).gte("end_at", now),
    supabase.from("payouts").select("id").eq("venue_id", venueId).in("status", ["pending", "held", "failed"]),
    supabase.from("refunds").select("id, booking:bookings!inner(venue_id)").eq("booking.venue_id", venueId).in("status", ["pending", "approved", "processing", "failed"]),
    supabase
      .from("refunds")
      .select("id, participant:session_participants!inner(session:match_sessions!inner(venue_id))")
      .eq("participant.session.venue_id", venueId)
      .in("status", ["pending", "approved", "processing", "failed"]),
  ]);
  for (const r of [bookings, sessions, payouts, bookingRefunds, sessionRefunds]) if (r.error) throw r.error;

  const games = bookings.data!.length + sessions.data!.length;
  const refunds = bookingRefunds.data!.length + sessionRefunds.data!.length;
  const reasons = [
    games && plural(games, "upcoming game"),
    refunds && `${plural(refunds, "refund")} still going to players`,
    payouts.data!.length && `${plural(payouts.data!.length, "payout")} still to be sent`,
  ].filter(Boolean) as string[];
  if (!reasons.length) return null;
  const list = reasons.length > 1 ? `${reasons.slice(0, -1).join(", ")} and ${reasons[reasons.length - 1]}` : reasons[0];
  return `This venue can't be deleted yet. It has ${list}.`;
}

/** Takes a venue off Kicko, keeping its records. `ownerId` limits it to that owner's venues. */
export async function removeVenue(venueId: string, ownerId?: string): Promise<{ status: number; error?: string }> {
  let query = supabase.from("venues").select("id, status, rejection_reason").eq("id", venueId).or(NOT_DELETED);
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data: venue, error } = await query.maybeSingle();
  if (error) return { status: 500, error: "Could not delete this venue." };
  if (!venue) return { status: 404, error: "Venue not found." };

  let hidden = false;
  try {
    const blocked = await whatBlocksRemoval(venue.id);
    if (blocked) return { status: 409, error: blocked };

    const { error: hideError } = await supabase.from("venues").update({ status: "suspended", rejection_reason: VENUE_DELETED }).eq("id", venue.id);
    if (hideError) throw hideError;
    hidden = true;

    // Someone may have booked between the check and the venue disappearing.
    const late = await whatBlocksRemoval(venue.id);
    if (late) {
      await restore(venue);
      return { status: 409, error: late };
    }
  } catch (err) {
    console.error("removeVenue error:", err);
    if (hidden) await restore(venue);
    return { status: 500, error: "Could not delete this venue." };
  }

  const { error: managersError } = await supabase.from("users").update({ venue_id: null }).eq("venue_id", venue.id);
  if (managersError) console.error("removeVenue: could not unassign managers", managersError);
  return { status: 204 };
}

async function restore(venue: { id: string; status: string; rejection_reason: string | null }) {
  const { error } = await supabase.from("venues").update({ status: venue.status, rejection_reason: venue.rejection_reason }).eq("id", venue.id).eq("rejection_reason", VENUE_DELETED);
  if (error) console.error(`removeVenue: could not put venue ${venue.id} back`, error);
}
