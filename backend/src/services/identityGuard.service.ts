import crypto from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../config/supabase.js";
import { notify } from "./notifications.service.js";

// While Supabase's "Confirm email" is off, anyone can sign up with someone
// else's address. When that person later presses "Continue with Google",
// Supabase joins the two accounts and leaves the stranger's password working.
// Google proves who owns the address and the older password doesn't, so the
// first time we see such an account we drop whatever the password holder left:
// the password, their sessions, their Telegram link and their alert devices.

/** Set in app_metadata (only the service key can write it) once an account has been through this. */
const DONE_FLAG = "pre_google_access_cleared";
/** Auto-confirmed sign-ups are "confirmed" the moment they're made; tapping an emailed link takes longer. */
const AUTO_CONFIRM_MS = 5000;

const running = new Map<string, Promise<void>>();
/** Covers requests that read the account just before the flag was saved. */
const cleared = new Set<string>();

const time = (v: string | undefined | null) => (v ? new Date(v).getTime() : NaN);

function needsClearing(user: User, role: string): boolean {
  // Staff logins are made by an admin or owner, not by whoever typed the address.
  if (role !== "player" && role !== "owner") return false;
  if (user.app_metadata?.[DONE_FLAG]) return false;

  const identities = user.identities ?? [];
  const password = identities.find((i) => i.provider === "email");
  const external = identities.filter((i) => i.provider !== "email" && i.provider !== "phone");
  if (!password || !external.length) return false;
  // Google came first, and its owner added a password later.
  if (external.every((i) => time(i.created_at) <= time(password.created_at))) return false;
  // They opened a confirmation email before ever using Google, so the address was already proven.
  if (time(user.email_confirmed_at) - time(user.created_at) > AUTO_CONFIRM_MS) return false;
  return true;
}

/** How this session signed in ("oauth", "password", "recovery"…). The token was already checked by Supabase. */
function signInMethods(token: string): string[] {
  try {
    const { amr } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return (Array.isArray(amr) ? amr : []).map((a) => String(a?.method ?? a));
  } catch {
    return [];
  }
}

/**
 * Replaces the password through the person's own session: Supabase then signs
 * out every other session and keeps this one. (With the service key it would
 * sign them out too.)
 */
async function replacePasswordKeepingSession(token: string, password: string): Promise<boolean> {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  });
  return res.ok;
}

async function clear(user: User, role: string, token: string): Promise<void> {
  const password = crypto.randomBytes(32).toString("base64url");
  if (!(await replacePasswordKeepingSession(token, password))) {
    // Signs everyone out, the owner too. They get back in with Google.
    const { error } = await supabase.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
  }
  for (const table of ["telegram_links", "telegram_link_codes", "push_subscriptions"]) {
    const { error } = await supabase.from(table).delete().eq("user_id", user.id);
    if (error) throw error;
  }
  // Last, so a failure above is tried again on the next request.
  const { error } = await supabase.auth.admin.updateUserById(user.id, { app_metadata: { [DONE_FLAG]: new Date().toISOString() } });
  if (error) throw error;
  cleared.add(user.id);

  await notify({
    userId: user.id,
    type: "password_removed",
    title: "Your old password was removed",
    body:
      `You now sign in with Google, so the password this account had before no longer works. Check that the phone number${role === "owner" ? " and payout details" : ""} in Settings ${role === "owner" ? "are" : "is"} yours, ` +
      "and reconnect Telegram if you use it. To have a password again, use “Forgot password” on the sign-in page.",
    link: role === "owner" ? "/owner/settings" : "/player/settings",
  });
}

/**
 * Returns false when this session must be refused: it got in with the old
 * password. Only a Google session clears the account, so a stranger's request
 * can't get the owner signed out.
 */
export async function clearPreGoogleAccess(user: User, role: string, token: string): Promise<boolean> {
  if (!needsClearing(user, role)) return true;

  const methods = signInMethods(token);
  if (!methods.includes("oauth")) {
    // An emailed reset link proves the address too, but they're in the middle of choosing a password: leave it be.
    return ["recovery", "otp", "magiclink"].some((m) => methods.includes(m));
  }
  if (cleared.has(user.id)) return true;

  const job = running.get(user.id) ?? clear(user, role, token).finally(() => running.delete(user.id));
  running.set(user.id, job);
  try {
    await job;
  } catch (err) {
    // The owner isn't locked out by a hiccup; the next request tries again.
    console.error("clearPreGoogleAccess error:", err);
  }
  return true;
}
