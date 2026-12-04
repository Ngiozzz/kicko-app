import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { isPlaceId } from "../services/places.service.js";

// "Invite the owner" (see the venue_invites migration). A player invites a
// venue that isn't on Kicko yet; the owner lands on /?for=owners&invite=<code>;
// listing the venue from there links the invite. Once the venue is verified,
// the player gets KES 1,000 off their first game there, paid by Kicko,
// but only on a game they organize. They are never told about it up front:
// they see it as a message while organizing that game, plus an email.

export const INVITE_DISCOUNT_KES = 1000;

type InviteStatus = "sent" | "signed_up" | "live" | "used";

const INVITE_SELECT = "id, code, venue_name, area, place_id, venue_id, discount_kes, redeemed_booking_id, created_at, linked_at, venue:venues(id, name, status)";

function statusOf(row: { venue_id: string | null; redeemed_booking_id: string | null; venue: { status: string } | null }): InviteStatus {
  if (row.redeemed_booking_id) return "used";
  if (!row.venue_id || !row.venue) return "sent";
  return row.venue.status === "verified" ? "live" : "signed_up";
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t.length === 0 ? null : t.slice(0, max);
}

/**
 * Player invites a venue's owner. The app makes the code itself (10 hex
 * characters) and shares the message straight away: phones only open the
 * share sheet right after a tap, with no waiting on the server first. So
 * this records an invite whose link is already on its way. Every share is
 * its own row; a retry with the same code returns the row already saved.
 */
export async function createInvite(req: Request, res: Response) {
  if (req.user!.role !== "player") return res.status(403).json({ error: "Only players can invite venue owners." });

  const venueName = cleanText(req.body?.venue_name, 120);
  const area = cleanText(req.body?.area, 120);
  const code = typeof req.body?.code === "string" && /^[a-f0-9]{10}$/.test(req.body.code) ? req.body.code : undefined;
  // The Google place the player picked, if they picked one (optional).
  const placeId = isPlaceId(req.body?.place_id) ? req.body.place_id : null;
  if (!venueName || venueName.length < 2) return res.status(400).json({ error: "Type the venue's name." });

  if (code) {
    const { data: existing } = await supabase.from("venue_invites").select(`${INVITE_SELECT}, inviter_id`).eq("code", code).maybeSingle();
    if (existing) {
      if ((existing as any).inviter_id !== req.user!.id) return res.status(409).json({ error: "That invite code is taken." });
      return res.status(200).json({ invite: { ...existing, status: statusOf(existing as any) } });
    }
  }

  const { data, error } = await supabase
    .from("venue_invites")
    .insert({ inviter_id: req.user!.id, venue_name: venueName, area, place_id: placeId, discount_kes: INVITE_DISCOUNT_KES, ...(code ? { code } : {}) })
    .select(INVITE_SELECT)
    .single();
  if (error || !data) return res.status(500).json({ error: "Could not create the invite." });
  res.status(201).json({ invite: { ...data, status: statusOf(data as any) } });
}

/** The player's own invites, newest first, with where each one has got to. */
export async function listMyInvites(req: Request, res: Response) {
  const { data, error } = await supabase
    .from("venue_invites")
    .select(INVITE_SELECT)
    .eq("inviter_id", req.user!.id)
    .order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: "Could not load your invites." });
  res.status(200).json({ invites: (data ?? []).map((r) => ({ ...r, status: statusOf(r as any) })) });
}

/** No login: what the owner's landing page needs to say "<Player> invited you". First name only. */
export async function getPublicInvite(req: Request, res: Response) {
  const code = String(req.params.code ?? "");
  if (!/^[a-f0-9]{6,20}$/.test(code)) return res.status(404).json({ error: "Invite not found." });

  const { data, error } = await supabase
    .from("venue_invites")
    .select("venue_name, area, inviter:users!inviter_id(name)")
    .eq("code", code)
    .maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load the invite." });
  if (!data) return res.status(404).json({ error: "Invite not found." });

  const fullName = ((data as any).inviter?.name ?? "").trim();
  res.status(200).json({
    invite: { venue_name: data.venue_name, area: data.area, inviter_first_name: fullName ? fullName.split(/\s+/)[0] : null },
  });
}

/**
 * Called when an owner lists a venue: links the invite they came in on (if
 * any), plus every other open invite for the same Google place, so each
 * player who invited it gets the discount. Never fails the venue creation.
 */
export async function linkInviteToVenue(code: unknown, venueId: string, placeId?: string | null): Promise<void> {
  const linked = { venue_id: venueId, linked_at: new Date().toISOString() };
  if (typeof code === "string" && /^[a-f0-9]{6,20}$/.test(code)) {
    await supabase.from("venue_invites").update(linked).eq("code", code).is("venue_id", null);
  }
  if (placeId && isPlaceId(placeId)) {
    await supabase.from("venue_invites").update(linked).eq("place_id", placeId).is("venue_id", null);
  }
}
