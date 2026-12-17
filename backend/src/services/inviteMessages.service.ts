import { supabase } from "../config/supabase.js";

// Invite texts cost Kicko money and land on someone's phone before they've
// agreed to anything, so they're rationed. The invite itself always shows up
// in the app. Every invite is already logged as a notification, so that's
// what gets counted, and a restart doesn't reset it.

const DAY = 24 * 60 * 60_000;
/** Texts and emails one person can get from invites in a day, whoever sends them. */
const MAX_PER_PERSON_PER_DAY = 3;
/** Times one team can invite the same person in a day (after they declined or were removed). */
const MAX_SAME_TEAM_PER_DAY = 3;

type InviteRow = { type: string; title: string; link: string | null; created_at: string };

/** Invites that can send a text: team and split. Game invites share the team_invite type but never do. */
async function recentInvites(userId: string): Promise<InviteRow[] | null> {
  const { data, error } = await supabase
    .from("notifications")
    .select("type, title, link, created_at")
    .eq("user_id", userId)
    .in("type", ["team_invite", "split_booking_invite"])
    .gte("created_at", new Date(Date.now() - 7 * DAY).toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return null;
  return ((data ?? []) as InviteRow[]).filter((n) => n.type === "split_booking_invite" || (n.link?.startsWith("/player/teams/") && n.title.includes(" invited you to join ")));
}

const today = (n: InviteRow) => Date.now() - new Date(n.created_at).getTime() < DAY;

/** True once a team has invited this person as often as it may today. */
export async function teamInvitedTooOften(userId: string, teamId: string): Promise<boolean> {
  const rows = await recentInvites(userId);
  return (rows ?? []).filter((n) => today(n) && n.link === `/player/teams/${teamId}`).length >= MAX_SAME_TEAM_PER_DAY;
}

/**
 * Whether this invite may also go out as a text and email. Call it after
 * notify(), so the invite counts itself and two at once can't both slip by.
 * The same team or booking only texts a person once a week.
 */
export async function mayMessageInvite(userId: string, link: string): Promise<boolean> {
  const rows = await recentInvites(userId);
  if (!rows) return false;
  return rows.filter(today).length <= MAX_PER_PERSON_PER_DAY && rows.filter((n) => n.link === link).length <= 1;
}

/** A name someone chose, made safe to send under Kicko's name: short, and no dots or slashes to make a link with. */
export function messageName(name: string | null | undefined, fallback: string): string {
  const clean = String(name ?? "").replace(/[^\p{L}\p{M}\p{N} '&-]/gu, " ").replace(/\s+/g, " ").trim();
  return [...clean].slice(0, 30).join("").trim() || fallback;
}
