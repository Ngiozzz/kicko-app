import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { SESSION_COLUMNS } from "./sessions.controller.js";
import { NOT_DELETED, removeVenue } from "../services/removeVenue.service.js";
import { getLogs, type LogLevel } from "../services/logs.service.js";
import { notify } from "../services/notifications.service.js";
import { getPlatformSettings } from "../services/settings.service.js";
import { sideCapacity } from "../services/sideSize.service.js";
import { sendEmail, sendTemplatedEmail, renderEmailTemplate, SAMPLE_VARS, FALLBACK_TEMPLATES, FRONTEND_URL, SUPPORT_EMAIL_URL, wrapper, escapeHtml, type EmailTemplateKey } from "../services/email.service.js";
import { attachMpesaCodes } from "./bookings.controller.js";
import { setLoginBlocked } from "../services/loginBlock.service.js";

// 'ceo' is a full admin-equivalent account — same access, distinct label.
// A pending admin (role='admin', admin_approved_at still null — see
// createAdmin/approveAdmin) does NOT count: they're not functional until
// a ceo approves them.
function isAdminRole(role: string): boolean {
  return role === "admin" || role === "ceo";
}

function requireAdmin(req: Request, res: Response): boolean {
  const { role, admin_approved_at } = req.user!;
  if (role === "ceo" || (role === "admin" && admin_approved_at)) return true;
  res.status(403).json({ error: role === "admin" ? "Your account is awaiting approval." : "Admin access only." });
  return false;
}

/** How many admin/ceo accounts are currently active (not suspended, and approved if 'admin') — the floor a suspend/delete can't cross. */
async function countActiveAdmins(): Promise<number> {
  const [{ count: ceoCount }, { count: approvedAdminCount }] = await Promise.all([
    supabase.from("users").select("id", { count: "exact", head: true }).eq("role", "ceo").eq("suspended", false),
    supabase.from("users").select("id", { count: "exact", head: true }).eq("role", "admin").eq("suspended", false).not("admin_approved_at", "is", null),
  ]);
  return (ceoCount ?? 0) + (approvedAdminCount ?? 0);
}

/** Platform-wide counts for the admin dashboard home. */
export async function getStats(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const [{ data: users, error: usersError }, { data: venues, error: venuesError }, { data: deviceRows, error: deviceError }] = await Promise.all([
    supabase.from("users").select("role, admin_approved_at"),
    supabase.from("venues").select("status").or(NOT_DELETED),
    supabase.from("device_events").select("device_type"),
  ]);

  if (usersError || venuesError || deviceError) return res.status(500).json({ error: "Could not load platform stats." });

  const usersByRole = { player: 0, owner: 0, manager: 0, admin: 0, ceo: 0 };
  for (const u of users!) usersByRole[u.role as keyof typeof usersByRole]++;

  // Admin-created admins stuck awaiting a ceo's sign-off (see
  // admin.controller.ts#createAdmin/approveAdmin) — surfaced as a sidebar
  // badge on Users so it isn't easy to miss.
  const pendingAdminApprovals = users!.filter((u) => u.role === "admin" && !u.admin_approved_at).length;

  const venuesByStatus = { pending: 0, verified: 0, suspended: 0 };
  for (const v of venues!) venuesByStatus[v.status as keyof typeof venuesByStatus]++;

  // Counts signup/sign-in events, not unique users — a proxy for usage by
  // device, not a headcount (see device_events migration).
  const deviceBreakdown = { mobile: 0, tablet: 0, desktop: 0, other: 0 };
  for (const d of deviceRows!) deviceBreakdown[d.device_type as keyof typeof deviceBreakdown]++;

  res.status(200).json({
    totalUsers: users!.length,
    usersByRole,
    pendingAdminApprovals,
    totalVenues: venues!.length,
    venuesByStatus,
    deviceBreakdown,
  });
}

/** Every account on the platform, across all roles — optionally filtered by ?role=. */
export async function listUsers(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  let query = supabase
    .from("users")
    .select("id, role, name, email, phone, suspended, owner_id, sport, position, avatar_url, admin_approved_at, admin_approved_by, created_at")
    .order("created_at", { ascending: false });

  const role = req.query.role;
  if (typeof role === "string" && ["player", "owner", "manager", "admin", "ceo"].includes(role)) {
    query = query.eq("role", role);
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: "Could not load users." });

  // Owners' venue counts are genuinely useful admin-card metadata and cheap
  // to attach — one grouped query, not a per-row join.
  const ownerIds = data.filter((u) => u.role === "owner").map((u) => u.id);
  const venueCounts = new Map<string, number>();
  if (ownerIds.length > 0) {
    const { data: venues } = await supabase.from("venues").select("owner_id").in("owner_id", ownerIds);
    for (const v of venues ?? []) venueCounts.set(v.owner_id, (venueCounts.get(v.owner_id) ?? 0) + 1);
  }

  const shaped = data.map((u) => ({ ...u, venue_count: u.role === "owner" ? venueCounts.get(u.id) ?? 0 : null }));
  res.status(200).json({ users: shaped });
}

/** One user's full profile plus role-appropriate activity — the admin card's "more information" drill-down. */
export async function getUserDetail(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data: user, error } = await supabase
    .from("users")
    .select("id, role, name, email, phone, suspended, owner_id, sport, position, avatar_url, admin_approved_at, admin_approved_by, created_at")
    .eq("id", req.params.id)
    .maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load this user." });
  if (!user) return res.status(404).json({ error: "User not found." });

  const activity: Record<string, unknown> = {};

  if (user.role === "player") {
    const [{ data: recentBookings }, { count: totalBookings }, { data: paidBookings }, { count: sessionsOrganized }] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, venue:venues(name), start_at, total_amount, status, payment_status, booking_type")
        .eq("player_id", user.id)
        .order("start_at", { ascending: false })
        .limit(8),
      supabase.from("bookings").select("id", { count: "exact", head: true }).eq("player_id", user.id),
      supabase.from("bookings").select("total_amount").eq("player_id", user.id).eq("payment_status", "paid"),
      supabase.from("match_sessions").select("id", { count: "exact", head: true }).eq("organizer_id", user.id),
    ]);
    activity.recentBookings = recentBookings ?? [];
    activity.totalBookings = totalBookings ?? 0;
    activity.totalSpent = (paidBookings ?? []).reduce((sum, b) => sum + Number(b.total_amount), 0);
    activity.sessionsOrganized = sessionsOrganized ?? 0;
  } else if (user.role === "owner") {
    const { data: venues } = await supabase
      .from("venues")
      .select("id, name, location, sport, status, price_peak")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });
    activity.venues = venues ?? [];
  } else if (user.role === "manager" && user.owner_id) {
    const { data: owner } = await supabase.from("users").select("id, name, email, phone").eq("id", user.owner_id).maybeSingle();
    activity.managedBy = owner ?? null;
  }

  res.status(200).json({ user, activity });
}

/** Toggle a user's suspended flag — locks them out of the platform (see requireAuth). */
export async function setUserSuspended(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { suspended } = req.body;
  if (typeof suspended !== "boolean") {
    return res.status(400).json({ error: "suspended must be a boolean." });
  }
  if (req.params.id === req.user!.id) {
    return res.status(400).json({ error: "You can't suspend your own account." });
  }

  const { data: target, error: targetError } = await supabase.from("users").select("role, suspended, admin_approved_at").eq("id", req.params.id).maybeSingle();
  if (targetError) return res.status(500).json({ error: "Could not load this user." });
  if (!target) return res.status(404).json({ error: "User not found." });
  // Otherwise one admin could lock out every CEO, or undo a CEO's decision
  // about another. A CEO can't suspend themselves, so one always stays active.
  if (target.role === "ceo" && req.user!.role !== "ceo") {
    return res.status(403).json({ error: "Only a CEO can suspend or unsuspend another CEO." });
  }

  if (suspended) {
    // Only a target that actually counts toward countActiveAdmins() can be
    // "the last one" — a still-pending admin was never part of that floor.
    const targetCounts = target.role === "ceo" || (target.role === "admin" && target.admin_approved_at);
    if (targetCounts && !target.suspended && (await countActiveAdmins()) <= 1) {
      return res.status(400).json({ error: "You can't suspend the last remaining admin." });
    }
  }

  const { data, error } = await supabase
    .from("users")
    .update({ suspended })
    .eq("id", req.params.id)
    .select("id, role, name, email, phone, suspended, owner_id, avatar_url, admin_approved_at, admin_approved_by, created_at")
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not update this user." });
  if (!data) return res.status(404).json({ error: "User not found." });
  // Supabase Storage never sees users.suspended, so the login is blocked there too.
  if (!(await setLoginBlocked(data.id, suspended))) {
    return res.status(500).json({ error: suspended ? "Suspended, but their sign-in couldn't be blocked. Press Suspend again." : "Unsuspended, but their sign-in couldn't be unblocked. Press Unsuspend again." });
  }
  res.status(200).json({ user: data });
}

/** Every venue on the platform, across all owners — optionally filtered by ?status=. */
export async function listAllVenues(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  let query = supabase
    .from("venues")
    .select("*, owner:owner_id(id, name, email)")
    .order("created_at", { ascending: false });

  const status = req.query.status;
  if (typeof status === "string" && ["pending", "verified", "suspended"].includes(status)) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: "Could not load venues." });
  res.status(200).json({ venues: data });
}

/** A single venue with owner contact info, for the moderation detail screen. */
export async function getAdminVenue(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data, error } = await supabase
    .from("venues")
    .select("*, owner:owner_id(id, name, email, phone)")
    .eq("id", req.params.id)
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not load venue." });
  if (!data) return res.status(404).json({ error: "Venue not found." });
  res.status(200).json({ venue: data });
}

/**
 * Sets a venue's moderation status — verify, suspend (with a reason), or
 * send back to pending ("unverify", for pulling a live listing back into
 * review without the harsher "suspended" framing). Not gated to any
 * particular starting status — an admin can act on a venue regardless of
 * its current state, e.g. suspending one that's already verified.
 */
export async function setVenueStatus(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { status, rejection_reason } = req.body;
  if (status !== "verified" && status !== "suspended" && status !== "pending") {
    return res.status(400).json({ error: "status must be 'verified', 'suspended', or 'pending'." });
  }
  if (status === "suspended" && (typeof rejection_reason !== "string" || !rejection_reason.trim())) {
    return res.status(400).json({ error: "A reason is required to suspend a venue." });
  }

  const { data, error } = await supabase
    .from("venues")
    .update({ status, rejection_reason: status === "suspended" ? rejection_reason.trim() : null })
    .eq("id", req.params.id)
    .select("*, owner:owner_id(id, name, email)")
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not update this venue." });
  if (!data) return res.status(404).json({ error: "Venue not found." });

  if (status === "verified" || status === "suspended") {
    await notify({
      userId: data.owner_id,
      type: "venue_status_changed",
      title: status === "verified" ? "Venue verified" : "Venue suspended",
      body: status === "verified" ? data.name : `${data.name} — ${rejection_reason.trim()}`,
      link: `/owner/venues/${data.id}`,
    });
    if (data.owner?.email) {
      if (status === "verified") {
        await sendTemplatedEmail("venue_verified", data.owner.email, {
          venueName: data.name,
          venuePageUrl: `${FRONTEND_URL}/owner/venues/${data.id}`,
          manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
        });
      } else {
        await sendTemplatedEmail("venue_suspended", data.owner.email, {
          venueName: data.name,
          reason: rejection_reason.trim(),
          appealUrl: SUPPORT_EMAIL_URL,
          manageNotificationsUrl: `${FRONTEND_URL}/owner/settings`,
        });
      }
    }
  }

  res.status(200).json({ venue: data });
}

/**
 * Lets admin add/replace a venue's photos directly — for owners who paid
 * the KES 500 photo-assist fee (see venues.controller.ts#requestVenuePhotoAssist)
 * or who just asked for help out of band. Clears photo_assist_requested_at
 * so the venue drops off the admin "photo help requested" queue either way.
 */
export async function setVenuePhotos(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { photos } = req.body;
  if (!Array.isArray(photos) || photos.some((p) => typeof p !== "string") || photos.length > 5) {
    return res.status(400).json({ error: "photos must be a list of up to 5 URLs." });
  }

  const { data, error } = await supabase
    .from("venues")
    .update({ photos, photo_assist_requested_at: null })
    .eq("id", req.params.id)
    .select("*, owner:owner_id(id, name, email)")
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not update this venue's photos." });
  if (!data) return res.status(404).json({ error: "Venue not found." });

  await notify({
    userId: data.owner_id,
    type: "venue_photos_updated",
    title: "Venue photos updated",
    body: `The Kicko team updated the photos for ${data.name}.`,
    link: `/owner/venues/${data.id}/edit`,
  });

  res.status(200).json({ venue: data });
}

/** Removes a review — moderation only (abusive or spam content, or a flag the admin agrees with). */
export async function deleteReview(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { error } = await supabase.from("reviews").delete().eq("id", req.params.id);
  if (error) return res.status(500).json({ error: "Could not delete this review." });
  res.status(204).send();
}

/** Clears an owner-raised flag without deleting the review — the admin looked at it and decided it doesn't need action. */
export async function dismissReviewFlag(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data, error } = await supabase
    .from("reviews")
    .update({ flagged_at: null, flagged_by: null, flag_reason: null })
    .eq("id", req.params.id)
    .select("id, booking_id, venue_id, rating, comment, created_at, flagged_at, flag_reason, player:users!player_id(id, name)")
    .maybeSingle();
  if (error) return res.status(500).json({ error: "Could not dismiss this flag." });
  if (!data) return res.status(404).json({ error: "Review not found." });
  res.status(200).json({ review: data });
}

/** Takes a venue off Kicko. Its bookings and money records are kept, and setVenueStatus can bring it back (see removeVenue.service.ts). */
export async function deleteVenue(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { status, error } = await removeVenue(req.params.id);
  if (error) return res.status(status).json({ error });
  res.status(204).send();
}

const USER_COLUMNS = "id, role, name, email, phone, suspended, owner_id, avatar_url, admin_approved_at, admin_approved_by, created_at";

/**
 * Provisions a new admin or ceo account — the only way one gets created,
 * since both are deliberately excluded from public sign-up (see
 * ..._harden_signup_role.sql). Two-step, same as the original test-account
 * script: create the auth user with the service-role client (bypassing the
 * signup trigger's role trust entirely), then set the role directly.
 */
export async function createAdmin(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { name, email, password, phone, role } = req.body;
  if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "Name is required." });
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "A valid email is required." });
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  const accountRole = role === "ceo" ? "ceo" : "admin";
  // Only an existing ceo can mint another one — a plain admin can still
  // provision other admins, just not itself widen the top of the hierarchy.
  if (accountRole === "ceo" && req.user!.role !== "ceo") {
    return res.status(403).json({ error: "Only a CEO can create another CEO account." });
  }

  // A ceo already had to authorize this by being the one calling this
  // endpoint (or, for accountRole='admin', is simply trusted the same way
  // ceo-creation already is) — no point making them separately approve
  // their own action. A plain admin creating another admin still needs a
  // ceo's sign-off before that new account can do anything.
  const selfApproved = req.user!.role === "ceo";

  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: name.trim() },
  });
  if (createError) return res.status(400).json({ error: createError.message });

  const { data, error } = await supabase
    .from("users")
    .update({
      role: accountRole,
      phone: phone || null,
      admin_approved_at: selfApproved ? new Date().toISOString() : null,
      admin_approved_by: selfApproved ? req.user!.id : null,
    })
    .eq("id", created.user.id)
    .select(USER_COLUMNS)
    .single();

  if (error || !data) {
    // Roll back the auth user rather than leave an orphaned account stuck as 'player'.
    await supabase.auth.admin.deleteUser(created.user.id);
    return res.status(500).json({ error: "Could not provision this account." });
  }

  if (!selfApproved) {
    const { data: ceos } = await supabase.from("users").select("id, email").eq("role", "ceo");
    for (const ceo of ceos ?? []) {
      await notify({
        userId: ceo.id,
        type: "admin_approval_requested",
        title: "New admin awaiting approval",
        body: `${data.name} (${data.email}) needs your approval before they can access the dashboard.`,
        link: "/admin-dashboard/users",
      });
      if (ceo.email) {
        await sendEmail({
          to: ceo.email,
          subject: "New admin awaiting your approval",
          html: wrapper(
            `<h2 style="margin:0 0 12px;">New admin awaiting approval</h2><p><strong>${escapeHtml(data.name)}</strong> (${escapeHtml(
              data.email
            )}) was just added as an admin and needs your approval before they can access the dashboard.</p><p><a href="${FRONTEND_URL}/admin-dashboard/users" style="color:#C08A3E;font-weight:600;">Review in Users →</a></p>`
          ),
        });
      }
    }
  }

  res.status(201).json({ user: data });
}

/** CEO-only. Activates a pending admin account created by another admin (see createAdmin's selfApproved logic). */
export async function approveAdmin(req: Request, res: Response) {
  if (req.user!.role !== "ceo") {
    return res.status(403).json({ error: "Only a CEO can approve new admin accounts." });
  }

  const { data: target, error: targetError } = await supabase.from("users").select("id, role, admin_approved_at").eq("id", req.params.id).maybeSingle();
  if (targetError) return res.status(500).json({ error: "Could not load this user." });
  if (!target) return res.status(404).json({ error: "User not found." });
  if (target.role !== "admin") return res.status(400).json({ error: "Only pending admin accounts can be approved here." });
  if (target.admin_approved_at) return res.status(400).json({ error: "This account is already approved." });

  const { data, error } = await supabase
    .from("users")
    .update({ admin_approved_at: new Date().toISOString(), admin_approved_by: req.user!.id })
    .eq("id", target.id)
    .select(USER_COLUMNS)
    .single();

  if (error || !data) return res.status(500).json({ error: "Could not approve this account." });

  await notify({
    userId: data.id,
    type: "admin_approved",
    title: "Account approved",
    body: "You now have full admin access.",
    link: "/admin-dashboard",
  });

  res.status(200).json({ user: data });
}

/** Deletes an admin/ceo account entirely — scoped to admin-role targets only. */
export async function deleteAdmin(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  if (req.params.id === req.user!.id) {
    return res.status(400).json({ error: "You can't delete your own account." });
  }

  const { data: target } = await supabase.from("users").select("role, suspended, admin_approved_at").eq("id", req.params.id).maybeSingle();
  if (!target) return res.status(404).json({ error: "User not found." });
  if (!isAdminRole(target.role)) return res.status(400).json({ error: "Only admin/ceo accounts can be deleted here." });
  // ceo accounts can never be deleted through this endpoint — by anyone,
  // including another ceo. Undeletable is a deliberate, permanent
  // protection, not just "needs a higher role" (that was the old rule).
  if (target.role === "ceo") {
    return res.status(403).json({ error: "CEO accounts can't be deleted." });
  }
  const targetCounts = target.role === "admin" && target.admin_approved_at;
  if (targetCounts && !target.suspended && (await countActiveAdmins()) <= 1) {
    return res.status(400).json({ error: "You can't delete the last remaining admin." });
  }

  const { error } = await supabase.auth.admin.deleteUser(req.params.id);
  if (error) return res.status(500).json({ error: "Could not delete this admin account." });
  res.status(204).send();
}

const LOG_LEVELS: LogLevel[] = ["info", "warn", "error"];

/** Recent in-process server logs — request lines plus unhandled-error detail, newest first. */
export async function getServerLogs(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const levelParam = req.query.level;
  const level = typeof levelParam === "string" && LOG_LEVELS.includes(levelParam as LogLevel) ? (levelParam as LogLevel) : undefined;

  const limitParam = Number(req.query.limit);
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 500) : undefined;

  res.status(200).json({ logs: getLogs({ level, limit }) });
}

/** Platform-wide payment totals for the admin Payments home. */
export async function getPaymentsOverview(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const [{ data: bookings, error: bookingsError }, { data: payouts, error: payoutsError }, { data: refunds, error: refundsError }] = await Promise.all([
    supabase.from("bookings").select("total_amount, payment_status"),
    supabase.from("payouts").select("amount, status"),
    supabase.from("refunds").select("amount, status"),
  ]);

  if (bookingsError || payoutsError || refundsError) return res.status(500).json({ error: "Could not load payments overview." });

  // "Collected" = what players actually paid, including the service fee —
  // partially_refunded bookings still collected the original full amount,
  // so they count here same as fully paid ones.
  const totalCollected = (bookings ?? [])
    .filter((b) => b.payment_status === "paid" || b.payment_status === "partially_refunded")
    .reduce((sum, b) => sum + Number(b.total_amount), 0);
  const paidOut = (payouts ?? []).filter((p) => p.status === "paid").reduce((sum, p) => sum + Number(p.amount), 0);
  const refunded = (refunds ?? []).filter((r) => r.status === "completed").reduce((sum, r) => sum + Number(r.amount), 0);
  // Same "needs attention" definition as owner/payments.tsx's client-side filter.
  const needsAttention = (payouts ?? []).filter((p) => p.status === "failed" || p.status === "held").length + (refunds ?? []).filter((r) => r.status === "pending" || r.status === "failed").length;

  res.status(200).json({ totalCollected, paidOut, refunded, needsAttention });
}

/**
 * CEO-only. The business's actual financial state — unlike
 * getPaymentsOverview (visible to any admin), this surfaces Kicko's own
 * take: platformProfit is the sum of service_fee across paid bookings,
 * which is never paid out to an owner and never refunded (see
 * pricing.service.ts#computeFeeInclusiveRefund), so it's exactly the
 * platform's margin — no separate ledger needed.
 */
export async function getFinanceOverview(req: Request, res: Response) {
  if (req.user!.role !== "ceo") {
    return res.status(403).json({ error: "Only a CEO can view business finances." });
  }

  const [{ data: bookings, error: bookingsError }, { data: payouts, error: payoutsError }, { data: refunds, error: refundsError }] = await Promise.all([
    supabase.from("bookings").select("total_amount, service_fee, payment_status"),
    supabase.from("payouts").select("amount, status"),
    supabase.from("refunds").select("amount, status"),
  ]);

  if (bookingsError || payoutsError || refundsError) return res.status(500).json({ error: "Could not load business finances." });

  // Same "paid" definition as getPaymentsOverview — a partially_refunded
  // booking still collected its full amount (and fee) up front.
  const paidBookings = (bookings ?? []).filter((b) => b.payment_status === "paid" || b.payment_status === "partially_refunded");
  const totalRevenue = paidBookings.reduce((sum, b) => sum + Number(b.total_amount), 0);
  const platformProfit = paidBookings.reduce((sum, b) => sum + Number(b.service_fee), 0);
  const totalPayouts = (payouts ?? []).filter((p) => p.status === "paid").reduce((sum, p) => sum + Number(p.amount), 0);
  const totalRefunded = (refunds ?? []).filter((r) => r.status === "completed").reduce((sum, r) => sum + Number(r.amount), 0);

  res.status(200).json({ totalRevenue, platformProfit, totalPayouts, totalRefunded });
}

/**
 * CEO-only. The same paid-bookings pool getFinanceOverview sums
 * platform-wide, re-grouped by venue and sorted by profit descending — the
 * "which venues actually make Kicko money" drill-down off the Finance page.
 */
export async function getFinanceByVenue(req: Request, res: Response) {
  if (req.user!.role !== "ceo") {
    return res.status(403).json({ error: "Only a CEO can view business finances." });
  }

  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("venue_id, total_amount, service_fee, payment_status, venue:venues(name)")
    .returns<{ venue_id: string; total_amount: number; service_fee: number; payment_status: string; venue: { name: string } | null }[]>();
  if (error) return res.status(500).json({ error: "Could not load the venue breakdown." });

  const byVenue = new Map<string, { venueId: string; venueName: string; bookings: number; totalRevenue: number; platformProfit: number }>();
  for (const b of bookings ?? []) {
    if (b.payment_status !== "paid" && b.payment_status !== "partially_refunded") continue;
    const row = byVenue.get(b.venue_id) ?? { venueId: b.venue_id, venueName: b.venue?.name ?? "Unknown venue", bookings: 0, totalRevenue: 0, platformProfit: 0 };
    row.bookings += 1;
    row.totalRevenue += Number(b.total_amount);
    row.platformProfit += Number(b.service_fee);
    byVenue.set(b.venue_id, row);
  }

  res.status(200).json({ venues: [...byVenue.values()].sort((a, b) => b.platformProfit - a.platformProfit) });
}

const TRANSACTION_COLUMNS =
  "*, venue:venues(id, name, location, sport, photos, price_peak, price_off_peak, owner_id, status), player:users!bookings_player_id_fkey(id, name, email, phone), payouts(status, amount), refunds(status, amount, pct)";

/** Every booking with money attached to it, platform-wide, newest first — the admin Transactions table. */
export async function listAdminTransactions(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data, error } = await supabase
    .from("bookings")
    .select(TRANSACTION_COLUMNS)
    .neq("payment_status", "unpaid")
    .order("start_at", { ascending: false })
    .limit(200);

  if (error) return res.status(500).json({ error: "Could not load transactions." });
  res.status(200).json({ bookings: await attachMpesaCodes(data ?? []) });
}

/** Match sessions platform-wide with roster fill and real cancellation reason — the admin Match sessions table. */
export async function listAdminSessions(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const settings = await getPlatformSettings();

  const { data, error } = await supabase
    .from("match_sessions")
    .select("id, phase, kind, format, cancellation_reason, start_at, created_at, venue:venues(id, name, sport, players_per_side), organizer:users(id, name), session_participants(id, status)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return res.status(500).json({ error: "Could not load match sessions." });

  const sessions = (data ?? []).map((s) => {
    const { session_participants, ...rest } = s;
    const capacity = sideCapacity(s as any, "home", settings) + sideCapacity(s as any, "away", settings);
    return { ...rest, filled: (session_participants ?? []).filter((p) => p.status === "accepted").length, capacity };
  });

  res.status(200).json({ sessions });
}

function isEmailTemplateKey(key: string): key is EmailTemplateKey {
  return (SAMPLE_VARS as Record<string, unknown>)[key] !== undefined;
}

/** Every editable transactional-email template, DB copy where it exists, fallback copy otherwise — the admin Emails settings list. */
export async function listEmailTemplates(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data, error } = await supabase.from("email_templates").select("key, subject, html, use_wrapper, updated_at");
  if (error) return res.status(500).json({ error: "Could not load email templates." });

  const byKey = new Map((data ?? []).map((row) => [row.key, row]));
  const templates = Object.keys(SAMPLE_VARS).map((key) => {
    const vars = Object.keys(SAMPLE_VARS[key as EmailTemplateKey]);
    const row = byKey.get(key);
    return row
      ? { key, subject: row.subject, html: row.html, useWrapper: row.use_wrapper, updated_at: row.updated_at, isDefault: false, vars }
      : { key, ...FALLBACK_TEMPLATES[key as EmailTemplateKey], useWrapper: true, updated_at: null, isDefault: true, vars };
  });

  res.status(200).json({ templates });
}

/** Overwrites one template's subject/body — creates the row if this key was still on its fallback. */
export async function updateEmailTemplate(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { key } = req.params;
  if (!isEmailTemplateKey(key)) return res.status(404).json({ error: "Unknown email template." });

  const { subject, html, useWrapper } = req.body;
  if (typeof subject !== "string" || !subject.trim()) return res.status(400).json({ error: "Subject is required." });
  if (typeof html !== "string" || !html.trim()) return res.status(400).json({ error: "Email body is required." });
  if (useWrapper !== undefined && typeof useWrapper !== "boolean") return res.status(400).json({ error: "useWrapper must be a boolean." });

  const { data, error } = await supabase
    .from("email_templates")
    .upsert({ key, subject: subject.trim(), html, use_wrapper: useWrapper ?? true })
    .select("key, subject, html, use_wrapper, updated_at")
    .single();

  if (error || !data) return res.status(500).json({ error: "Could not save this template." });
  res.status(200).json({ template: { key: data.key, subject: data.subject, html: data.html, useWrapper: data.use_wrapper, updated_at: data.updated_at, isDefault: false } });
}

/** Deletes the DB row for this key, reverting it to the hardcoded fallback copy. */
export async function resetEmailTemplate(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { key } = req.params;
  if (!isEmailTemplateKey(key)) return res.status(404).json({ error: "Unknown email template." });

  const { error } = await supabase.from("email_templates").delete().eq("key", key);
  if (error) return res.status(500).json({ error: "Could not reset this template." });

  res.status(200).json({ template: { key, ...FALLBACK_TEMPLATES[key], useWrapper: true, updated_at: null, isDefault: true } });
}

/**
 * Renders `key` with sample data as JSON, from the exact subject/html the
 * editor currently holds (not what's saved) — the live preview pane
 * re-calls this as the admin types, so what they see always matches what
 * "Save" or "Send test" would actually produce for that draft.
 */
export async function previewDraftEmailTemplate(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { key } = req.params;
  if (!isEmailTemplateKey(key)) return res.status(404).json({ error: "Unknown email template." });

  const { subject, html, useWrapper } = req.body;
  if (typeof subject !== "string" || typeof html !== "string") return res.status(400).json({ error: "Subject and body are required." });
  if (useWrapper !== undefined && typeof useWrapper !== "boolean") return res.status(400).json({ error: "useWrapper must be a boolean." });

  const rendered = await renderEmailTemplate(key, SAMPLE_VARS[key], { subject, html, useWrapper });
  res.status(200).json(rendered);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sends `key`, rendered with sample data, to any address the admin types in (their own account's email by default) — from the given draft if one's passed, otherwise the saved (or fallback) copy. */
export async function sendTestEmailTemplate(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { key } = req.params;
  if (!isEmailTemplateKey(key)) return res.status(404).json({ error: "Unknown email template." });

  const { subject, html, useWrapper, to } = req.body ?? {};
  const draft = typeof subject === "string" && typeof html === "string" ? { subject, html, useWrapper } : undefined;

  const recipient = typeof to === "string" && to.trim() ? to.trim() : req.user!.email;
  if (!recipient) return res.status(400).json({ error: "No email address to send the test to." });
  if (!EMAIL_RE.test(recipient)) return res.status(400).json({ error: "That doesn't look like a valid email address." });

  const rendered = await renderEmailTemplate(key, SAMPLE_VARS[key], draft);
  await sendEmail({ to: recipient, ...rendered });
  res.status(200).json({ sentTo: recipient });
}

/**
 * Everything about one transaction for the admin detail page: the booking,
 * venue and owner, every M-Pesa attempt, the payout (with hold reason,
 * report note and who entered the match code), every refund (with its
 * reason and who asked / resolved it), split participants, and for a match
 * session the session itself plus everyone in it with what they paid.
 * User ids anywhere in there are resolved in one `users` map.
 */
export async function getAdminTransaction(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data: booking, error } = await supabase
    .from("bookings")
    .select("*, venue:venues(id, name, location, sport, owner_id), player:users!bookings_player_id_fkey(id, name, email, phone)")
    .eq("id", req.params.id)
    .maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load this transaction." });
  if (!booking) return res.status(404).json({ error: "Transaction not found." });

  const sessionId: string | null = booking.session_id ?? null;

  const [payoutsRes, bookingPaymentsRes, bookingRefundsRes, splitRes, sessionRes, sessionPeopleRes] = await Promise.all([
    sessionId
      ? supabase.from("payouts").select("*").or(`booking_id.eq.${booking.id},session_id.eq.${sessionId}`)
      : supabase.from("payouts").select("*").eq("booking_id", booking.id),
    supabase.from("payments").select("*").eq("booking_id", booking.id).order("initiated_at", { ascending: true }),
    supabase.from("refunds").select("*").eq("booking_id", booking.id).order("created_at", { ascending: true }),
    supabase.from("booking_participants").select("*").eq("booking_id", booking.id).order("created_at", { ascending: true }),
    sessionId ? supabase.from("match_sessions").select(SESSION_COLUMNS).eq("id", sessionId).maybeSingle<any>() : Promise.resolve({ data: null, error: null }),
    sessionId ? supabase.from("session_participants").select("*").eq("session_id", sessionId).order("joined_at", { ascending: true }) : Promise.resolve({ data: [], error: null }),
  ]);

  const sessionPeople = (sessionPeopleRes.data ?? []) as { id: string; user_id: string }[];
  const participantIds = sessionPeople.map((p) => p.id);
  const [sessionPaymentsRes, sessionRefundsRes] = participantIds.length
    ? await Promise.all([
        supabase.from("payments").select("*").in("session_participant_id", participantIds).order("initiated_at", { ascending: true }),
        supabase.from("refunds").select("*").in("session_participant_id", participantIds).order("created_at", { ascending: true }),
      ])
    : [{ data: [] }, { data: [] }];

  const payments = [...(bookingPaymentsRes.data ?? []), ...(sessionPaymentsRes.data ?? [])];
  const refunds = [...(bookingRefundsRes.data ?? []), ...(sessionRefundsRes.data ?? [])];
  const payouts = payoutsRes.data ?? [];
  const split = splitRes.data ?? [];
  const session = sessionRes.data ?? null;

  // Resolve every person mentioned anywhere into one map.
  const ids = new Set<string>();
  const add = (id: unknown) => typeof id === "string" && ids.add(id);
  add(booking.player_id);
  add(booking.venue?.owner_id);
  add(session?.organizer_id);
  for (const p of payments) add(p.payer_id);
  for (const r of refunds) (add(r.requested_by), add(r.resolved_by));
  for (const p of payouts) (add(p.code_entered_by), add(p.reported_by), add(p.owner_id));
  for (const s of split) (add(s.user_id), add(s.invited_by));
  for (const s of sessionPeople) add(s.user_id);
  const { data: people } = ids.size ? await supabase.from("users").select("id, name, email, phone, role").in("id", [...ids]) : { data: [] };
  const users: Record<string, { id: string; name: string; email: string | null; phone: string | null; role: string }> = {};
  for (const u of people ?? []) users[u.id] = u;

  // Drop the raw M-Pesa callback body (can be large) but keep its result text if any.
  const slimPayments = payments.map(({ raw_callback, ...p }: Record<string, unknown>) => ({
    ...p,
    result_desc: (raw_callback as { Body?: { stkCallback?: { ResultDesc?: string } } } | null)?.Body?.stkCallback?.ResultDesc ?? null,
  }));

  res.status(200).json({ booking, payments: slimPayments, payouts, refunds, split, session, sessionParticipants: sessionPeople, users });
}

/**
 * Everything about one match session for the admin detail page — the shared
 * game itself, which (unlike a booking) exists before and without any money
 * changing hands: everyone who joined each side (including removed players),
 * every M-Pesa attempt and refund per player with reasons, the booking it
 * became if it was funded, and that booking's payout. Teams are named.
 */
export async function getAdminSession(req: Request, res: Response) {
  if (!requireAdmin(req, res)) return;

  const { data: session, error } = await supabase.from("match_sessions").select(`${SESSION_COLUMNS}, venue:venues(id, name, location, sport, owner_id, players_per_side)`).eq("id", req.params.id).maybeSingle<any>();
  if (error) return res.status(500).json({ error: "Could not load this session." });
  if (!session) return res.status(404).json({ error: "Session not found." });

  const [{ data: participants }, { data: bookings }, settings] = await Promise.all([
    supabase.from("session_participants").select("*").eq("session_id", session.id).order("joined_at", { ascending: true }),
    supabase.from("bookings").select("id, status, payment_status, subtotal, service_fee, total_amount, created_at, cancelled_at").eq("session_id", session.id),
    getPlatformSettings(),
  ]);
  const people = participants ?? [];
  const ids = people.map((p) => p.id);
  const bookingIds = (bookings ?? []).map((b) => b.id);

  const [{ data: payments }, { data: refunds }, { data: payouts }, { data: teams }] = await Promise.all([
    ids.length ? supabase.from("payments").select("*").in("session_participant_id", ids).order("initiated_at", { ascending: true }) : Promise.resolve({ data: [] as any[] }),
    ids.length ? supabase.from("refunds").select("*").in("session_participant_id", ids).order("created_at", { ascending: true }) : Promise.resolve({ data: [] as any[] }),
    bookingIds.length ? supabase.from("payouts").select("*").or(`session_id.eq.${session.id},booking_id.in.(${bookingIds.join(",")})`) : supabase.from("payouts").select("*").eq("session_id", session.id),
    supabase.from("teams").select("id, name").in("id", [session.home_team_id, session.away_team_id].filter(Boolean) as string[]),
  ]);

  const capacity = { home: sideCapacity(session, "home", settings), away: sideCapacity(session, "away", settings) };

  const userIds = new Set<string>([session.organizer_id, session.venue?.owner_id].filter(Boolean));
  for (const p of people) userIds.add(p.user_id);
  for (const p of payments ?? []) userIds.add(p.payer_id);
  for (const r of refunds ?? []) [r.requested_by, r.resolved_by].forEach((x: string | null) => x && userIds.add(x));
  for (const p of payouts ?? []) [p.code_entered_by, p.reported_by].forEach((x: string | null) => x && userIds.add(x));
  const { data: userRows } = await supabase.from("users").select("id, name, email, phone, role").in("id", [...userIds]);
  const users: Record<string, unknown> = {};
  for (const u of userRows ?? []) users[u.id] = u;

  const slimPayments = (payments ?? []).map(({ raw_callback, ...p }: Record<string, unknown>) => ({
    ...p,
    result_desc: (raw_callback as { Body?: { stkCallback?: { ResultDesc?: string } } } | null)?.Body?.stkCallback?.ResultDesc ?? null,
  }));

  res.status(200).json({
    session,
    participants: people,
    payments: slimPayments,
    refunds: refunds ?? [],
    bookings: bookings ?? [],
    payouts: payouts ?? [],
    teams: Object.fromEntries((teams ?? []).map((t) => [t.id, t.name])),
    capacity,
    users,
  });
}
