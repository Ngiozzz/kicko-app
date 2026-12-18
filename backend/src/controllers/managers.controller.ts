import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { NOT_DELETED } from "../services/removeVenue.service.js";
import { setLoginBlocked } from "../services/loginBlock.service.js";

// users<->venues has two FK paths now (venues.owner_id, and this
// migration's users.venue_id) — same ambiguous-embed trap as thurfa's
// bookings<->users, so the venue embed has to pin the FK explicitly.
const MANAGER_COLUMNS = "id, name, email, phone, suspended, venue_id, created_at, venue:venues!users_venue_id_fkey(id, name)";

// Supabase's Phone auth provider turned out to require a real, fully
// configured SMS provider (Twilio Account SID/Auth Token/Message Service
// SID) just to save the setting — even with phone confirmations turned
// off and no OTP ever sent. Rather than wire up a paid SMS account for a
// login flow that never actually sends a text, managers authenticate
// through Supabase's already-working Email provider with a deterministic,
// never-shown placeholder address derived from their phone number. The
// frontend sign-in page computes this exact same address from what the
// manager types — see sign-in.tsx's managerPhoneToEmail — so both sides
// must stay in sync if this ever changes.
function managerPhoneToEmail(phone: string): string {
  return `${phone.replace(/\D/g, "")}@manager.kicko.internal`;
}

function requireOwner(req: Request, res: Response): boolean {
  if (req.user!.role !== "owner") {
    res.status(403).json({ error: "Only venue owners can manage staff." });
    return false;
  }
  return true;
}

/** Lists the caller's own managers — owners only, scoped to owner_id. */
export async function listManagers(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;

  const { data, error } = await supabase
    .from("users")
    .select(MANAGER_COLUMNS)
    .eq("owner_id", req.user!.id)
    .eq("role", "manager")
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: "Could not load managers." });
  res.status(200).json({ managers: data });
}

/**
 * Invites a manager by phone + a temporary password the owner sets and
 * relays themselves (call/WhatsApp) — no email or SMS/OTP required. See
 * managerPhoneToEmail above for how sign-in actually works under the hood.
 */
export async function createManager(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;

  const { name, phone, password, email, venue_id } = req.body;

  if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "Name is required." });
  if (typeof phone !== "string" || !/^\+?[0-9]{7,15}$/.test(phone.trim())) {
    return res.status(400).json({ error: "A valid phone number is required." });
  }
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  if (email !== undefined && email !== "" && !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "That email doesn't look right." });
  if (typeof venue_id !== "string" || !venue_id) return res.status(400).json({ error: "Pick a venue to assign this manager to." });

  const { data: venue } = await supabase.from("venues").select("id").eq("id", venue_id).eq("owner_id", req.user!.id).or(NOT_DELETED).maybeSingle();
  if (!venue) return res.status(404).json({ error: "Venue not found." });

  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: managerPhoneToEmail(phone.trim()),
    password,
    email_confirm: true,
    user_metadata: { name: name.trim() },
  });
  if (createError) {
    // Supabase's own message here talks about "email" (the synthetic
    // one), which would be a confusing thing to show an owner inviting by
    // phone — the only realistic trigger is a duplicate phone number.
    const message = /already been registered|already exists/i.test(createError.message) ? "A manager with this phone number already exists." : createError.message;
    return res.status(400).json({ error: message });
  }

  // Overwrites the trigger's default insert (role defaults to 'player',
  // and email would be the synthetic auth address) with the real values —
  // same override pattern as createAdmin.
  const { data, error } = await supabase
    .from("users")
    .update({ role: "manager", owner_id: req.user!.id, venue_id, phone: phone.trim(), email: email || null })
    .eq("id", created.user.id)
    .select(MANAGER_COLUMNS)
    .single();

  if (error || !data) {
    // Roll back the auth user rather than leave an orphaned account stuck as 'player'.
    await supabase.auth.admin.deleteUser(created.user.id);
    return res.status(500).json({ error: "Could not provision this manager account." });
  }
  res.status(201).json({ manager: data });
}

/** Removes a manager — owners only, scoped to their own. Frees the venue back to "unmanaged". */
export async function deleteManager(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;

  const { data: target } = await supabase.from("users").select("owner_id").eq("id", req.params.id).eq("role", "manager").maybeSingle();
  if (!target || target.owner_id !== req.user!.id) return res.status(404).json({ error: "Manager not found." });

  const { error } = await supabase.auth.admin.deleteUser(req.params.id);
  if (error) return res.status(500).json({ error: "Could not remove this manager." });
  res.status(204).send();
}

/** The caller's own manager with this id, or null (after sending 404). */
async function ownManager(req: Request, res: Response): Promise<{ id: string; phone: string | null } | null> {
  const { data } = await supabase.from("users").select("id, owner_id, phone").eq("id", req.params.id).eq("role", "manager").maybeSingle();
  if (!data || data.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Manager not found." });
    return null;
  }
  return { id: data.id, phone: data.phone };
}

/**
 * One manager's profile for their owner: details, when they last signed in,
 * and the games they've checked in with a match code (payouts.code_entered_by).
 */
export async function getManager(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;
  if (!(await ownManager(req, res))) return;

  const { data: manager, error } = await supabase.from("users").select(MANAGER_COLUMNS).eq("id", req.params.id).single();
  if (error || !manager) return res.status(500).json({ error: "Could not load this manager." });

  const { data: auth } = await supabase.auth.admin.getUserById(req.params.id);

  // Activity is a nice-to-have: if the embed ever fails, still show the profile.
  const { data: checkins, count } = await supabase
    .from("payouts")
    .select("id, amount, code_entered_at, venue:venues(name), booking:bookings(start_at, end_at)", { count: "exact" })
    .eq("code_entered_by", req.params.id)
    .order("code_entered_at", { ascending: false })
    .limit(10);

  res.status(200).json({
    manager,
    last_sign_in_at: auth?.user?.last_sign_in_at ?? null,
    checkins: checkins ?? [],
    checkin_count: count ?? 0,
  });
}

/**
 * Edits a manager: name, phone (which is also how they sign in), email,
 * venue, or suspended. Only the fields sent are changed.
 */
export async function updateManager(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;
  const current = await ownManager(req, res);
  if (!current) return;

  const { name, phone, email, venue_id, suspended } = req.body ?? {};
  const patch: Record<string, unknown> = {};

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "Name can't be empty." });
    patch.name = name.trim();
  }
  if (email !== undefined) {
    if (email !== null && email !== "" && (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email))) return res.status(400).json({ error: "That email doesn't look right." });
    patch.email = email ? String(email).trim() : null;
  }
  if (venue_id !== undefined) {
    if (typeof venue_id !== "string" || !venue_id) return res.status(400).json({ error: "Pick a venue." });
    const { data: venue } = await supabase.from("venues").select("id").eq("id", venue_id).eq("owner_id", req.user!.id).or(NOT_DELETED).maybeSingle();
    if (!venue) return res.status(404).json({ error: "Venue not found." });
    patch.venue_id = venue_id;
  }
  if (suspended !== undefined) {
    if (typeof suspended !== "boolean") return res.status(400).json({ error: "Invalid status." });
    patch.suspended = suspended;
  }
  if (phone !== undefined) {
    if (typeof phone !== "string" || !/^\+?[0-9]{7,15}$/.test(phone.trim())) return res.status(400).json({ error: "A valid phone number is required." });
    if (phone.trim() !== current.phone) {
      // Their sign-in address is derived from the phone number, so it moves with it.
      const { error: authError } = await supabase.auth.admin.updateUserById(current.id, { email: managerPhoneToEmail(phone.trim()), email_confirm: true });
      if (authError) {
        const message = /already been registered|already exists/i.test(authError.message) ? "Another account already uses this phone number." : "Could not change the phone number.";
        return res.status(400).json({ error: message });
      }
      patch.phone = phone.trim();
    }
  }

  if (Object.keys(patch).length === 0) return res.status(400).json({ error: "Nothing to change." });

  const { data, error } = await supabase.from("users").update(patch).eq("id", current.id).select(MANAGER_COLUMNS).single();
  if (error || !data) return res.status(500).json({ error: "Could not save these changes." });
  // Supabase Storage never sees users.suspended, so the login is blocked there too.
  if (typeof patch.suspended === "boolean" && !(await setLoginBlocked(data.id, patch.suspended))) {
    return res.status(500).json({ error: "Saved, but their sign-in couldn't be updated. Try again." });
  }
  res.status(200).json({ manager: data });
}

/**
 * Sets a new temporary password for a manager who's forgotten theirs. The
 * owner relays it themselves, same as when they first added the manager.
 */
export async function resetManagerPassword(req: Request, res: Response) {
  if (!requireOwner(req, res)) return;
  const current = await ownManager(req, res);
  if (!current) return;

  const { password } = req.body ?? {};
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });

  const { error } = await supabase.auth.admin.updateUserById(current.id, { password });
  if (error) return res.status(500).json({ error: "Could not reset the password." });
  res.status(204).send();
}
