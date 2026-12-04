import { supabase } from "../config/supabase.js";
import { toPaystackPhone } from "./paystack.service.js";

// Saving a person's own number as verified, without paying for SMS codes
// (decided 2026-12-04): see 20261209000000_phone_verified.sql for the two
// ways a number gets proven. Numbers are stored as +2547XXXXXXXX.

export type VerifySource = "mpesa" | "telegram";
export type VerifyResult = "verified" | "taken" | "invalid" | "manager";

/**
 * Saves `raw` as the user's verified number. Refuses (and changes nothing)
 * when it isn't a Kenyan mobile number, or another account already has it:
 * a number is only ever moved by its owner, through Settings. Managers sign
 * in with their number, so theirs is never changed here.
 */
export async function saveVerifiedPhone(userId: string, raw: string, source: VerifySource): Promise<VerifyResult> {
  const phone = toPaystackPhone(raw);
  if (!phone) return "invalid";

  const { data: user } = await supabase.from("users").select("role, phone").eq("id", userId).maybeSingle();
  if (!user) return "invalid";
  if (user.role === "manager") return "manager";

  const local = phone.slice(4); // 7XXXXXXXX: matches however an older row was typed
  const { data: others } = await supabase.from("users").select("id").neq("id", userId).or(`phone.eq.${phone},phone.eq.0${local},phone.eq.254${local},phone.eq.${local}`).limit(1);
  if (others?.length) return "taken";

  const { error } = await supabase.from("users").update({ phone, phone_verified_at: new Date().toISOString() }).eq("id", userId);
  if (error) {
    console.error(`saveVerifiedPhone (${source}) error:`, error);
    return error.code === "23505" ? "taken" : "invalid";
  }
  return "verified";
}
