import { supabase } from "../config/supabase.js";

type Owed = { booking_id?: string; session_id?: string; venue_id: string; owner_id: string; amount: number };

/** Adds the venue's payout for a paid game if it has none. Returns true if one was missing. */
export async function ensurePayout(owed: Owed): Promise<boolean> {
  const query = supabase.from("payouts").select("id").limit(1);
  const { data, error } = owed.session_id ? await query.eq("session_id", owed.session_id) : await query.eq("booking_id", owed.booking_id!);
  if (error || data?.length) return false;
  const { data: added, error: insertError } = await supabase.from("payouts").insert({ ...owed, status: "pending" }).select("id").single();
  if (insertError || !added) return false;
  // Cancelled in the meantime? Then the venue isn't owed after all.
  const { data: live } = owed.session_id
    ? await supabase.from("match_sessions").select("id").eq("id", owed.session_id).eq("phase", "funded").maybeSingle()
    : await supabase.from("bookings").select("id").eq("id", owed.booking_id!).neq("status", "cancelled").maybeSingle();
  if (live) return true;
  await supabase.from("payouts").delete().eq("id", added.id).eq("status", "pending");
  return false;
}
