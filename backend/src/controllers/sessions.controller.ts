import { returnPayment, sessionCancelRefundId, isDuplicate } from "../services/returnPayment.service.js";
import { ensurePayout } from "../services/ensurePayout.service.js";
import { warnAdmins } from "../services/adminAlerts.service.js";
import crypto from "node:crypto";
import { kes, payNow, sessionInvite } from "../services/telegramMessages.js";
import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { computeFeeInclusiveRefund, computeRefundPct, computeSessionSplit, wholeHoursBetween, MAX_BOOKING_HOURS } from "../services/pricing.service.js";
import { getPlatformSettings, type PlatformSettings } from "../services/settings.service.js";
import { refundStartStatus } from "../jobs/processRefunds.js";
import { initiateStkPush, StkPushError, type StkPushResult } from "../services/stk.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { notify } from "../services/notifications.service.js";
import { isGameLocked, LOCKED_GAME_ERROR } from "../services/matchCode.service.js";
import { findPlayerByPhone } from "../services/phone.service.js";
import { rosterUser } from "../services/rosterUser.service.js";
import { sideCapacity } from "../services/sideSize.service.js";

const VENUE_COLUMNS = "id, name, location, sport, photos, price_peak, price_off_peak, owner_id, status, players_per_side, place_id, lat, lng, directions_note";
// Every match_sessions column except home_invite_token and away_invite_token.
// These rows go straight to players, and whoever holds a token can join that
// side, so only getSession hands them out, and only to a captain.
export const SESSION_COLUMNS =
  "id, venue_id, organizer_id, start_at, end_at, total_cost, phase, phase_deadline, decision_reason, roster_extension_minutes, resplit_active, is_open, format, kind, home_team_id, away_team_id, cancellation_reason, home_roster_completed_at, away_roster_completed_at, created_at, updated_at";
const SESSION_SELECT = `${SESSION_COLUMNS}, venue:venues(${VENUE_COLUMNS}), organizer:users(name), home_team:teams!match_sessions_home_team_id_fkey(id, name), away_team:teams!match_sessions_away_team_id_fkey(id, name)`;
// Two FKs into users once invited_by exists — must name the one we mean.
const PARTICIPANT_SELECT = "*, user:users!session_participants_user_id_fkey(id, name, email, phone)";

type Side = "home" | "away";

function minutesFromNow(mins: number): string {
  return new Date(Date.now() + mins * 60_000).toISOString();
}

function isWalkIn(session: { start_at: string; created_at: string }): boolean {
  return new Date(session.start_at).toDateString() === new Date(session.created_at).toDateString();
}

function hoursToKickoff(session: { start_at: string }): number {
  return (new Date(session.start_at).getTime() - Date.now()) / (1000 * 60 * 60);
}

function computeParticipantRefund(session: { start_at: string; created_at: string }, paidAmount: number, settings: PlatformSettings): number {
  return computeFeeInclusiveRefund(paidAmount, isWalkIn(session), hoursToKickoff(session), settings);
}

function shapeParticipant(row: any, viewerId: string | undefined, knownIds?: Set<string>) {
  return {
    id: row.id,
    session_id: row.session_id,
    side: row.side,
    is_captain: row.is_captain,
    status: row.status,
    paid: row.paid,
    paid_amount: row.paid_amount,
    joined_at: row.joined_at,
    display_name: row.display_name,
    is_unclaimed: row.user_id === null,
    user: row.user_id ? rosterUser(row, viewerId, knownIds) : null,
  };
}

async function loadSession(id: string) {
  const result = await supabase.from("match_sessions").select(SESSION_SELECT).eq("id", id).maybeSingle<any>();
  if (result.error || !result.data) return result;
  return { ...result, data: await settleExpiredRoster(result.data) };
}

/**
 * A joining session whose roster window has run out is waiting on its
 * organizer even if the expiry job hasn't paused it yet (the job runs every
 * 45s, and not at all on a dev backend with DISABLE_JOBS). Pause it now —
 * awaiting_decision / 'roster', same as jobs/expireMatchSessions.ts — so
 * whoever opens or acts on it sees the organizer's choice straight away.
 */
async function settleExpiredRoster(session: any) {
  if (session.phase !== "joining" || new Date(session.phase_deadline).getTime() > Date.now()) return session;
  const { data: paused } = await supabase
    .from("match_sessions")
    .update({ phase: "awaiting_decision", decision_reason: "roster", phase_deadline: new Date().toISOString() })
    .eq("id", session.id)
    .eq("phase", "joining")
    .select(SESSION_SELECT)
    .maybeSingle<any>();
  if (paused) return paused;
  // Someone else moved it on first (the job, or another request) — use theirs.
  const { data: fresh } = await supabase.from("match_sessions").select(SESSION_SELECT).eq("id", session.id).maybeSingle<any>();
  return fresh ?? session;
}

async function getParticipants(sessionId: string) {
  return supabase.from("session_participants").select(PARTICIPANT_SELECT).eq("session_id", sessionId);
}

function findCaptain(participants: any[], side: Side) {
  return participants.find((p) => p.side === side && p.is_captain && p.status === "accepted");
}

// The live per-person share and funding target for a session right now —
// never stored, since it depends on current headcount (or, once a resplit
// is active, current paid-headcount).
// How many players a side can hold: the sport's (or venue's, or rugby
// format's) players plus subs. See services/sideSize.service.ts.
function sideCap(session: any, side: Side, settings: PlatformSettings): number {
  return sideCapacity(session, side, settings);
}

// Whether the caller may bring this team to a game: captain, or a member
// the captain made an organiser.
async function canOrganizeTeam(teamId: string, userId: string) {
  const { data: team } = await supabase.from("teams").select("id, name, sport").eq("id", teamId).maybeSingle();
  if (!team) return null;
  const { data: me } = await supabase.from("team_members").select("role, status, can_organize").eq("team_id", teamId).eq("user_id", userId).maybeSingle();
  if (!me || me.status !== "accepted" || (me.role !== "captain" && !me.can_organize)) return null;
  return team;
}

/** "Sat 29 Nov, 16:00" in Kenya time, for notification text. */
export function kenyaWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-KE", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${day}, ${time}`;
}

// What a team member's invite says, so it's clear what kind of game it is:
// "Nyali Sevens · Team game, Sat 29 Nov, 16:00. Are you in?"
function teamInviteTitle(session: any, side: Side, teamName: string): string {
  const when = kenyaWhen(session.start_at);
  if (session.kind === "team") return `${teamName} · Team game, ${when}. Are you in?`;
  const other = side === "home" ? session.away_team?.name : session.home_team?.name;
  return `${teamName} vs ${other ?? "another side"} · ${when}. Are you in?`;
}

// "Use team X": invites every accepted member of the team onto one side of
// the session. Each still accepts and pays their own share, like any other
// invite. Skips people already in the session and stops at the side's cap.
// onlyUserIds narrows it to some members (a plan's "In" answers).
async function inviteTeamToSide(session: any, side: Side, team: { id: string; name: string }, inviter: { id: string; name: string }, settings: PlatformSettings, onlyUserIds?: string[]) {
  const [{ data: allMembers }, { data: participants }] = await Promise.all([
    supabase.from("team_members").select("user_id").eq("team_id", team.id).eq("status", "accepted"),
    getParticipants(session.id),
  ]);
  const members = onlyUserIds ? (allMembers ?? []).filter((m) => onlyUserIds.includes(m.user_id)) : allMembers;
  const inSession = new Set((participants ?? []).filter((p) => p.status !== "declined" && p.status !== "removed").map((p) => p.user_id));
  let room = sideCap(session, side, settings) - (participants ?? []).filter((p) => p.side === side && p.status !== "declined" && p.status !== "removed").length;

  let invited = 0;
  let skippedFull = 0;
  for (const m of members ?? []) {
    if (inSession.has(m.user_id)) continue;
    if (room <= 0) {
      skippedFull++;
      continue;
    }
    const { error } = await supabase
      .from("session_participants")
      .upsert(
        { session_id: session.id, user_id: m.user_id, side, is_captain: false, status: "invited", invited_by: inviter.id, responded_at: null },
        { onConflict: "session_id,user_id" }
      );
    if (error) continue;
    room--;
    invited++;
    await notify({
      userId: m.user_id,
      type: "team_invite",
      title: teamInviteTitle(session, side, team.name),
      body: `${session.venue?.name ?? "Kicko"} · set up by ${inviter.name}`,
      link: `/player/sessions/${session.id}`,
      telegram: sessionInvite({ sessionId: session.id, title: `${teamInviteTitle(session, side, team.name)} · set up by ${inviter.name}`, venueName: session.venue?.name ?? "Kicko", startAt: session.start_at }),
    });
  }
  await supabase.from("match_sessions").update({ [side === "home" ? "home_team_id" : "away_team_id"]: team.id }).eq("id", session.id);
  return { invited, skippedFull };
}

function getCurrentTarget(session: { total_cost: number; resplit_active: boolean }, participants: any[], settings: PlatformSettings) {
  if (session.resplit_active) {
    const paidCount = participants.filter((p) => p.paid && p.status !== "removed").length;
    return computeSessionSplit(session.total_cost, paidCount, settings.service_fee_tiers);
  }
  const acceptedCount = participants.filter((p) => p.status === "accepted").length;
  return computeSessionSplit(session.total_cost, acceptedCount, settings.service_fee_tiers);
}

async function getAmountPaidTotal(participantIds: string[]): Promise<number> {
  if (participantIds.length === 0) return 0;
  const { data } = await supabase.from("payments").select("amount").eq("status", "success").in("session_participant_id", participantIds);
  return (data ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
}

// A participant's paid_amount column only ever reflects their original
// share (set once, on the session_share payment) — any later resplit
// top-up or organizer pay-remainder is a separate payments row against the
// same participant_id. Refunds need the true total, so sum it directly
// rather than trusting paid_amount alone.
async function getParticipantPaidTotal(participantId: string): Promise<number> {
  return getAmountPaidTotal([participantId]);
}

// A removed participant's original payment is refunded (minus the
// never-refunded fee) but their row is soft-removed, not deleted, purely to
// keep that fee in the accounting — it must NOT keep counting toward how
// much of the *current* funding target has been collected.
function activeParticipantIds(participants: any[]): string[] {
  return participants.filter((p) => p.status !== "removed").map((p) => p.id);
}

/**
 * Refunds every participant who's paid something, one at a time — a single
 * failure is logged, not fatal to the rest. Returns how many it added refunds for.
 *
 * Each payment gets its own refund row with a fixed id (sessionCancelRefundId),
 * holding its part of the player's refund. A payment that lands while the game
 * is being cancelled is returned whole under the same id, so whichever comes
 * first wins and it can never be refunded twice or left out. Running this
 * again (`repairing`) only adds the rows still missing, and leaves alone
 * anyone refunded some other way, such as a cancellation from before these rows.
 */
async function refundAllPaidParticipants(session: { id: string; start_at: string; created_at: string }, reason: string, settings: PlatformSettings, repairing = false): Promise<number> {
  let added = 0;
  const { data: participants } = await getParticipants(session.id);
  for (const participant of participants ?? []) {
    // A removed participant was already refunded when they left or were
    // removed (removeParticipant); their row only stays to keep the fee in
    // the accounts. Refunding them again here paid them twice.
    if (!participant.paid || participant.status === "removed") continue;
    const { data: payments, error: paymentsError } = await supabase.from("payments").select("id, payer_id, amount").eq("status", "success").eq("session_participant_id", participant.id).order("created_at").order("id");
    if (paymentsError) {
      console.error(`refundAllPaidParticipants: could not read payments for participant ${participant.id}`, paymentsError);
      continue;
    }
    const totalPaid = (payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
    if (totalPaid <= 0) continue;
    const slotIds = new Set((payments ?? []).map((p) => sessionCancelRefundId(p.id)));
    // Never refund more than is left after earlier refunds (not counting this
    // cancellation's own rows). Payments returned whole are already out of totalPaid.
    const { data: earlierRows, error: earlierError } = await supabase.from("refunds").select("id, amount, status, payment:payments(status)").eq("session_participant_id", participant.id);
    if (earlierError) {
      console.error(`refundAllPaidParticipants: could not read refunds for participant ${participant.id}`, earlierError);
      continue;
    }
    const earlier = (earlierRows ?? []).filter((r: any) => r.payment?.status !== "cancelled" && !slotIds.has(r.id));
    if (repairing && earlier.length) continue;
    const alreadyRefunded = earlier.filter((r) => r.status !== "denied").reduce((sum, r) => sum + Number(r.amount), 0);
    const refundAmount = Math.min(computeParticipantRefund(session, totalPaid, settings), +(totalPaid - alreadyRefunded).toFixed(2));
    if (refundAmount <= 0) continue;

    // Split it over the payments, in cents. The booking fee was added to the
    // first payment (the share), so later ones (top-ups) each get the policy's
    // percentage of themselves and the first takes what's left. A top-up that's
    // returned whole instead then leaves exactly the share's refund behind.
    const pct = computeRefundPct(isWalkIn(session), hoursToKickoff(session), settings);
    const parts = new Array<number>((payments ?? []).length).fill(0);
    let left = Math.round(refundAmount * 100);
    for (let i = parts.length - 1; i >= 1; i--) {
      parts[i] = Math.min(Math.round(Number(payments![i].amount) * pct), left);
      left -= parts[i];
    }
    parts[0] = left;
    let addedHere = false;
    for (const [i, payment] of (payments ?? []).entries()) {
      const cents = parts[i];
      if (cents <= 0) continue;
      const { error } = await supabase.from("refunds").insert({
        id: sessionCancelRefundId(payment.id),
        session_participant_id: participant.id,
        payment_id: payment.id,
        payer_id: payment.payer_id,
        amount: cents / 100,
        pct,
        reason,
        status: refundStartStatus(),
        resolved_at: new Date().toISOString(),
      });
      // Already there: refunded earlier in this cancellation, or returned whole as it landed.
      if (error && !isDuplicate(error)) console.error(`refundAllPaidParticipants: failed for payment ${payment.id}`, error);
      else if (!error) addedHere = true;
    }
    if (addedHere) added++;
  }
  return added;
}

/** Sends every payment back whole, for when the game fell through and it was nobody's choice. */
async function returnAllPayments(sessionId: string, reason: string) {
  const { data: participants } = await getParticipants(sessionId);
  const ids = activeParticipantIds(participants ?? []);
  if (ids.length === 0) return;
  const { data: payments } = await supabase.from("payments").select("id, payer_id, amount, session_participant_id").eq("status", "success").in("session_participant_id", ids);
  for (const payment of payments ?? []) await returnPayment(payment, reason);
}

/**
 * Shared by the organizer's own cancel action, the auto-expiry job and a lost
 * slot. Claims the cancellation first, so it can't cross with a payment that
 * funds the game at the same moment: returns null if the game had moved on.
 * `fullRefund` returns whole payments instead of applying the refund policy.
 */
export async function finalizeSessionCancellation(session: any, reason: string, { fullRefund = false } = {}) {
  const settings = await getPlatformSettings();
  const { data: claimed } = await supabase.from("match_sessions").update({ phase: "cancelled", cancellation_reason: reason }).eq("id", session.id).eq("phase", session.phase).select("id");
  if (!claimed?.length) return null;
  if (fullRefund) await returnAllPayments(session.id, reason);
  else await refundAllPaidParticipants(session, reason, settings);
  await supabase.from("bookings").update({ status: "cancelled" }).eq("session_id", session.id).eq("status", "confirmed");
  await supabase.from("payouts").delete().eq("session_id", session.id).eq("status", "pending");
  const { data: updated } = await loadSession(session.id);
  if (!updated) return updated;

  const { data: participants } = await getParticipants(session.id);
  for (const p of participants ?? []) {
    if (!p.user || p.status !== "accepted") continue;
    await notify({ userId: p.user.id, type: "session_cancelled", title: "Session cancelled", body: `${updated.venue.name} — ${reason}`, link: `/player/sessions/${session.id}` });
    if (p.user.email) {
      await sendTemplatedEmail("session_cancelled", p.user.email, {
        venueName: updated.venue.name,
        refundLine: reason,
        browseUrl: `${FRONTEND_URL}/player/explore`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
  }

  return updated;
}

const SLOT_TAKEN = "Someone else booked this slot before everyone had paid. Everyone gets their full payment back.";

/** Adds refunds a cancelled game still owes because the server stopped partway through cancelling it. */
export async function repairSessionCancellation(session: any): Promise<string | null> {
  if (session.cancellation_reason === SLOT_TAKEN) {
    await returnAllPayments(session.id, SLOT_TAKEN);
    return null;
  }
  const added = await refundAllPaidParticipants(session, session.cancellation_reason ?? "Session cancelled", await getPlatformSettings(), true);
  return added ? `added ${added} missing refund(s)` : null;
}

/** The group game half of payments.controller.ts#repairPayment. */
export async function repairSessionPayment(payment: { id: string; payer_id: string; amount: number; purpose: string; session_participant_id: string }): Promise<string | null> {
  const { data: participant } = await supabase.from("session_participants").select("id, session_id, status, paid").eq("id", payment.session_participant_id).maybeSingle();
  if (!participant) return null;
  if (payment.purpose === "session_share" && !participant.paid) {
    const { wasReturned } = await applySessionPayment(payment);
    return wasReturned ? "returned the money" : "counted the player's share";
  }
  if (participant.status === "removed") return null;

  const { data: session } = await supabase.from("match_sessions").select(SESSION_SELECT).eq("id", participant.session_id).maybeSingle<any>();
  if (!session || session.phase === "cancelled") return null;
  if (session.phase !== "funded") {
    const { funded } = await recomputeSessionFunding(participant.id);
    return funded ? "booked the fully paid game" : null;
  }

  const { data: bookings, error } = await supabase.from("bookings").select("id").eq("session_id", session.id).neq("status", "cancelled").limit(1);
  if (error) return null;
  if (bookings?.length) {
    const added = await ensurePayout({ session_id: session.id, venue_id: session.venue_id, owner_id: session.venue.owner_id, amount: session.total_cost });
    return added ? "added the missing payout" : null;
  }
  const { data: participants } = await getParticipants(session.id);
  if (await materializeSessionBooking(session, await getAmountPaidTotal(activeParticipantIds(participants ?? [])))) return "booked the fully paid game";
  await finalizeSessionCancellation(session, SLOT_TAKEN, { fullRefund: true });
  return "cancelled it, the slot was taken";
}

/**
 * Turns a funded session into a real booking so it shows up in the normal
 * booking-listing endpoints. Returns false if someone else booked the slot
 * first: a session doesn't hold its slot while people are still paying.
 */
async function materializeSessionBooking(session: any, totalCollected: number): Promise<boolean> {
  const { error } = await supabase.from("bookings").insert({
    venue_id: session.venue_id,
    player_id: session.organizer_id,
    booking_type: "session",
    session_id: session.id,
    start_at: session.start_at,
    end_at: session.end_at,
    subtotal: session.total_cost,
    service_fee: +(totalCollected - session.total_cost).toFixed(2),
    total_amount: totalCollected,
    is_walk_in: isWalkIn(session),
    status: "confirmed",
    payment_status: "paid",
  });
  if (error) {
    console.error("materializeSessionBooking: could not insert booking", error);
    if (error.code === "23P01") return false;
    await warnAdmins("A paid group game has no booking", `Everyone paid for the game at ${session.venue.name}, but its booking couldn't be saved. Check session ${session.id}.`);
    return true;
  }

  await supabase.from("payouts").insert({
    session_id: session.id,
    venue_id: session.venue_id,
    owner_id: session.venue.owner_id,
    amount: session.total_cost,
    status: "pending",
  });

  // Same "New booking" alert solo and split bookings give the owner and the venue's managers.
  const when = new Date(session.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Nairobi" });
  const { data: staff } = await supabase.from("users").select("id, email").eq("venue_id", session.venue_id).eq("role", "manager");
  const { data: owner } = await supabase.from("users").select("email").eq("id", session.venue.owner_id).maybeSingle();
  for (const recipient of [{ id: session.venue.owner_id, email: owner?.email, base: "/owner" }, ...(staff ?? []).map((s) => ({ id: s.id, email: s.email, base: "/manager" }))]) {
    await notify({ userId: recipient.id, type: "new_booking", title: "New booking", body: `${session.venue.name} · ${when} · KES ${Number(session.total_cost).toLocaleString()} · match session`, link: `${recipient.base}/bookings` });
    if (recipient.email) {
      await sendTemplatedEmail("new_booking", recipient.email, {
        venueName: session.venue.name,
        when,
        amount: `KES ${Number(session.total_cost).toLocaleString()}`,
        dashboardUrl: `${FRONTEND_URL}${recipient.base === "/owner" ? "/owner/payments" : "/manager/bookings"}`,
        manageNotificationsUrl: `${FRONTEND_URL}${recipient.base}/settings`,
      });
    }
  }
  return true;
}

/** Undoes materializeSessionBooking and reopens funding — used when a refund-owed participant leaves an already-funded session. */
async function reopenFundedSession(session: any) {
  await supabase.from("bookings").update({ status: "cancelled" }).eq("session_id", session.id).eq("status", "confirmed");
  await supabase.from("payouts").delete().eq("session_id", session.id).eq("status", "pending");
  await supabase
    .from("match_sessions")
    .update({ phase: "awaiting_decision", decision_reason: "payment", resplit_active: false, phase_deadline: new Date().toISOString() })
    .eq("id", session.id);
}

async function maybeAdvanceToPaying(sessionId: string, settings: PlatformSettings) {
  const { data: participants } = await getParticipants(sessionId);
  if ((participants ?? []).some((p) => p.status === "invited")) return;
  const { data: moved } = await supabase
    .from("match_sessions")
    .update({ phase: "paying", phase_deadline: minutesFromNow(settings.session_pay_window_minutes) })
    .eq("id", sessionId)
    .eq("phase", "joining")
    .select("id");
  if (moved?.length) void announcePaying(sessionId);
}

/**
 * Tells everyone who still owes their share that the game is collecting
 * payment: bell + push, and on Telegram a "Pay my share" button. Called
 * whenever a session moves to paying (before 2026-12-04 nothing told them).
 */
async function announcePaying(sessionId: string) {
  try {
    const { data: session } = await loadSession(sessionId);
    if (!session || session.phase !== "paying") return;
    const { data: participants } = await getParticipants(sessionId);
    const { perPersonShare } = getCurrentTarget(session, participants ?? [], await getPlatformSettings());
    const venueName = session.venue?.name ?? "Kicko";
    for (const p of participants ?? []) {
      if (p.status !== "accepted" || p.paid || !p.user_id) continue;
      await notify({
        userId: p.user_id,
        type: "session_pay_now",
        title: "Time to pay for your game",
        body: `${venueName} · ${kenyaWhen(session.start_at)} · your share: ${kes(perPersonShare)}`,
        link: `/player/sessions/${sessionId}`,
        telegram: payNow({ kind: "s", id: sessionId, venueName, startAt: session.start_at, amount: perPersonShare, deadline: session.phase_deadline }),
      });
    }
  } catch (err) {
    console.error("announcePaying error:", err);
  }
}

/**
 * Called from payments.controller.ts once a session_share, session_topup or
 * session_remainder payment has come in. M-Pesa prompts stay open while the
 * game moves on, so this first checks the money is still needed, and returns
 * it in full if not.
 */
export async function applySessionPayment(payment: { id: string; payer_id: string; amount: number; purpose: string; session_participant_id: string }): Promise<{ session: any; funded: boolean; wasReturned: boolean }> {
  const { data: participant } = await supabase.from("session_participants").select("id, session_id, status").eq("id", payment.session_participant_id).maybeSingle();
  const { data: session } = participant ? await loadSession(participant.session_id) : { data: null };
  if (!participant || !session) return { session: null, funded: false, wasReturned: false };

  const giveBack = async (reason: string, refundId?: string) => {
    await returnPayment(payment, reason, refundId);
    return { session, funded: session.phase === "funded", wasReturned: true };
  };
  if (session.phase === "cancelled") return giveBack("The game was cancelled before your payment came in.", sessionCancelRefundId(payment.id));
  if (participant.status !== "accepted") return giveBack("You had already left the game when your payment came in.");
  if (session.phase === "funded") {
    // Funded without this payment, so somebody else covered it. If it was
    // needed (two last shares landing together), it stays.
    const { data: participants } = await getParticipants(session.id);
    const { totalTarget } = getCurrentTarget(session, participants ?? [], await getPlatformSettings());
    const paidByOthers = (await getAmountPaidTotal(activeParticipantIds(participants ?? []))) - Number(payment.amount);
    if (+paidByOthers.toFixed(2) >= totalTarget) return giveBack("The game was already fully paid for.");
  }
  if (payment.purpose === "session_share") {
    const { data: marked, error } = await supabase.from("session_participants").update({ paid: true, paid_amount: payment.amount }).eq("id", participant.id).eq("paid", false).select("id");
    if (!error && !marked?.length) return giveBack("You had already paid your share.");
  }

  const outcome = await recomputeSessionFunding(participant.id);
  if (outcome.session?.phase !== "cancelled") return { ...outcome, wasReturned: false };
  // Cancelled while this was settling. Give it back whole, unless the
  // cancellation already counted it: then the shared refund id is taken and
  // returnPayment leaves it in the player's refund.
  await returnPayment(payment, "The game was cancelled before your payment came in.", sessionCancelRefundId(payment.id));
  const { data: after } = await supabase.from("payments").select("status").eq("id", payment.id).maybeSingle();
  return { ...outcome, wasReturned: after?.status === "cancelled" };
}

// Recomputes whether the session is now fully funded and, if so, flips phase
// + materializes the booking.
async function recomputeSessionFunding(sessionParticipantId: string) {
  const { data: participantRow } = await supabase.from("session_participants").select("session_id").eq("id", sessionParticipantId).maybeSingle();
  if (!participantRow) return { session: null, funded: false };

  const { data: session } = await loadSession(participantRow.session_id);
  if (!session) return { session: null, funded: false };

  const settings = await getPlatformSettings();
  const { data: participants } = await getParticipants(session.id);
  const { totalTarget } = getCurrentTarget(session, participants ?? [], settings);
  const amountPaid = await getAmountPaidTotal(activeParticipantIds(participants ?? []));

  if (amountPaid >= totalTarget && session.phase !== "funded" && session.phase !== "cancelled") {
    const { data: updated, error } = await supabase
      .from("match_sessions")
      .update({ phase: "funded" })
      .eq("id", session.id)
      .eq("phase", session.phase)
      .select(SESSION_SELECT)
      .single<any>();
    if (!error && updated) {
      if (!(await materializeSessionBooking(updated, amountPaid))) {
        const cancelled = await finalizeSessionCancellation(updated, SLOT_TAKEN, { fullRefund: true });
        return { session: cancelled ?? updated, funded: false };
      }

      // Reuses the same booking_confirmed template solo bookings send —
      // each participant gets their own share as "amount", not the
      // session total, since the email is personalized per recipient.
      const when = new Date(updated.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      for (const p of participants ?? []) {
        if (p.status !== "accepted" || !p.user?.email) continue;
        await sendTemplatedEmail("booking_confirmed", p.user.email, {
          name: p.user.name,
          venueName: updated.venue.name,
          when,
          amount: `KES ${(p.paid_amount ?? 0).toLocaleString()}`,
          organizerName: updated.organizer?.name ?? "the organizer",
          // updated.id is the match_sessions row, not the bookings row
          // materializeSessionBooking just inserted (whose id isn't
          // returned) — the session page is the correct, existing route
          // for this booking either way.
          bookingUrl: `${FRONTEND_URL}/player/sessions/${updated.id}`,
          manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
        });
      }

      return { session: updated, funded: true };
    }
  }

  return { session, funded: session.phase === "funded" };
}

// ============================================================
// Handlers
// ============================================================

/** Starts a session — the caller becomes home captain/organizer immediately. */
export async function createSession(req: Request, res: Response) {
  if (req.user!.role !== "player") return res.status(403).json({ error: "Only players can start a match session." });

  const { venue_id, start_at, end_at, is_open, format, kind: kindInput, team_id } = req.body;
  const kind = kindInput === "team" ? "team" : "versus";
  if (team_id !== undefined && team_id !== null && typeof team_id !== "string") return res.status(400).json({ error: "team_id must be a string." });
  if (kind === "team" && !team_id) return res.status(400).json({ error: "Pick the team that's playing." });
  if (typeof venue_id !== "string" || typeof start_at !== "string" || typeof end_at !== "string") {
    return res.status(400).json({ error: "venue_id, start_at, and end_at are required." });
  }
  if (format !== undefined && format !== null && typeof format !== "string") {
    return res.status(400).json({ error: "format must be a string." });
  }

  const result = await startSession({
    venueId: venue_id,
    startAt: start_at,
    endAt: end_at,
    organizer: { id: req.user!.id, name: req.user!.name },
    kind,
    isOpen: is_open === true,
    format: format ?? null,
    teamId: team_id ?? null,
  });
  if ("error" in result) return res.status(result.status).json({ error: result.error });
  res.status(201).json({ session: result.session });
}

/**
 * Creates a session with the organizer as home captain, and invites a team
 * onto the home side if one is given (all of it, or just onlyUserIds).
 * Shared by createSession and booking a team plan.
 */
export async function startSession(opts: {
  venueId: string;
  startAt: string;
  endAt: string;
  organizer: { id: string; name: string };
  kind: "versus" | "team";
  isOpen: boolean;
  format: string | null;
  teamId: string | null;
  onlyUserIds?: string[];
}): Promise<{ session: any } | { status: number; error: string }> {
  const { venueId: venue_id, organizer, kind, format } = opts;
  const start = new Date(opts.startAt);
  const end = new Date(opts.endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return { status: 400, error: "Invalid session time range." };
  }
  const hours = wholeHoursBetween(start, end);
  if (hours === null) return { status: 400, error: `Sessions must be between 1 and ${MAX_BOOKING_HOURS} whole hours.` };
  if (start.getTime() < Date.now()) return { status: 400, error: "You can't start a session in the past." };

  const { data: venue, error: venueError } = await supabase.from("venues").select(VENUE_COLUMNS).eq("id", venue_id).maybeSingle();
  if (venueError) return { status: 500, error: "Could not load venue." };
  if (!venue || venue.status !== "verified") return { status: 404, error: "Venue not found." };

  const team = opts.teamId ? await canOrganizeTeam(opts.teamId, organizer.id) : null;
  if (opts.teamId && !team) return { status: 403, error: "You can't set up games for that team. Ask its captain." };

  const settings = await getPlatformSettings();
  const { data: session, error: sessionError } = await supabase
    .from("match_sessions")
    .insert({
      kind,
      // A team game has no away side, so it starts out done.
      away_roster_completed_at: kind === "team" ? new Date().toISOString() : null,
      venue_id,
      organizer_id: organizer.id,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      total_cost: venue.price_peak * hours,
      phase: "joining",
      phase_deadline: minutesFromNow(settings.session_join_window_minutes),
      is_open: kind === "team" ? false : opts.isOpen,
      format: format ?? null,
    })
    .select(SESSION_SELECT)
    .single<any>();
  if (sessionError) return { status: 500, error: "Could not start a match session." };

  const { error: participantError } = await supabase.from("session_participants").insert({
    session_id: session.id,
    user_id: organizer.id,
    side: "home",
    is_captain: true,
    status: "accepted",
  });
  if (participantError) return { status: 500, error: "Session created, but you couldn't be added as home captain." };

  if (team) await inviteTeamToSide(session, "home", team, organizer, settings, opts.onlyUserIds);

  return { session };
}

/** Sessions the caller organizes or is an active/invited participant in, most recent first. */
export async function listMySessions(req: Request, res: Response) {
  const callerId = req.user!.id;

  const { data: organized, error: organizedError } = await supabase.from("match_sessions").select(SESSION_SELECT).eq("organizer_id", callerId);
  if (organizedError) return res.status(500).json({ error: "Could not load sessions." });

  const { data: participantRows, error: participantError } = await supabase
    .from("session_participants")
    .select("session_id")
    .eq("user_id", callerId)
    .in("status", ["accepted", "invited"]);
  if (participantError) return res.status(500).json({ error: "Could not load sessions." });

  const organizedIds = new Set((organized ?? []).map((s) => s.id));
  const joinedIds = [...new Set((participantRows ?? []).map((p) => p.session_id))].filter((id) => !organizedIds.has(id));

  let joined: any[] = [];
  if (joinedIds.length > 0) {
    const { data, error } = await supabase.from("match_sessions").select(SESSION_SELECT).in("id", joinedIds);
    if (error) return res.status(500).json({ error: "Could not load sessions." });
    joined = data ?? [];
  }

  const all = [...(organized ?? []), ...joined].sort((a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime());

  // Cheap headcount-only pass for the list view — the full roster (names,
  // captain/blind-side redaction) only ever loads on the session's own
  // detail page via getSession.
  const sessionIds = all.map((s) => s.id);
  const countsBySession = new Map<string, number>();
  if (sessionIds.length > 0) {
    const { data: participantCounts } = await supabase.from("session_participants").select("session_id").in("session_id", sessionIds).eq("status", "accepted");
    for (const p of participantCounts ?? []) countsBySession.set(p.session_id, (countsBySession.get(p.session_id) ?? 0) + 1);
  }
  const shaped = all.map((s) => ({ ...s, accepted_count: countsBySession.get(s.id) ?? 0 }));

  res.status(200).json({ sessions: shaped });
}

/** Organizer-scoped sessions stuck needing a resplit/pay-remainder/cancel decision. */
export async function getSessionsAwaitingMyDecision(req: Request, res: Response) {
  const { data, error } = await supabase.from("match_sessions").select(SESSION_SELECT).eq("organizer_id", req.user!.id).eq("phase", "awaiting_decision");
  if (error) return res.status(500).json({ error: "Could not load sessions." });
  res.status(200).json({ sessions: data });
}

/** Sessions where the caller captains a side that hasn't closed its roster yet, but the other side already has. */
export async function getSessionsAwaitingMyCompletion(req: Request, res: Response) {
  const { data: captainRows, error } = await supabase
    .from("session_participants")
    .select("session_id, side")
    .eq("user_id", req.user!.id)
    .eq("is_captain", true)
    .eq("status", "accepted");
  if (error) return res.status(500).json({ error: "Could not load sessions." });
  if (!captainRows || captainRows.length === 0) return res.status(200).json({ sessions: [] });

  const sessionIds = captainRows.map((c) => c.session_id);
  const { data: sessions, error: sessionsError } = await supabase.from("match_sessions").select(SESSION_SELECT).in("id", sessionIds).eq("phase", "joining");
  if (sessionsError) return res.status(500).json({ error: "Could not load sessions." });

  const waiting = (sessions ?? []).filter((session: any) => {
    if (session.kind === "team") return false;
    const mySide = captainRows.find((c) => c.session_id === session.id)!.side as Side;
    const myField = mySide === "home" ? "home_roster_completed_at" : "away_roster_completed_at";
    const otherField = mySide === "home" ? "away_roster_completed_at" : "home_roster_completed_at";
    return !session[myField] && session[otherField];
  });

  res.status(200).json({ sessions: waiting });
}

/** Role-shaped roster: home captain always sees the home side; sees the away side only until a real away captain claims it. Away side never sees home. */
export async function getSession(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });

  const { data: participants, error: participantsError } = await getParticipants(session.id);
  if (participantsError) return res.status(500).json({ error: "Could not load roster." });

  const callerId = req.user!.id;
  const isOrganizer = session.organizer_id === callerId;
  const callerParticipant = (participants ?? []).find((p) => p.user_id === callerId && p.status !== "removed");
  // An open, still-joining session is publicly viewable even before you've
  // joined it — that's the whole point of "open": no invite needed to see
  // it or join it, unlike the private default this falls back to.
  const canBrowse = session.is_open && session.phase === "joining";
  if (!isOrganizer && !callerParticipant && !canBrowse) return res.status(403).json({ error: "You don't have access to this session." });

  const callerSide: Side | null = isOrganizer ? "home" : callerParticipant ? callerParticipant.side : null;
  // The organizer is always exactly the home captain in this model — but
  // callerSide alone (used for roster VISIBILITY below) is true for every
  // home-side teammate too, not just the captain, so join-link SHARING
  // authority below is deliberately gated on these, not on callerSide.
  const isHomeCaptain = isOrganizer;
  const isAwayCaptain = callerSide === "away" && Boolean(callerParticipant?.is_captain);
  const awayClaimed = Boolean(findCaptain(participants ?? [], "away"));

  const canSeeHome = callerSide === "home";
  const canSeeAway = callerSide === "away" || (callerSide === "home" && !awayClaimed);

  const sideRows = (side: Side) => (participants ?? []).filter((p) => p.side === side && (p.status === "accepted" || p.status === "invited"));
  const homeRows = sideRows("home");
  const awayRows = sideRows("away");

  // People a side invited with "Use team X" are already that team's members.
  const teamIds = [session.home_team_id, session.away_team_id].filter(Boolean) as string[];
  const { data: teammates } =
    teamIds.length && [...homeRows, ...awayRows].some((p) => p.status === "invited")
      ? await supabase.from("team_members").select("user_id, team_id").in("team_id", teamIds).eq("status", "accepted")
      : { data: [] };
  const shapeSide = (side: Side, rows: any[]) => {
    const teamId = side === "home" ? session.home_team_id : session.away_team_id;
    const known = new Set((teammates ?? []).filter((m) => m.team_id === teamId).map((m) => m.user_id as string));
    return rows.map((p) => shapeParticipant(p, callerId, known));
  };

  const settings = await getPlatformSettings();
  const { totalTarget, perPersonShare } = getCurrentTarget(session, participants ?? [], settings);
  const amountPaidSoFar = await getAmountPaidTotal(activeParticipantIds(participants ?? []));
  const activeOnSide = (side: Side) => (participants ?? []).filter((p) => p.side === side && p.status !== "declined" && p.status !== "removed").length;

  const sharesHome = isHomeCaptain;
  const sharesAway = session.kind !== "team" && ((isHomeCaptain && !awayClaimed) || isAwayCaptain);
  const { data: links } =
    sharesHome || sharesAway ? await supabase.from("match_sessions").select("home_invite_token, away_invite_token").eq("id", session.id).maybeSingle() : { data: null };

  res.status(200).json({
    session,
    caller_side: callerSide,
    is_organizer: isOrganizer,
    is_captain: isHomeCaptain || isAwayCaptain,
    my_participant: callerParticipant ? shapeParticipant(callerParticipant, req.user?.id) : null,
    home: canSeeHome ? shapeSide("home", homeRows) : { redacted: true, count: homeRows.filter((p) => p.status === "accepted").length },
    away: canSeeAway ? shapeSide("away", awayRows) : { redacted: true, count: awayRows.filter((p) => p.status === "accepted").length },
    home_join_link: sharesHome ? (links?.home_invite_token ?? null) : null,
    away_join_link: sharesAway ? (links?.away_invite_token ?? null) : null,
    per_person_share: perPersonShare,
    total_target: totalTarget,
    amount_paid_so_far: amountPaidSoFar,
    can_join_open: canBrowse && !isOrganizer && !callerParticipant,
    home_full: activeOnSide("home") >= sideCap(session, "home", settings),
    away_full: activeOnSide("away") >= sideCap(session, "away", settings),
    side_cap: { home: sideCap(session, "home", settings), away: sideCap(session, "away", settings) },
  });
}

/** Any logged-in player can join a side of a publicly "open" session directly — no invite link, phone invite, or captain approval needed, unlike the private default. */
export async function joinOpenSession(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (!session.is_open) return res.status(403).json({ error: "This session is invite-only." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This session is no longer accepting new players." });

  const { side } = req.body;
  if (side !== "home" && side !== "away") return res.status(400).json({ error: "side must be 'home' or 'away'." });

  const { data: participants, error: participantsError } = await getParticipants(session.id);
  if (participantsError) return res.status(500).json({ error: "Could not load roster." });
  const existing = (participants ?? []).find((p) => p.user_id === req.user!.id && p.status !== "declined" && p.status !== "removed");
  if (existing) return res.status(400).json({ error: "You're already part of this session." });

  const settings = await getPlatformSettings();
  const activeOnSide = (participants ?? []).filter((p) => p.side === side && p.status !== "declined" && p.status !== "removed").length;
  if (activeOnSide >= sideCap(session, side, settings)) return res.status(400).json({ error: session.kind === "team" && side === "away" ? "This is a team game, there's no other side." : "This side is full." });

  // Same captaincy rule the invite-link claim path uses: home's captain is
  // always the organizer, away's captain is whoever gets there first.
  const willBecomeCaptain = side === "away" && !findCaptain(participants ?? [], "away");

  const { data: participant, error: insertError } = await supabase
    .from("session_participants")
    .insert({ session_id: session.id, user_id: req.user!.id, side, is_captain: willBecomeCaptain, status: "accepted", responded_at: new Date().toISOString() })
    .select(PARTICIPANT_SELECT)
    .single();
  if (insertError) return res.status(500).json({ error: "Could not join this session." });

  res.status(201).json({ session, participant: shapeParticipant(participant, req.user?.id) });
}

/**
 * Publicly browsable — every still-joining session an organizer marked
 * "open," across every venue, minus ones the caller's already part of.
 * One extra query per session for its headcount; fine at today's volume,
 * revisit if this list ever gets long enough to matter.
 */
export async function listOpenSessions(req: Request, res: Response) {
  const { data: sessions, error } = await supabase
    .from("match_sessions")
    .select(SESSION_SELECT)
    .eq("is_open", true)
    .eq("phase", "joining")
    .order("start_at", { ascending: true });
  if (error) return res.status(500).json({ error: "Could not load open sessions." });

  const settings = await getPlatformSettings();
  const results = [];
  for (const session of sessions ?? []) {
    if (new Date(session.start_at).getTime() <= Date.now()) continue;
    const { data: participants } = await getParticipants(session.id);
    const alreadyIn = (participants ?? []).some((p) => p.user_id === req.user!.id && p.status !== "declined" && p.status !== "removed");
    if (alreadyIn) continue;
    const accepted = (participants ?? []).filter((p) => p.status === "accepted").length;
    results.push({
      session,
      home_count: (participants ?? []).filter((p) => p.side === "home" && p.status === "accepted").length,
      away_count: (participants ?? []).filter((p) => p.side === "away" && p.status === "accepted").length,
      // Both sides together — the most players this game can take.
      capacity: sideCap(session, "home", settings) + sideCap(session, "away", settings),
      // What the next player to join would pay right now (fee included).
      // It drops as more join, since the pitch cost is shared further.
      share_if_you_join: computeSessionSplit(session.total_cost, accepted + 1, settings.service_fee_tiers).perPersonShare,
    });
  }
  res.status(200).json({ sessions: results });
}

/** Captain invites a known Kicko player onto their own side by phone number. */
export async function inviteParticipant(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This session isn't accepting invites." });

  const { side, phone } = req.body;
  if (side !== "home" && side !== "away") return res.status(400).json({ error: "side must be 'home' or 'away'." });
  if (typeof phone !== "string" || !phone.trim()) return res.status(400).json({ error: "phone is required." });

  const { data: participants, error: participantsError } = await getParticipants(session.id);
  if (participantsError) return res.status(500).json({ error: "Could not load roster." });

  const isHomeCaptain = session.organizer_id === req.user!.id;
  const captain = findCaptain(participants ?? [], side);
  const callerControls = side === "home" ? isHomeCaptain : captain?.user_id === req.user!.id;
  if (!callerControls) {
    return res.status(403).json({
      error: side === "away" && !captain ? "Share the away invite link to bring in an away captain first." : "Only that side's captain can invite.",
    });
  }

  const settings = await getPlatformSettings();
  const activeOnSide = (participants ?? []).filter((p) => p.side === side && p.status !== "declined" && p.status !== "removed").length;
  if (activeOnSide >= sideCap(session, side, settings)) return res.status(400).json({ error: session.kind === "team" && side === "away" ? "This is a team game, there's no other side." : "This side is full." });

  const { player: invitee, status, error: lookupError } = await findPlayerByPhone(phone);
  if (!invitee) return res.status(status).json({ error: lookupError });

  const existing = (participants ?? []).find((p) => p.user_id === invitee.id);
  if (existing && existing.status !== "declined" && existing.status !== "removed") {
    return res.status(400).json({ error: "That player is already part of this session." });
  }

  const { data: participant, error: upsertError } = await supabase
    .from("session_participants")
    .upsert(
      { session_id: session.id, user_id: invitee.id, side, is_captain: false, status: "invited", invited_by: req.user!.id, responded_at: null },
      { onConflict: "session_id,user_id" }
    )
    .select(PARTICIPANT_SELECT)
    .single();
  if (upsertError) return res.status(500).json({ error: "Could not send invite." });

  // A personal invite, not a team one, so no team name in it.
  await notify({
    userId: invitee.id,
    type: "team_invite",
    title: `${req.user!.name} invited you to a game · ${kenyaWhen(session.start_at)}`,
    body: `${session.venue?.name ?? "Kicko"} · just you, not a team invite`,
    link: `/player/sessions/${session.id}`,
    telegram: sessionInvite({ sessionId: session.id, title: `${req.user!.name} invited you to a game`, venueName: session.venue?.name ?? "Kicko", startAt: session.start_at }),
  });

  res.status(201).json({ participant: shapeParticipant(participant, req.user?.id) });
}

/** Caller accepts/declines their own pending invite. */
export async function respondToInvite(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This session isn't accepting responses right now." });

  const { accept } = req.body;
  if (typeof accept !== "boolean") return res.status(400).json({ error: "accept must be true or false." });

  const { data: participant, error: fetchError } = await supabase
    .from("session_participants")
    .select("*")
    .eq("session_id", session.id)
    .eq("user_id", req.user!.id)
    .eq("status", "invited")
    .maybeSingle();
  if (fetchError) return res.status(500).json({ error: "Could not load your invite." });
  if (!participant) return res.status(404).json({ error: "You don't have a pending invite to this session." });

  const { error: updateError } = await supabase
    .from("session_participants")
    .update({ status: accept ? "accepted" : "declined", responded_at: new Date().toISOString() })
    .eq("id", participant.id);
  if (updateError) return res.status(500).json({ error: "Could not update your invite." });

  await maybeAdvanceToPaying(session.id, await getPlatformSettings());

  const { data: updated } = await loadSession(session.id);
  res.status(200).json({ session: updated });
}

/** Captain closes their own side's invite window early; if both sides are done, joining ends immediately. */
export async function completeRoster(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This session isn't accepting invites." });

  const { data: participants, error: participantsError } = await getParticipants(session.id);
  if (participantsError) return res.status(500).json({ error: "Could not load roster." });

  const caller = (participants ?? []).find((p) => p.user_id === req.user!.id && p.status === "accepted" && p.is_captain);
  if (!caller) return res.status(403).json({ error: "Only a captain can close their side's roster." });

  await supabase
    .from("session_participants")
    .update({ status: "declined", responded_at: new Date().toISOString() })
    .eq("session_id", session.id)
    .eq("side", caller.side)
    .eq("status", "invited");

  const field = caller.side === "home" ? "home_roster_completed_at" : "away_roster_completed_at";
  await supabase
    .from("match_sessions")
    .update({ [field]: new Date().toISOString() })
    .eq("id", session.id);

  const { data: refreshed } = await supabase.from("match_sessions").select("home_roster_completed_at, away_roster_completed_at").eq("id", session.id).single();
  if (refreshed?.home_roster_completed_at && refreshed?.away_roster_completed_at) {
    const settings = await getPlatformSettings();
    const { data: moved } = await supabase
      .from("match_sessions")
      .update({ phase: "paying", phase_deadline: minutesFromNow(settings.session_pay_window_minutes) })
      .eq("id", session.id)
      .eq("phase", "joining")
      .select("id");
    if (moved?.length) void announcePaying(session.id);
  }

  const { data: updated } = await loadSession(session.id);
  res.status(200).json({ session: updated });
}

/** The only shape the database ever generates for an invite link. */
const INVITE_TOKEN = /^[0-9a-f]{12}$/;

/**
 * Finds the session behind an invite link, and which side the link is for. The token goes into a filter
 * string, where a comma would start a new condition, so anything that isn't
 * exactly a token is treated as "no such link" and never reaches the database.
 */
async function findSessionByInviteToken(token: string): Promise<{ session: any; side: Side; error: unknown }> {
  if (!INVITE_TOKEN.test(token)) return { session: null, side: "home", error: null };
  const { data, error } = await supabase
    .from("match_sessions")
    .select(`${SESSION_SELECT}, home_invite_token`)
    .or(`home_invite_token.eq.${token},away_invite_token.eq.${token}`)
    .maybeSingle<any>();
  if (!data) return { session: null, side: "home", error };
  const { home_invite_token, ...session } = data;
  return { session, side: home_invite_token === token ? "home" : "away", error };
}

/** Public preview of an invite link — no identities, just enough to decide whether to join. */
export async function getJoinInfo(req: Request, res: Response) {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!token) return res.status(400).json({ error: "token is required." });

  const { session, side, error } = await findSessionByInviteToken(token);
  if (error) return res.status(500).json({ error: "Could not look up that link." });
  if (!session) return res.status(404).json({ error: "This invite link isn't valid." });

  const { data: participants } = await getParticipants(session.id);
  const captain = findCaptain(participants ?? [], side);
  const headcount = (participants ?? []).filter((p) => p.side === side && p.status === "accepted").length;

  res.status(200).json({
    session_id: session.id,
    venue: session.venue,
    organizer_name: session.organizer.name,
    start_at: session.start_at,
    end_at: session.end_at,
    side,
    headcount,
    will_become_captain: side === "away" && !captain,
    phase: session.phase,
  });
}

/** Joins via an invite link — claims the away captaincy if unclaimed (login required), otherwise joins as a regular member (logged in) or an anonymous placeholder. */
export async function joinViaLink(req: Request, res: Response) {
  const { token, display_name, website } = req.body;
  // Honeypot: "website" is a decoy field, hidden from real users by CSS and
  // never sent by the actual join form — only a bot filling every field it
  // finds would populate it. Bail out with the same shape a real failure
  // gets, before ever touching the database.
  if (typeof website === "string" && website.trim()) {
    return res.status(400).json({ error: "Could not join this session." });
  }
  if (typeof token !== "string" || !token) return res.status(400).json({ error: "token is required." });

  const { session, side, error } = await findSessionByInviteToken(token);
  if (error) return res.status(500).json({ error: "Could not look up that link." });
  if (!session) return res.status(404).json({ error: "This invite link isn't valid." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This session is no longer accepting new players." });

  const { data: participants } = await getParticipants(session.id);
  const captain = findCaptain(participants ?? [], side);
  const willBecomeCaptain = side === "away" && !captain;

  if (willBecomeCaptain && !req.user) {
    return res.status(401).json({ error: "Log in to become the away captain.", will_become_captain: true });
  }

  const settings = await getPlatformSettings();
  const activeOnSide = (participants ?? []).filter((p) => p.side === side && p.status !== "declined" && p.status !== "removed").length;
  if (activeOnSide >= sideCap(session, side, settings)) return res.status(400).json({ error: session.kind === "team" && side === "away" ? "This is a team game, there's no other side." : "This side is full." });

  if (req.user) {
    const existing = (participants ?? []).find((p) => p.user_id === req.user!.id);
    if (existing && existing.status !== "declined" && existing.status !== "removed") {
      return res.status(200).json({ session, participant: shapeParticipant(existing, req.user?.id) });
    }
    const { data: participant, error: insertError } = await supabase
      .from("session_participants")
      .upsert(
        { session_id: session.id, user_id: req.user.id, side, is_captain: willBecomeCaptain, status: "accepted", responded_at: new Date().toISOString() },
        { onConflict: "session_id,user_id" }
      )
      .select(PARTICIPANT_SELECT)
      .single();
    if (insertError) return res.status(500).json({ error: "Could not join this session." });
    return res.status(201).json({ session, participant: shapeParticipant(participant, req.user?.id) });
  }

  if (typeof display_name !== "string" || !display_name.trim()) {
    return res.status(400).json({ error: "display_name is required to join without logging in." });
  }
  const claimToken = crypto.randomUUID();
  const { data: participant, error: insertError } = await supabase
    .from("session_participants")
    .insert({
      session_id: session.id,
      user_id: null,
      side,
      is_captain: false,
      status: "accepted",
      display_name: display_name.trim(),
      claim_token: claimToken,
      responded_at: new Date().toISOString(),
    })
    .select(PARTICIPANT_SELECT)
    .single();
  if (insertError) return res.status(500).json({ error: "Could not join this session." });

  res.status(201).json({ session, participant: shapeParticipant(participant, undefined), claim_token: claimToken });
}

/** Attaches the caller's real identity to an anonymous placeholder row after they log in. */
export async function claimParticipant(req: Request, res: Response) {
  const { claim_token } = req.body;
  if (typeof claim_token !== "string" || !claim_token) return res.status(400).json({ error: "claim_token is required." });

  const { data: participant, error: fetchError } = await supabase
    .from("session_participants")
    .select("*")
    .eq("session_id", req.params.id)
    .eq("claim_token", claim_token)
    .is("user_id", null)
    .maybeSingle();
  if (fetchError) return res.status(500).json({ error: "Could not process the claim." });
  if (!participant) return res.status(404).json({ error: "This claim link has already been used or is invalid." });

  const { data: updated, error: updateError } = await supabase
    .from("session_participants")
    .update({ user_id: req.user!.id, claim_token: null })
    .eq("id", participant.id)
    .select(PARTICIPANT_SELECT)
    .single();
  if (updateError) return res.status(500).json({ error: "Could not claim your spot." });

  res.status(200).json({ participant: shapeParticipant(updated, req.user?.id) });
}

/** What the caller owes right now during awaiting_decision — a resplit top-up (already-paid participants) or the full remainder (organizer only). */
async function resolveTopUp(session: any, participants: any[], callerId: string, settings: PlatformSettings) {
  if (session.phase !== "awaiting_decision") return { error: "No top-up is owed right now." } as const;

  if (session.resplit_active) {
    const participant = participants.find((p) => p.user_id === callerId && p.paid && p.status !== "removed");
    if (!participant) return { error: "Only already-paid participants owe a top-up during a resplit." } as const;
    const { perPersonShare } = getCurrentTarget(session, participants, settings);
    const owed = Math.max(+(perPersonShare - participant.paid_amount).toFixed(2), 0);
    return { owed, purpose: "session_topup" as const, participantId: participant.id };
  }

  if (session.organizer_id !== callerId) return { error: "Only the organizer can pay the remainder." } as const;
  const organizerParticipant = participants.find((p) => p.user_id === callerId);
  if (!organizerParticipant) return { error: "Organizer isn't a participant in this session." } as const;
  const { totalTarget } = getCurrentTarget(session, participants, settings);
  const amountPaid = await getAmountPaidTotal(activeParticipantIds(participants));
  const owed = Math.max(+(totalTarget - amountPaid).toFixed(2), 0);
  return { owed, purpose: "session_remainder" as const, participantId: organizerParticipant.id };
}

export async function getTopUpOwed(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });

  const { data: participants } = await getParticipants(session.id);
  const result = await resolveTopUp(session, participants ?? [], req.user!.id, await getPlatformSettings());
  if ("error" in result) return res.status(400).json({ error: result.error });

  res.status(200).json({ owed: result.owed, purpose: result.purpose });
}

/** Pays a top-up (resplit share gap or organizer's pay-remainder). */
export async function payTopUp(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });

  const { phone_number } = req.body;
  if (typeof phone_number !== "string" || !phone_number.trim()) return res.status(400).json({ error: "phone_number is required." });

  const { data: participants } = await getParticipants(session.id);
  const result = await resolveTopUp(session, participants ?? [], req.user!.id, await getPlatformSettings());
  if ("error" in result) return res.status(400).json({ error: result.error });
  if (result.owed <= 0) return res.status(400).json({ error: "You don't owe a top-up." });

  let stk: StkPushResult;
  try {
    stk = await initiateStkPush({ phoneNumber: phone_number, amount: result.owed, accountReference: result.participantId, email: req.user!.email, payerId: req.user!.id });
  } catch (err) {
    if (err instanceof StkPushError) return res.status(400).json({ error: err.message });
    console.error("initiateStkPush failed:", err);
    return res.status(502).json({ error: "Could not start M-Pesa payment. Try again." });
  }
  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      session_participant_id: result.participantId,
      payer_id: req.user!.id,
      purpose: result.purpose,
      amount: result.owed,
      phone_number,
      save_phone: req.body?.save_phone === true,
      provider: stk.provider,

      provider_reference: stk.providerReference,
      status: "pending",
    })
    .select()
    .single();
  if (paymentError) return res.status(500).json({ error: "Could not start payment." });

  res.status(201).json({ payment });
}

/** Caller pays their own share while the session is in its paying window. */
export async function payMyShare(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase !== "paying") return res.status(400).json({ error: "This session isn't collecting payment right now." });

  const { data: participant, error: participantError } = await supabase
    .from("session_participants")
    .select("*")
    .eq("session_id", session.id)
    .eq("user_id", req.user!.id)
    .eq("status", "accepted")
    .maybeSingle();
  if (participantError) return res.status(500).json({ error: "Could not load your spot in this session." });
  if (!participant) return res.status(403).json({ error: "You're not an accepted participant in this session." });
  if (participant.paid) return res.status(400).json({ error: "You've already paid your share." });

  const { phone_number } = req.body;
  if (typeof phone_number !== "string" || !phone_number.trim()) return res.status(400).json({ error: "phone_number is required." });

  const { data: participants } = await getParticipants(session.id);
  const { perPersonShare } = getCurrentTarget(session, participants ?? [], await getPlatformSettings());

  let stk: StkPushResult;
  try {
    stk = await initiateStkPush({ phoneNumber: phone_number, amount: perPersonShare, accountReference: participant.id, email: req.user!.email, payerId: req.user!.id });
  } catch (err) {
    if (err instanceof StkPushError) return res.status(400).json({ error: err.message });
    console.error("initiateStkPush failed:", err);
    return res.status(502).json({ error: "Could not start M-Pesa payment. Try again." });
  }
  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      session_participant_id: participant.id,
      payer_id: req.user!.id,
      purpose: "session_share",
      amount: perPersonShare,
      phone_number,
      save_phone: req.body?.save_phone === true,
      provider: stk.provider,

      provider_reference: stk.providerReference,
      status: "pending",
    })
    .select()
    .single();
  if (paymentError) return res.status(500).json({ error: "Could not start payment." });

  res.status(201).json({ payment });
}

/** Organizer resplits the remaining gap across everyone who's already paid — one-time per session. */
export async function resplitSession(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.organizer_id !== req.user!.id) return res.status(403).json({ error: "Only the organizer can resplit this session." });
  if (session.phase !== "awaiting_decision") return res.status(400).json({ error: "Resplitting is only available once payment has stalled." });
  if (session.decision_reason === "roster") return res.status(400).json({ error: "Nobody has paid yet. Go to payment, give more time, pay for the game or abandon it." });
  if (session.resplit_active) return res.status(400).json({ error: "This session has already been resplit." });

  const { data: participants } = await getParticipants(session.id);
  const paidCount = (participants ?? []).filter((p) => p.paid && p.status !== "removed").length;
  if (paidCount === 0) return res.status(400).json({ error: "Nobody has paid yet — cancel instead." });

  const { data: updated, error: updateError } = await supabase
    .from("match_sessions")
    .update({ resplit_active: true })
    .eq("id", session.id)
    .eq("resplit_active", false)
    .select(SESSION_SELECT)
    .single<any>();
  if (updateError || !updated) return res.status(409).json({ error: "Could not resplit — try again." });

  const settings = await getPlatformSettings();
  const { perPersonShare } = getCurrentTarget(updated, participants ?? [], settings);
  const when = new Date(updated.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  for (const p of participants ?? []) {
    if (!p.paid || p.status === "removed" || !p.user) continue;
    const owed = Math.max(+(perPersonShare - p.paid_amount).toFixed(2), 0);
    if (owed <= 0) continue;
    await notify({
      userId: p.user.id,
      type: "resplit_topup_owed",
      title: "Your share just went up",
      body: `${updated.venue.name} · top-up owed: KES ${owed.toLocaleString()}`,
      link: `/player/sessions/${updated.id}`,
    });
    if (p.user.email) {
      await sendTemplatedEmail("resplit_topup_owed", p.user.email, {
        name: p.user.name,
        venueName: updated.venue.name,
        when,
        topUpAmount: `KES ${owed.toLocaleString()}`,
        topUpUrl: `${FRONTEND_URL}/player/sessions/${updated.id}`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
  }

  res.status(200).json({ session: updated });
}

/** Organizer cancels a stalled session — refunds everyone who paid. */
export async function cancelSession(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.organizer_id !== req.user!.id) return res.status(403).json({ error: "Only the organizer can cancel this session." });
  if (session.phase !== "awaiting_decision") return res.status(400).json({ error: "This session can only be cancelled once payment has stalled." });

  const reason = session.decision_reason === "roster" ? "Abandoned by the organizer: the roster didn't fill in time" : "Session cancelled by organizer";
  const updated = await finalizeSessionCancellation(session, reason);
  if (!updated) return res.status(409).json({ error: "This game just changed. Refresh and try again." });
  res.status(200).json({ session: updated });
}

/** Roster window ran out: lengths the organizer can extend it by, from one hour in total per session. */
const ROSTER_EXTENSIONS = [15, 30, 60];
const ROSTER_EXTENSION_BUDGET = 60;

/**
 * Organizer gives everyone more time to join after the roster window ran
 * out (decision_reason 'roster'). The session goes back to joining with a
 * new deadline, which must still leave a full payment window before
 * kick-off.
 */
export async function extendRoster(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.organizer_id !== req.user!.id) return res.status(403).json({ error: "Only the organizer can give more time." });
  if (session.phase !== "awaiting_decision" || session.decision_reason !== "roster") {
    return res.status(400).json({ error: "More time can only be added once the roster window has run out." });
  }
  const minutes = Number(req.body?.minutes);
  if (!ROSTER_EXTENSIONS.includes(minutes)) return res.status(400).json({ error: `minutes must be one of ${ROSTER_EXTENSIONS.join(", ")}.` });
  // One hour of extra time in total, counting down across extensions.
  const used = Number(session.roster_extension_minutes ?? 0);
  const left = ROSTER_EXTENSION_BUDGET - used;
  if (minutes > left) {
    return res.status(400).json({ error: left > 0 ? `Only ${left} more minutes can be added to this game.` : "This game has already had its full hour of extra time." });
  }

  const settings = await getPlatformSettings();
  const newDeadline = Date.now() + minutes * 60_000;
  const latest = new Date(session.start_at).getTime() - settings.session_pay_window_minutes * 60_000;
  if (newDeadline > latest) {
    return res.status(400).json({ error: "That's too close to kick-off to leave time for everyone to pay. Pick a shorter time, or go to payment now." });
  }

  const { data: updated, error: updateError } = await supabase
    .from("match_sessions")
    .update({ phase: "joining", decision_reason: null, phase_deadline: new Date(newDeadline).toISOString(), roster_extension_minutes: used + minutes })
    .eq("id", session.id)
    .eq("phase", "awaiting_decision")
    .eq("roster_extension_minutes", used)
    .select(SESSION_SELECT)
    .single<any>();
  if (updateError || !updated) return res.status(409).json({ error: "Could not add more time. Try again." });
  res.status(200).json({ session: updated });
}

/** Organizer moves on to payment with whoever joined, after the roster window ran out. */
export async function proceedToPayment(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.organizer_id !== req.user!.id) return res.status(403).json({ error: "Only the organizer can move the game on to payment." });
  if (session.phase !== "awaiting_decision" || session.decision_reason !== "roster") {
    return res.status(400).json({ error: "This is only available once the roster window has run out." });
  }

  const settings = await getPlatformSettings();
  const { data: updated, error: updateError } = await supabase
    .from("match_sessions")
    .update({ phase: "paying", decision_reason: null, phase_deadline: minutesFromNow(settings.session_pay_window_minutes) })
    .eq("id", session.id)
    .eq("phase", "awaiting_decision")
    .select(SESSION_SELECT)
    .single<any>();
  if (updateError || !updated) return res.status(409).json({ error: "Could not move on to payment. Try again." });
  void announcePaying(updated.id);
  res.status(200).json({ session: updated });
}

/** A side's captain brings one of their teams to the game ("Use team X"): every member is invited onto the captain's side. */
export async function bringTeam(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase !== "joining") return res.status(400).json({ error: "This game isn't taking players any more." });

  const { team_id } = req.body ?? {};
  if (typeof team_id !== "string" || !team_id) return res.status(400).json({ error: "team_id is required." });

  const { data: participants } = await getParticipants(session.id);
  const caller = (participants ?? []).find((p) => p.user_id === req.user!.id && p.status === "accepted" && p.is_captain);
  if (!caller) return res.status(403).json({ error: "Only a side's captain can bring a team." });
  const side = caller.side as Side;
  if (side === "home" ? session.home_roster_completed_at : session.away_roster_completed_at) {
    return res.status(400).json({ error: "Your side's roster is already closed." });
  }

  const team = await canOrganizeTeam(team_id, req.user!.id);
  if (!team) return res.status(403).json({ error: "You can't set up games for that team. Ask its captain." });

  const settings = await getPlatformSettings();
  const result = await inviteTeamToSide(session, side, team, { id: req.user!.id, name: req.user!.name }, settings);
  const { data: updated } = await loadSession(session.id);
  res.status(200).json({ session: updated, ...result });
}

/** Home captain removes anyone on either side; a side's own captain removes anyone on their side; anyone removes themself. */
export async function removeParticipant(req: Request, res: Response) {
  const { data: session, error } = await loadSession(req.params.id);
  if (error) return res.status(500).json({ error: "Could not load session." });
  if (!session) return res.status(404).json({ error: "Session not found." });

  const { data: participants, error: participantsError } = await getParticipants(session.id);
  if (participantsError) return res.status(500).json({ error: "Could not load roster." });

  const target = (participants ?? []).find((p) => p.id === req.params.participantId);
  if (!target) return res.status(404).json({ error: "Participant not found." });
  if (target.side === "home" && target.user_id === session.organizer_id) {
    return res.status(400).json({ error: "The organizer can't be removed from their own session." });
  }

  const callerId = req.user!.id;
  const isSelf = target.user_id === callerId;
  const isHomeCaptain = session.organizer_id === callerId;
  const caller = (participants ?? []).find((p) => p.user_id === callerId && p.status !== "removed");
  const isSideCaptain = Boolean(caller?.is_captain) && caller?.side === target.side;
  if (!isSelf && !isHomeCaptain && !isSideCaptain) {
    return res.status(403).json({ error: "You don't have permission to remove this participant." });
  }

  // Cancelling already refunded everyone, so there's nothing left to leave.
  if (session.phase === "cancelled") return res.status(400).json({ error: "This game has been cancelled." });

  if (target.paid && (await isGameLocked({ sessionId: session.id }))) {
    return res.status(400).json({ error: LOCKED_GAME_ERROR });
  }

  // Claim the removal before touching money. Only one request can move the row
  // to "removed", so a repeat or a double tap changes nothing: no second
  // refund, and a game that has since been paid up again stays booked.
  const { data: claimed, error: claimError } = await supabase
    .from("session_participants")
    .update({ status: "removed" })
    .eq("id", target.id)
    .neq("status", "removed")
    .select("id, paid")
    .maybeSingle();
  if (claimError) return res.status(500).json({ error: "Could not remove this participant." });
  if (!claimed) {
    const { data: unchanged } = await loadSession(session.id);
    return res.status(200).json({ session: unchanged });
  }

  let refundAmount = 0;
  if (claimed.paid) {
    const settings = await getPlatformSettings();
    const totalPaid = await getParticipantPaidTotal(target.id);
    refundAmount = computeParticipantRefund(session, totalPaid, settings);
    if (refundAmount > 0) {
      const { error: refundError } = await supabase.from("refunds").insert({
        session_participant_id: target.id,
        amount: refundAmount,
        pct: computeRefundPct(isWalkIn(session), hoursToKickoff(session), settings),
        reason: isSelf ? "Participant left the session" : "Removed by captain",
        status: refundStartStatus(),
        requested_by: callerId,
        resolved_by: callerId,
        resolved_at: new Date().toISOString(),
      });
      if (refundError) {
        await supabase.from("session_participants").update({ status: target.status }).eq("id", target.id);
        return res.status(500).json({ error: "Could not process the refund — participant was not removed." });
      }
    }
    await supabase.from("session_participants").update({ paid_amount: +(totalPaid - refundAmount).toFixed(2) }).eq("id", target.id);
  } else {
    // Deleting the row also deletes its payments and refunds, so only do it
    // when there are none. An M-Pesa prompt may still be open on their phone.
    const { data: payments, error: paymentsError } = await supabase.from("payments").select("id").eq("session_participant_id", target.id).limit(1);
    if (!paymentsError && !payments?.length) await supabase.from("session_participants").delete().eq("id", target.id);
  }

  if (session.phase === "funded" && refundAmount > 0) {
    await reopenFundedSession(session);
  }

  const { data: updated } = await loadSession(session.id);
  res.status(200).json({ session: updated });
}
