import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { supabase } from "../config/supabase.js";
import { notify } from "../services/notifications.service.js";
import { sendSms } from "../services/sms.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { mayMessageInvite, messageName, teamInvitedTooOften } from "../services/inviteMessages.service.js";
import { hasTelegram } from "../services/telegram.service.js";
import { findPlayerByPhone } from "../services/phone.service.js";
import { rosterUser } from "../services/rosterUser.service.js";
import { kenyaWhen, startSession } from "./sessions.controller.js";

// The most teams one player can be on at once (accepted memberships).
export const MAX_TEAMS = 5;

async function activeTeamCount(userId: string): Promise<number> {
  const { count } = await supabase.from("team_members").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "accepted");
  return count ?? 0;
}

// Team names go into invite texts and lists.
const MAX_TEAM_NAME = 60;
const NAME_TOO_LONG = `Team names can be up to ${MAX_TEAM_NAME} characters.`;

const TEAM_SELECT = "*";
// Two FKs into users (user_id, invited_by) — must name the one we mean,
// same disambiguation session_participants/booking_participants need.
const TEAM_MEMBER_SELECT = "*, user:users!team_members_user_id_fkey(id, name, email, phone)";

function shapeMember(row: any, viewerId: string) {
  return {
    id: row.id,
    team_id: row.team_id,
    role: row.role,
    status: row.status,
    can_organize: row.role === "captain" || Boolean(row.can_organize),
    joined_at: row.joined_at,
    user: rosterUser(row, viewerId),
  };
}

async function getTeamMembers(teamId: string) {
  return supabase.from("team_members").select(TEAM_MEMBER_SELECT).eq("team_id", teamId);
}

/** Creates a team — the caller becomes captain immediately, same pattern as starting a match session. */
export async function createTeam(req: Request, res: Response) {
  if (req.user!.role !== "player") return res.status(403).json({ error: "Only players can create teams." });

  const { name, sport } = req.body;
  if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "name is required." });
  if (name.trim().length > MAX_TEAM_NAME) return res.status(400).json({ error: NAME_TOO_LONG });
  if ((await activeTeamCount(req.user!.id)) >= MAX_TEAMS) {
    return res.status(400).json({ error: `You're on ${MAX_TEAMS} teams already, the most you can be on. Leave one to make a new team.` });
  }

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .insert({ name: name.trim(), sport: typeof sport === "string" && sport.trim() ? sport.trim() : null, captain_id: req.user!.id })
    .select(TEAM_SELECT)
    .single();
  if (teamError) return res.status(500).json({ error: "Could not create team." });

  const { error: memberError } = await supabase
    .from("team_members")
    .insert({ team_id: team.id, user_id: req.user!.id, role: "captain", status: "accepted", responded_at: new Date().toISOString() });
  if (memberError) {
    await supabase.from("teams").delete().eq("id", team.id);
    return res.status(500).json({ error: "Team created, but you couldn't be added as captain." });
  }

  res.status(201).json({ team });
}

/** Lists every team the caller is an active (accepted or still-pending-invite) member of. */
export async function listMyTeams(req: Request, res: Response) {
  const { data: memberRows, error } = await supabase
    .from("team_members")
    .select("team_id, role, status, can_organize")
    .eq("user_id", req.user!.id)
    .in("status", ["accepted", "invited"]);
  if (error) return res.status(500).json({ error: "Could not load your teams." });

  const teamIds = (memberRows ?? []).map((m) => m.team_id);
  if (teamIds.length === 0) return res.status(200).json({ teams: [] });

  const { data: teams, error: teamsError } = await supabase.from("teams").select(TEAM_SELECT).in("id", teamIds).order("created_at", { ascending: false });
  if (teamsError) return res.status(500).json({ error: "Could not load your teams." });

  const { data: allMembers } = await supabase.from("team_members").select("team_id").in("team_id", teamIds).eq("status", "accepted");
  const counts = new Map<string, number>();
  for (const m of allMembers ?? []) counts.set(m.team_id, (counts.get(m.team_id) ?? 0) + 1);

  const byId = new Map((memberRows ?? []).map((m) => [m.team_id, m]));
  const pending = await pendingByTeam(req.user!.id, teamIds);
  res.status(200).json({
    teams: (teams ?? []).map(({ invite_token, ...t }) => ({
      ...t,
      my_role: byId.get(t.id)?.role,
      my_status: byId.get(t.id)?.status,
      my_can_organize: byId.get(t.id)?.role === "captain" || Boolean(byId.get(t.id)?.can_organize),
      member_count: counts.get(t.id) ?? 0,
      // Things waiting on this player: game invites and plans not answered.
      pending_games: pending.games.get(t.id) ?? 0,
      pending_plans: pending.plans.get(t.id) ?? 0,
    })),
    max_teams: MAX_TEAMS,
  });
}

/** Team detail — roster visible to any active member, invited or accepted. No blind-roster rule like match_sessions has: a team is a persistent group you're already in, not two sides recruiting against each other. */
export async function getTeam(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select(TEAM_SELECT).eq("id", req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load team." });
  if (!team) return res.status(404).json({ error: "Team not found." });

  const { data: myMembership } = await supabase.from("team_members").select(TEAM_MEMBER_SELECT).eq("team_id", team.id).eq("user_id", req.user!.id).maybeSingle();
  if (!myMembership || myMembership.status === "removed" || myMembership.status === "declined") {
    return res.status(403).json({ error: "You don't have access to this team." });
  }

  const { data: members, error: membersError } = await getTeamMembers(team.id);
  if (membersError) return res.status(500).json({ error: "Could not load roster." });

  const isCaptain = myMembership.role === "captain";
  const canOrganize = isCaptain || (myMembership.status === "accepted" && Boolean(myMembership.can_organize));
  const { invite_token, ...publicTeam } = team;
  res.status(200).json({
    team: publicTeam,
    members: (members ?? []).filter((m) => m.status !== "removed" && m.status !== "declined").map((m) => shapeMember(m, req.user!.id)),
    my_membership: shapeMember(myMembership, req.user!.id),
    is_captain: isCaptain,
    can_organize: canOrganize,
    // Any accepted member can pass the link on; it only ever adds people.
    invite_token: myMembership.status === "accepted" ? invite_token : null,
  });
}

/** Captain renames the team or updates its sport. */
export async function updateTeam(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select("*").eq("id", req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load team." });
  if (!team) return res.status(404).json({ error: "Team not found." });
  if (team.captain_id !== req.user!.id) return res.status(403).json({ error: "Only the captain can edit this team." });

  const { name, sport } = req.body;
  const update: Record<string, unknown> = {};
  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "name can't be empty." });
    if (name.trim().length > MAX_TEAM_NAME) return res.status(400).json({ error: NAME_TOO_LONG });
    update.name = name.trim();
  }
  if (sport !== undefined) update.sport = typeof sport === "string" && sport.trim() ? sport.trim() : null;

  const { data: updated, error: updateError } = await supabase.from("teams").update(update).eq("id", team.id).select(TEAM_SELECT).single();
  if (updateError) return res.status(500).json({ error: "Could not update team." });
  const { invite_token, ...publicTeam } = updated;
  res.status(200).json({ team: publicTeam });
}

/** Captain invites a known Kicko player onto the roster by phone number — same "must already have an account" rule split bookings use, no anonymous placeholders. */
export async function inviteTeamMember(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select("*").eq("id", req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load team." });
  if (!team) return res.status(404).json({ error: "Team not found." });
  if (team.captain_id !== req.user!.id) return res.status(403).json({ error: "Only the captain can invite players." });

  const { phone } = req.body;
  if (typeof phone !== "string" || !phone.trim()) return res.status(400).json({ error: "phone is required." });

  const { player: invitee, status, error: lookupError } = await findPlayerByPhone(phone);
  if (!invitee) return res.status(status).json({ error: lookupError });

  const { data: existing } = await supabase.from("team_members").select("*").eq("team_id", team.id).eq("user_id", invitee.id).maybeSingle();
  if (existing && existing.status !== "declined" && existing.status !== "removed") {
    return res.status(400).json({ error: "That player is already on this team." });
  }
  if (await teamInvitedTooOften(invitee.id, team.id)) {
    return res.status(429).json({ error: "You've invited this player several times today. Try again tomorrow, or send them the team link." });
  }

  const { data: member, error: upsertError } = await supabase
    .from("team_members")
    .upsert(
      { team_id: team.id, user_id: invitee.id, role: "member", status: "invited", invited_by: req.user!.id, responded_at: null },
      { onConflict: "team_id,user_id" }
    )
    .select(TEAM_MEMBER_SELECT)
    .single();
  if (upsertError) return res.status(500).json({ error: "Could not send invite." });

  await notify({
    userId: invitee.id,
    type: "team_invite",
    title: `${req.user!.name} invited you to join ${team.name}`,
    body: team.sport ? `Team · ${team.sport}` : "Team",
    link: `/player/teams/${team.id}`,
  });
  const mayMessage = await mayMessageInvite(invitee.id, `/player/teams/${team.id}`);
  const inviterName = messageName(req.user!.name, "A player");
  const teamName = messageName(team.name, "a team");
  // Players on Telegram get it there when push can't reach them: no SMS needed.
  if (mayMessage && invitee.phone && !(await hasTelegram(invitee.id))) {
    await sendSms({ to: invitee.phone, message: `Kicko: ${inviterName} invited you to join their team "${teamName}". Open Kicko to accept.` });
  }
  if (mayMessage && invitee.email) {
    await sendTemplatedEmail("team_invite", invitee.email, {
      inviterName,
      teamName,
      sportLine: team.sport ? ` · ${team.sport}` : "",
      acceptUrl: `${FRONTEND_URL}/player/teams/${team.id}`,
      declineUrl: `${FRONTEND_URL}/player/teams/${team.id}`,
      manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
    });
  }

  res.status(201).json({ member: shapeMember(member, req.user!.id) });
}

/** Caller accepts/declines their own pending invite. */
export async function respondToTeamInvite(req: Request, res: Response) {
  const { accept } = req.body;
  if (typeof accept !== "boolean") return res.status(400).json({ error: "accept must be true or false." });

  const { data: member, error } = await supabase
    .from("team_members")
    .select("*")
    .eq("team_id", req.params.id)
    .eq("user_id", req.user!.id)
    .eq("status", "invited")
    .maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load your invite." });
  if (!member) return res.status(404).json({ error: "You don't have a pending invite to this team." });
  if (accept && (await activeTeamCount(req.user!.id)) >= MAX_TEAMS) {
    return res.status(400).json({ error: `You're already on ${MAX_TEAMS} teams. Leave one to join this team.` });
  }

  const { data: updated, error: updateError } = await supabase
    .from("team_members")
    .update({ status: accept ? "accepted" : "declined", responded_at: new Date().toISOString() })
    .eq("id", member.id)
    .select(TEAM_MEMBER_SELECT)
    .single();
  if (updateError) return res.status(500).json({ error: "Could not update your invite." });

  res.status(200).json({ member: shapeMember(updated, req.user!.id) });
}

/** Captain removes anyone else; any member removes themself (leaves). The captain can't be removed or leave: they hand over captaincy first (makeCaptain) or delete the team. */
export async function removeTeamMember(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select("*").eq("id", req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load team." });
  if (!team) return res.status(404).json({ error: "Team not found." });

  const { data: target, error: targetError } = await supabase
    .from("team_members")
    .select("*")
    .eq("id", req.params.memberId)
    .eq("team_id", team.id)
    .maybeSingle();
  if (targetError) return res.status(500).json({ error: "Could not load that member." });
  if (!target) return res.status(404).json({ error: "Member not found." });

  const isSelf = target.user_id === req.user!.id;
  const isCaptain = team.captain_id === req.user!.id;
  if (!isSelf && !isCaptain) return res.status(403).json({ error: "Only the captain can remove another player." });
  if (target.role === "captain") return res.status(400).json({ error: "The captain can't be removed from their own team." });

  // Leaving is stored as 'declined', so the invite link still lets them back
  // in. 'removed' means the captain took them off: the link refuses them
  // (joinTeamViaLink) until the captain invites them again.
  const { error: updateError } = await supabase.from("team_members").update({ status: isSelf ? "declined" : "removed" }).eq("id", target.id);
  if (updateError) return res.status(500).json({ error: "Could not remove that player." });

  res.status(200).json({ ok: true });
}

async function loadTeamAsCaptain(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select("*").eq("id", req.params.id).maybeSingle();
  if (error) {
    res.status(500).json({ error: "Could not load team." });
    return null;
  }
  if (!team) {
    res.status(404).json({ error: "Team not found." });
    return null;
  }
  if (team.captain_id !== req.user!.id) {
    res.status(403).json({ error: "Only the captain can do that." });
    return null;
  }
  return team;
}

/** Public preview of a team invite link: enough to decide whether to join, nothing more. */
export async function getTeamJoinInfo(req: Request, res: Response) {
  const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
  if (!token) return res.status(400).json({ error: "token is required." });

  const { data: team, error } = await supabase.from("teams").select("id, name, sport, captain_id").eq("invite_token", token).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load that invite." });
  if (!team) return res.status(404).json({ error: "This invite link has stopped working. Ask for a new one." });

  const [{ data: captain }, { count }] = await Promise.all([
    supabase.from("users").select("name").eq("id", team.captain_id).maybeSingle(),
    supabase.from("team_members").select("id", { count: "exact", head: true }).eq("team_id", team.id).eq("status", "accepted"),
  ]);
  res.status(200).json({ team_id: team.id, name: team.name, sport: team.sport, captain_name: captain?.name ?? "The captain", member_count: count ?? 0 });
}

/** Signed-in player joins a team through its invite link. Rejoining after leaving or declining works too; a player the captain removed needs a new invite. */
export async function joinTeamViaLink(req: Request, res: Response) {
  if (req.user!.role !== "player") return res.status(403).json({ error: "Only players can join teams." });
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  if (!token) return res.status(400).json({ error: "token is required." });

  const { data: team, error } = await supabase.from("teams").select("id, name, captain_id").eq("invite_token", token).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load that invite." });
  if (!team) return res.status(404).json({ error: "This invite link has stopped working. Ask for a new one." });

  const { data: existing } = await supabase.from("team_members").select("*").eq("team_id", team.id).eq("user_id", req.user!.id).maybeSingle();
  if (existing?.status === "accepted") return res.status(200).json({ team_id: team.id, already: true });
  if (existing?.status === "removed") {
    return res.status(403).json({ error: `You're no longer on ${team.name}. Ask the captain to invite you again.` });
  }
  if ((await activeTeamCount(req.user!.id)) >= MAX_TEAMS) {
    return res.status(400).json({ error: `You're already on ${MAX_TEAMS} teams. Leave one to join ${team.name}.` });
  }

  const { error: upsertError } = await supabase.from("team_members").upsert(
    {
      team_id: team.id,
      user_id: req.user!.id,
      role: existing?.role ?? "member",
      status: "accepted",
      responded_at: new Date().toISOString(),
      invited_by: existing?.invited_by ?? null,
      can_organize: false,
    },
    { onConflict: "team_id,user_id" }
  );
  if (upsertError) return res.status(500).json({ error: "Could not add you to the team." });

  if (team.captain_id !== req.user!.id) {
    await notify({ userId: team.captain_id, type: "team_invite", title: `${req.user!.name} joined ${team.name}`, body: "Joined with your invite link", link: `/player/teams/${team.id}` });
  }
  res.status(200).json({ team_id: team.id, already: false });
}

/** Captain makes a new invite link; the old one stops working. */
export async function resetTeamInviteLink(req: Request, res: Response) {
  const team = await loadTeamAsCaptain(req, res);
  if (!team) return;
  const token = randomBytes(6).toString("hex");
  const { error } = await supabase.from("teams").update({ invite_token: token }).eq("id", team.id);
  if (error) return res.status(500).json({ error: "Could not reset the link." });
  res.status(200).json({ invite_token: token });
}

/** Captain lets a member set up games for the team, or takes that away. */
export async function setMemberCanOrganize(req: Request, res: Response) {
  const team = await loadTeamAsCaptain(req, res);
  if (!team) return;
  const { can_organize } = req.body ?? {};
  if (typeof can_organize !== "boolean") return res.status(400).json({ error: "can_organize must be true or false." });

  const { data: target } = await supabase.from("team_members").select("*").eq("id", req.params.memberId).eq("team_id", team.id).maybeSingle();
  if (!target || target.status !== "accepted") return res.status(404).json({ error: "Member not found." });
  if (target.role === "captain") return res.status(400).json({ error: "The captain can always set up games." });

  const { data: updated, error } = await supabase.from("team_members").update({ can_organize }).eq("id", target.id).select(TEAM_MEMBER_SELECT).single();
  if (error) return res.status(500).json({ error: "Could not update that member." });
  if (can_organize) {
    await notify({ userId: target.user_id, type: "team_invite", title: `You can now set up games for ${team.name}`, body: `${req.user!.name} made you an organiser`, link: `/player/teams/${team.id}` });
  }
  res.status(200).json({ member: shapeMember(updated, req.user!.id) });
}

/** Captain hands the captaincy to another member, so they can then leave. */
export async function makeCaptain(req: Request, res: Response) {
  const team = await loadTeamAsCaptain(req, res);
  if (!team) return;
  const { data: target } = await supabase.from("team_members").select("*").eq("id", req.params.memberId).eq("team_id", team.id).maybeSingle();
  if (!target || target.status !== "accepted") return res.status(404).json({ error: "Member not found." });
  if (target.role === "captain") return res.status(400).json({ error: "They're already the captain." });

  const { error: e1 } = await supabase.from("teams").update({ captain_id: target.user_id }).eq("id", team.id);
  if (e1) return res.status(500).json({ error: "Could not change the captain." });
  await supabase.from("team_members").update({ role: "captain", can_organize: true }).eq("id", target.id);
  // The old captain stays on as an organiser, so games they set up keep a manager.
  await supabase.from("team_members").update({ role: "member", can_organize: true }).eq("team_id", team.id).eq("user_id", team.captain_id);

  await notify({ userId: target.user_id, type: "team_invite", title: `You're now captain of ${team.name}`, body: `${req.user!.name} handed you the captaincy`, link: `/player/teams/${team.id}` });
  res.status(200).json({ ok: true });
}

/** Captain deletes the team. */
export async function deleteTeam(req: Request, res: Response) {
  const team = await loadTeamAsCaptain(req, res);
  if (!team) return;
  const { error } = await supabase.from("teams").delete().eq("id", team.id);
  if (error) return res.status(500).json({ error: "Could not delete the team." });
  res.status(200).json({ ok: true });
}

// ------------------------------------------------------------
// Team space: Games and Plan
// ------------------------------------------------------------

/** Game invites and open plans this player hasn't answered, per team, for the switcher dots and tab badges. */
async function pendingByTeam(userId: string, teamIds: string[]) {
  const games = new Map<string, number>();
  const plans = new Map<string, number>();
  if (teamIds.length === 0) return { games, plans };

  const { data: invites } = await supabase.from("session_participants").select("session_id, side").eq("user_id", userId).eq("status", "invited");
  const sessionIds = (invites ?? []).map((i) => i.session_id);
  if (sessionIds.length > 0) {
    const { data: sessions } = await supabase.from("match_sessions").select("id, home_team_id, away_team_id").in("id", sessionIds).eq("phase", "joining");
    for (const s of sessions ?? []) {
      const side = (invites ?? []).find((i) => i.session_id === s.id)?.side;
      const teamId = side === "away" ? s.away_team_id : s.home_team_id;
      if (teamId && teamIds.includes(teamId)) games.set(teamId, (games.get(teamId) ?? 0) + 1);
    }
  }

  // A plan is waiting on you while it's open, has an option still ahead, and you haven't answered any option.
  const { data: openPlans } = await supabase.from("team_plans").select("id, team_id").in("team_id", teamIds).eq("status", "open");
  const planIds = (openPlans ?? []).map((p) => p.id);
  if (planIds.length > 0) {
    const [{ data: future }, { data: myVotes }] = await Promise.all([
      supabase.from("team_plan_options").select("plan_id").in("plan_id", planIds).gt("start_at", new Date().toISOString()),
      supabase.from("team_plan_votes").select("plan_id").eq("user_id", userId).in("plan_id", planIds),
    ]);
    const live = new Set((future ?? []).map((o) => o.plan_id));
    const voted = new Set((myVotes ?? []).map((v) => v.plan_id));
    for (const p of openPlans ?? []) if (live.has(p.id) && !voted.has(p.id)) plans.set(p.team_id, (plans.get(p.team_id) ?? 0) + 1);
  }
  return { games, plans };
}

/** Loads the team and the caller's accepted membership, or sends the error. */
async function loadTeamAsMember(req: Request, res: Response) {
  const { data: team, error } = await supabase.from("teams").select("id, name, sport, captain_id").eq("id", req.params.id).maybeSingle();
  if (error) {
    res.status(500).json({ error: "Could not load team." });
    return null;
  }
  if (!team) {
    res.status(404).json({ error: "Team not found." });
    return null;
  }
  const { data: me } = await supabase.from("team_members").select("role, status, can_organize").eq("team_id", team.id).eq("user_id", req.user!.id).maybeSingle();
  if (!me || me.status !== "accepted") {
    res.status(403).json({ error: "Join the team to see this." });
    return null;
  }
  return { team, canOrganize: me.role === "captain" || Boolean(me.can_organize) };
}

const GAME_SELECT = "id, kind, phase, start_at, end_at, is_open, format, home_team_id, away_team_id, venue:venues(id, name, location, sport, photos), home_team:teams!match_sessions_home_team_id_fkey(id, name), away_team:teams!match_sessions_away_team_id_fkey(id, name)";

/** The team's games, newest first within upcoming/past: who's in, out and still to answer on the team's side, and the caller's own answer. */
export async function listTeamGames(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const { data: sessions, error } = await supabase
    .from("match_sessions")
    .select(GAME_SELECT)
    .or(`home_team_id.eq.${ctx.team.id},away_team_id.eq.${ctx.team.id}`)
    .gte("end_at", since)
    .order("start_at", { ascending: true });
  if (error) return res.status(500).json({ error: "Could not load the team's games." });

  const ids = (sessions ?? []).map((s) => s.id);
  const { data: parts } = ids.length
    ? await supabase.from("session_participants").select("session_id, side, user_id, status, paid").in("session_id", ids)
    : { data: [] as any[] };

  const games = (sessions ?? []).map((s: any) => {
    const side = s.home_team_id === ctx.team.id ? "home" : "away";
    const mine = (parts ?? []).filter((p) => p.session_id === s.id && p.side === side && p.user_id);
    const me = (parts ?? []).find((p) => p.session_id === s.id && p.user_id === req.user!.id);
    return {
      session: s,
      side,
      counts: {
        in: mine.filter((p) => p.status === "accepted").length,
        out: mine.filter((p) => p.status === "declined").length,
        waiting: mine.filter((p) => p.status === "invited").length,
        paid: mine.filter((p) => p.paid).length,
      },
      my_status: me ? me.status : null,
      my_paid: Boolean(me?.paid),
    };
  });
  res.status(200).json({ games });
}

/** Open plans (and recent booked or called-off ones), each option with every member's answer. */
export async function listTeamPlans(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  const { data: plans, error } = await supabase
    .from("team_plans")
    .select("*, creator:users!team_plans_created_by_fkey(name)")
    .eq("team_id", ctx.team.id)
    .gte("created_at", new Date(Date.now() - 21 * 24 * 3600 * 1000).toISOString())
    .order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: "Could not load plans." });

  const planIds = (plans ?? []).map((p) => p.id);
  const [{ data: options }, { data: votes }, { data: members }] = await Promise.all([
    planIds.length
      ? supabase.from("team_plan_options").select("*, venue:venues(id, name, location, sport, photos, price_peak)").in("plan_id", planIds).order("position", { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
    planIds.length ? supabase.from("team_plan_votes").select("option_id, user_id, answer").in("plan_id", planIds) : Promise.resolve({ data: [] as any[] }),
    supabase.from("team_members").select("user_id, user:users!team_members_user_id_fkey(name)").eq("team_id", ctx.team.id).eq("status", "accepted"),
  ]);
  const nameOf = new Map((members ?? []).map((m: any) => [m.user_id, m.user?.name ?? "Player"]));
  const person = (id: string) => ({ user_id: id, name: nameOf.get(id) });

  res.status(200).json({
    can_organize: ctx.canOrganize,
    member_count: (members ?? []).length,
    plans: (plans ?? []).map((p: any) => ({
      ...p,
      options: (options ?? [])
        .filter((o: any) => o.plan_id === p.id)
        .map((o: any) => {
          const ov = (votes ?? []).filter((v) => v.option_id === o.id && nameOf.has(v.user_id));
          const answered = new Set(ov.map((v) => v.user_id));
          return {
            ...o,
            in: ov.filter((v) => v.answer === "in").map((v) => person(v.user_id)),
            out: ov.filter((v) => v.answer === "out").map((v) => person(v.user_id)),
            no_answer: [...nameOf.keys()].filter((id) => !answered.has(id)).map(person),
            my_answer: ov.find((v) => v.user_id === req.user!.id)?.answer ?? null,
          };
        }),
    })),
  });
}

/** An organiser proposes one to three options (venue + time). Everyone on the team is asked which ones work. */
export async function createTeamPlan(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  if (!ctx.canOrganize) return res.status(403).json({ error: "Only the captain and organisers can plan games." });

  const { options, kind, note } = req.body ?? {};
  if (!Array.isArray(options) || options.length < 1 || options.length > 3) return res.status(400).json({ error: "Give one to three options." });

  const parsed: { venue_id: string; start: Date; end: Date }[] = [];
  for (const o of options) {
    if (!o || typeof o.venue_id !== "string" || typeof o.start_at !== "string" || typeof o.end_at !== "string") return res.status(400).json({ error: "Each option needs a venue and a time." });
    const start = new Date(o.start_at);
    const end = new Date(o.end_at);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return res.status(400).json({ error: "One of the times doesn't work." });
    if (start.getTime() < Date.now()) return res.status(400).json({ error: "One of the times has already started." });
    parsed.push({ venue_id: o.venue_id, start, end });
  }
  const venueIds = [...new Set(parsed.map((o) => o.venue_id))];
  const { data: venues } = await supabase.from("venues").select("id, name, status").in("id", venueIds);
  if ((venues ?? []).filter((v) => v.status === "verified").length !== venueIds.length) return res.status(404).json({ error: "Venue not found." });
  const venueName = new Map((venues ?? []).map((v) => [v.id, v.name]));

  const { data: plan, error } = await supabase
    .from("team_plans")
    .insert({ team_id: ctx.team.id, created_by: req.user!.id, kind: kind === "versus" ? "versus" : "team", note: typeof note === "string" && note.trim() ? note.trim().slice(0, 200) : null })
    .select("*")
    .single();
  if (error) return res.status(500).json({ error: "Could not save the plan." });

  const { data: rows, error: optError } = await supabase
    .from("team_plan_options")
    .insert(parsed.map((o, i) => ({ plan_id: plan.id, venue_id: o.venue_id, start_at: o.start.toISOString(), end_at: o.end.toISOString(), position: i })))
    .select("id");
  if (optError) {
    await supabase.from("team_plans").delete().eq("id", plan.id);
    return res.status(500).json({ error: "Could not save the plan." });
  }

  // The organiser is in for every option they offered.
  await supabase.from("team_plan_votes").insert((rows ?? []).map((r) => ({ plan_id: plan.id, option_id: r.id, user_id: req.user!.id, answer: "in" })));

  const first = parsed[0];
  const title =
    parsed.length === 1
      ? `${ctx.team.name} · ${kenyaWhen(first.start.toISOString())} at ${venueName.get(first.venue_id)}?`
      : `${ctx.team.name} · ${parsed.length} options for a game. Which work for you?`;
  const { data: members } = await supabase.from("team_members").select("user_id").eq("team_id", ctx.team.id).eq("status", "accepted").neq("user_id", req.user!.id);
  for (const m of members ?? []) {
    await notify({ userId: m.user_id, type: "team_invite", title, body: `${req.user!.name} is planning a game. Tap In or Out.`, link: `/player/teams/${ctx.team.id}/games` });
  }
  res.status(201).json({ plan });
}

async function loadOpenOption(teamId: string, planId: string, optionId: string): Promise<{ error: string; status: number } | { plan: any; option: any }> {
  const { data: plan } = await supabase.from("team_plans").select("*").eq("id", planId).eq("team_id", teamId).maybeSingle();
  if (!plan) return { error: "Plan not found.", status: 404 };
  if (plan.status !== "open") return { error: "This plan has already been booked or called off.", status: 400 };
  const { data: option } = await supabase.from("team_plan_options").select("*").eq("id", optionId).eq("plan_id", plan.id).maybeSingle();
  if (!option) return { error: "Option not found.", status: 404 };
  return { plan, option };
}

/** A member answers In or Out on one option (and can change their mind) while the plan is open. */
export async function voteTeamPlan(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  const { answer } = req.body ?? {};
  if (answer !== "in" && answer !== "out") return res.status(400).json({ error: "answer must be 'in' or 'out'." });
  const found = await loadOpenOption(ctx.team.id, req.params.planId, req.params.optionId);
  if ("error" in found) return res.status(found.status).json({ error: found.error });
  if (new Date(found.option.start_at).getTime() < Date.now()) return res.status(400).json({ error: "That time has passed." });

  const { error } = await supabase
    .from("team_plan_votes")
    .upsert({ plan_id: found.plan.id, option_id: found.option.id, user_id: req.user!.id, answer, updated_at: new Date().toISOString() }, { onConflict: "option_id,user_id" });
  if (error) return res.status(500).json({ error: "Could not save your answer." });
  res.status(200).json({ ok: true });
}

/** An organiser books one option, inviting exactly the members who said In to it. */
export async function bookTeamPlan(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  if (!ctx.canOrganize) return res.status(403).json({ error: "Only the captain and organisers can book." });
  const found = await loadOpenOption(ctx.team.id, req.params.planId, req.params.optionId);
  if ("error" in found) return res.status(found.status).json({ error: found.error });
  const { plan, option } = found;

  const { data: votes } = await supabase.from("team_plan_votes").select("user_id").eq("option_id", option.id).eq("answer", "in");
  const result = await startSession({
    venueId: option.venue_id,
    startAt: option.start_at,
    endAt: option.end_at,
    organizer: { id: req.user!.id, name: req.user!.name },
    kind: plan.kind,
    isOpen: req.body?.is_open === true,
    format: null,
    teamId: ctx.team.id,
    onlyUserIds: (votes ?? []).map((v) => v.user_id),
  });
  if ("error" in result) return res.status(result.status).json({ error: result.error });

  await supabase.from("team_plans").update({ status: "booked", session_id: result.session.id, booked_option_id: option.id }).eq("id", plan.id);
  res.status(201).json({ session: result.session });
}

/** An organiser calls the plan off. Nobody has paid anything, so nothing to refund. */
export async function cancelTeamPlan(req: Request, res: Response) {
  const ctx = await loadTeamAsMember(req, res);
  if (!ctx) return;
  if (!ctx.canOrganize) return res.status(403).json({ error: "Only the captain and organisers can cancel a plan." });
  const { error } = await supabase.from("team_plans").update({ status: "cancelled" }).eq("id", req.params.planId).eq("team_id", ctx.team.id).eq("status", "open");
  if (error) return res.status(500).json({ error: "Could not cancel the plan." });
  res.status(200).json({ ok: true });
}
