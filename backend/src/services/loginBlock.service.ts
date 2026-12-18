import { supabase } from "../config/supabase.js";

// users.suspended is only checked by this API (requireAuth). Supabase itself
// (Storage, sign-in, session refresh) never sees it, so a suspended person
// could keep using their session to change photos straight in Storage.
// Banning the login in Supabase Auth stops new sign-ins and session refreshes;
// an access token already handed out still works until it expires (about an
// hour), which only database policies can close.

/** Effectively permanent: lifted only by unsuspending. */
const BAN_FOREVER = "876000h";

/**
 * Blocks or unblocks someone's Supabase login to match users.suspended.
 * Returns false if Supabase refused, so the caller can say so.
 * An account with no login (nothing to block) counts as done.
 */
export async function setLoginBlocked(userId: string, blocked: boolean): Promise<boolean> {
  try {
    const { error } = await supabase.auth.admin.updateUserById(userId, { ban_duration: blocked ? BAN_FOREVER : "none" });
    if (!error || error.status === 404) return true;
    console.error(`setLoginBlocked(${userId}, ${blocked}) failed:`, error.message);
  } catch (err) {
    console.error(`setLoginBlocked(${userId}, ${blocked}) failed:`, err);
  }
  return false;
}

/** Run once at start-up: blocks the login of anyone suspended before this existed. */
export async function blockSuspendedLogins(): Promise<void> {
  const { data, error } = await supabase.from("users").select("id").eq("suspended", true);
  if (error) {
    console.error("blockSuspendedLogins: could not list suspended users:", error.message);
    return;
  }
  let failed = 0;
  for (const { id } of data ?? []) {
    if (!(await setLoginBlocked(id, true))) failed++;
  }
  if (failed) console.error(`blockSuspendedLogins: ${failed} of ${data!.length} could not be blocked`);
}
