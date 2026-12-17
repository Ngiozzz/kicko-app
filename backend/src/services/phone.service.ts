import { supabase } from "../config/supabase.js";
import { notify } from "./notifications.service.js";
import { toPaystackPhone } from "./paystack.service.js";

// Saving a person's own number as verified, without paying for SMS codes
// (decided 2026-12-04): see 20261209000000_phone_verified.sql for the two
// ways a number gets proven. Numbers are stored as +2547XXXXXXXX.

export type VerifySource = "mpesa" | "telegram";
export type VerifyResult = "verified" | "taken" | "invalid" | "manager";

export type PhoneHolder = { id: string; name: string; email: string | null; phone: string; role: string; phone_verified_at: string | null };

/**
 * Every account holding this number, proven ones first. Sign-up stores the
 * number as it was typed ("0712 345 678"), so one number can be on several
 * rows that the database's unique rule doesn't see as the same.
 */
export async function phoneHolders(raw: string): Promise<{ holders: PhoneHolder[]; error: unknown }> {
  const phone = toPaystackPhone(raw);
  const query = supabase.from("users").select("id, name, email, phone, role, phone_verified_at");
  // Digits with anything between them: matches however the row was typed.
  const { data, error } = await (phone ? query.like("phone", `%${phone.slice(4).split("").join("%")}`) : query.eq("phone", raw.trim()));
  const holders = ((data ?? []) as PhoneHolder[]).filter((u) => !phone || toPaystackPhone(u.phone) === phone);
  return { holders: holders.sort((a, b) => Number(Boolean(b.phone_verified_at)) - Number(Boolean(a.phone_verified_at))), error };
}

/**
 * The player to invite for a number someone typed. A player who proved the
 * number wins. If several claim it and none proved it, nobody is picked,
 * since any of them could be a stranger.
 */
export async function findPlayerByPhone(raw: string): Promise<{ player: PhoneHolder | null; status: number; error: string | null }> {
  const { holders, error } = await phoneHolders(raw);
  if (error) return { player: null, status: 500, error: "Could not look up that player." };
  const players = holders.filter((u) => u.role === "player");
  if (!players.length) return { player: null, status: 404, error: "No Kicko player found with that phone number." };
  if (players.length > 1 && !players[0].phone_verified_at) {
    return { player: null, status: 409, error: "More than one account uses that number, so we can't tell who it belongs to. Ask them to verify it in Settings first." };
  }
  return { player: players[0], status: 200, error: null };
}

/**
 * Saves `raw` as the user's verified number. Refuses (and changes nothing)
 * when it isn't a Kenyan mobile number, or another account has proven it.
 * An account that only typed it in loses it to someone who shares it from
 * Telegram, which shows it's theirs. An M-Pesa payment only shows that the
 * phone's owner agreed to pay, maybe for a friend, so it never takes a number
 * from someone else. Managers sign in with their number, so theirs is never
 * changed here.
 */
export async function saveVerifiedPhone(userId: string, raw: string, source: VerifySource): Promise<VerifyResult> {
  const phone = toPaystackPhone(raw);
  if (!phone) return "invalid";

  const { data: user } = await supabase.from("users").select("role, phone").eq("id", userId).maybeSingle();
  if (!user) return "invalid";
  if (user.role === "manager") return "manager";

  const { holders, error: lookupError } = await phoneHolders(phone);
  if (lookupError) return "invalid";
  const others = holders.filter((u) => u.id !== userId);
  if (others.some((u) => u.phone_verified_at || u.role === "manager" || source !== "telegram")) return "taken";
  for (const other of others) {
    const { data: freed } = await supabase.from("users").update({ phone: null }).eq("id", other.id).eq("phone", other.phone).is("phone_verified_at", null).select("id");
    if (!freed?.length) return "taken";
    await notify({
      userId: other.id,
      type: "phone_removed",
      title: "Your phone number was removed",
      body: "Someone else verified that number as theirs. Add your own number in Settings.",
      link: other.role === "owner" ? "/owner/settings" : "/player/settings",
    });
  }

  const { error } = await supabase.from("users").update({ phone, phone_verified_at: new Date().toISOString() }).eq("id", userId);
  if (error) {
    console.error(`saveVerifiedPhone (${source}) error:`, error);
    return error.code === "23505" ? "taken" : "invalid";
  }
  return "verified";
}
