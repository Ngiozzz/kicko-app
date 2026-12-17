import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { kenyaDayRange } from "../services/dates.service.js";
import { linkInviteToVenue } from "./invites.controller.js";
import { NOT_DELETED, removeVenue } from "../services/removeVenue.service.js";
import { PUBLIC_VENUE_SELECT } from "./public.controller.js";
import { isPlaceId } from "../services/places.service.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { initiateStkPush, StkPushError, type StkPushResult } from "../services/stk.service.js";

const SPORTS = ["football", "basketball", "tennis", "padel", "volleyball"];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PAYOUT_TYPES = ["phone", "paybill", "till"];
const PHOTO_ASSIST_FEE = 500;
// What a signed-in player may see. Never `*`: venues also holds the M-Pesa
// number, till or paybill its owner is paid on.
const PLAYER_VENUE_SELECT = `${PUBLIC_VENUE_SELECT}, players_per_side`;

// Mirrors the admin venue-review page's own fmtTime (24h "HH:MM" -> "6:00 AM").
function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

/** The map fields of a venue body, for insert/update. Absent = left as they are on update. */
function placeFields(body: Record<string, any>) {
  const note = body.directions_note === undefined ? {} : { directions_note: typeof body.directions_note === "string" && body.directions_note.trim() ? body.directions_note.trim() : null };
  if (body.lat === undefined && body.lng === undefined && body.place_id === undefined && body.address === undefined) return note;
  return { ...note, place_id: body.place_id ?? null, address: body.address ?? null, lat: body.lat ?? null, lng: body.lng ?? null };
}

function validateVenueInput(body: Record<string, unknown>) {
  const errors: Record<string, string> = {};

  if (typeof body.name !== "string" || !body.name.trim()) errors.name = "Name is required.";
  if (typeof body.location !== "string" || !body.location.trim()) errors.location = "Location is required.";
  // Optional: where the venue is on the map, from the Google place search.
  if (body.lat != null || body.lng != null) {
    if (typeof body.lat !== "number" || typeof body.lng !== "number" || body.lat < -90 || body.lat > 90 || body.lng < -180 || body.lng > 180) {
      errors.location = "That map location isn't valid. Pick the venue again.";
    }
  }
  if (body.place_id != null && !isPlaceId(body.place_id)) errors.location = "That map location isn't valid. Pick the venue again.";
  if (body.address != null && (typeof body.address !== "string" || body.address.length > 300)) errors.location = "That address is too long.";
  if (body.directions_note != null && (typeof body.directions_note !== "string" || body.directions_note.length > 300)) {
    errors.directions_note = "Keep “How to find it” under 300 characters.";
  }
  if (typeof body.sport !== "string" || !SPORTS.includes(body.sport)) {
    errors.sport = `Sport must be one of: ${SPORTS.join(", ")}.`;
  }
  if (typeof body.price_peak !== "number" || body.price_peak <= 0) {
    errors.price_peak = "Peak rate must be a positive number.";
  }
  if (typeof body.price_off_peak !== "number" || body.price_off_peak <= 0) {
    errors.price_off_peak = "Off-peak rate must be a positive number.";
  }
  if (typeof body.opening_time !== "string" || !TIME_RE.test(body.opening_time)) {
    errors.opening_time = "Opening time must be a valid time (HH:MM).";
  }
  if (typeof body.closing_time !== "string" || !TIME_RE.test(body.closing_time)) {
    errors.closing_time = "Closing time must be a valid time (HH:MM).";
  }
  if (body.amenities !== undefined && !Array.isArray(body.amenities)) {
    errors.amenities = "Amenities must be a list of strings.";
  }
  if (body.photos !== undefined) {
    if (!Array.isArray(body.photos) || body.photos.some((p) => typeof p !== "string")) {
      errors.photos = "Photos must be a list of URLs.";
    } else if (body.photos.length > 5) {
      errors.photos = "You can add up to 5 photos.";
    }
  }

  // Payout details are optional at venue creation (an owner can add them
  // later) — but once a type is picked, a number is required, and vice
  // versa, matching the DB's own payout_number_required_with_type check.
  if (body.payout_type !== undefined && body.payout_type !== null) {
    if (typeof body.payout_type !== "string" || !PAYOUT_TYPES.includes(body.payout_type)) {
      errors.payout_type = `Payout type must be one of: ${PAYOUT_TYPES.join(", ")}.`;
    }
    if (typeof body.payout_number !== "string" || !body.payout_number.trim()) {
      errors.payout_number = "Enter the M-Pesa number, paybill, or till.";
    }
  } else if (typeof body.payout_number === "string" && body.payout_number.trim()) {
    errors.payout_type = "Pick a payout type for this number.";
  }

  // Football venues say their own format (5, 7, 11-a-side…); it sets how many
  // players a side of a shared game can hold there (sideSize.service.ts).
  if (body.players_per_side !== undefined && body.players_per_side !== null) {
    if (typeof body.players_per_side !== "number" || !Number.isInteger(body.players_per_side) || body.players_per_side < 2 || body.players_per_side > 15) {
      errors.players_per_side = "Players per side must be a whole number from 2 to 15.";
    }
  }

  return errors;
}

/** Lists verified venues for players to browse — any authenticated user. */
export async function listExploreVenues(req: Request, res: Response) {
  const { data, error } = await supabase
    .from("venues")
    .select(PLAYER_VENUE_SELECT)
    .eq("status", "verified")
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: "Could not load venues." });
  res.status(200).json({ venues: data });
}

/** Fetches a single verified venue for players — any authenticated user. */
export async function getExploreVenue(req: Request, res: Response) {
  const { data, error } = await supabase
    .from("venues")
    .select(PLAYER_VENUE_SELECT)
    .eq("id", req.params.id)
    .eq("status", "verified")
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not load venue." });
  if (!data) return res.status(404).json({ error: "Venue not found." });
  res.status(200).json({ venue: data });
}

/** Booked slots across every verified venue for a given date — powers the Explore "Date" filter (which venues have any open slot that day) without a round trip per venue. */
export async function listExploreAvailability(req: Request, res: Response) {
  const day = kenyaDayRange(req.query.date);
  if (!day) return res.status(400).json({ error: "date must be a real date, as YYYY-MM-DD." });

  const { data, error } = await supabase
    .from("bookings")
    .select("venue_id, start_at, end_at, venue:venues!inner(status)")
    .eq("venue.status", "verified")
    .in("status", ["pending_payment", "confirmed"])
    .gte("start_at", day.start)
    .lte("start_at", day.end);

  if (error) return res.status(500).json({ error: "Could not load availability." });
  res.status(200).json({ booked: (data ?? []).map((b) => ({ venue_id: b.venue_id, start_at: b.start_at, end_at: b.end_at })) });
}

/** Booked slot start times for a venue on a given date — any authenticated user, so the booking screen can grey out taken slots. */
export async function getExploreVenueAvailability(req: Request, res: Response) {
  const day = kenyaDayRange(req.query.date);
  if (!day) return res.status(400).json({ error: "date must be a real date, as YYYY-MM-DD." });

  const { data, error } = await supabase
    .from("bookings")
    .select("start_at, end_at")
    .eq("venue_id", req.params.id)
    .in("status", ["pending_payment", "confirmed"])
    .gte("start_at", day.start)
    .lte("start_at", day.end);

  if (error) return res.status(500).json({ error: "Could not load availability." });
  res.status(200).json({ booked: (data ?? []).map((b) => ({ start_at: b.start_at, end_at: b.end_at })) });
}

/** Lists the caller's own venues — owners only, scoped to owner_id. */
export async function listMyVenues(req: Request, res: Response) {
  if (req.user!.role !== "owner") {
    return res.status(403).json({ error: "Only venue owners can manage venues." });
  }

  const { data, error } = await supabase
    .from("venues")
    .select("*")
    .eq("owner_id", req.user!.id)
    .or(NOT_DELETED)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: "Could not load venues." });
  res.status(200).json({ venues: data });
}

/**
 * Fetches a single venue — must belong to the caller, or (read-only) be the
 * one venue a manager is assigned to. Includes a cheap booking-count/revenue
 * summary for the venue's own detail page.
 */
export async function getVenue(req: Request, res: Response) {
  const { role, id: userId, venue_id: managerVenueId } = req.user!;
  const isAssignedManager = role === "manager" && managerVenueId === req.params.id;
  if (role !== "owner" && !isAssignedManager) {
    return res.status(403).json({ error: "Only venue owners and their assigned manager can view this venue." });
  }

  let query = supabase.from("venues").select("*").eq("id", req.params.id).or(NOT_DELETED);
  if (role === "owner") query = query.eq("owner_id", userId);
  const { data, error } = await query.maybeSingle();

  if (error) return res.status(500).json({ error: "Could not load venue." });
  if (!data) return res.status(404).json({ error: "Venue not found." });

  const { data: bookings } = await supabase.from("bookings").select("subtotal, status, payment_status").eq("venue_id", data.id);
  const totalBookings = (bookings ?? []).filter((b) => b.status !== "cancelled").length;
  // Revenue = the venue's own cut (subtotal), not the service fee — matches
  // what actually gets paid out (see payouts.amount across the codebase).
  const totalRevenue = (bookings ?? []).filter((b) => b.payment_status === "paid").reduce((sum, b) => sum + Number(b.subtotal), 0);

  // Where the money goes is between the owner and Kicko.
  if (isAssignedManager) {
    delete data.payout_type;
    delete data.payout_number;
    delete data.payout_account_ref;
  }

  res.status(200).json({ venue: data, stats: { totalBookings, totalRevenue } });
}

/** Creates a venue owned by the caller. New venues start out pending review. */
export async function createVenue(req: Request, res: Response) {
  if (req.user!.role !== "owner") {
    return res.status(403).json({ error: "Only venue owners can create venues." });
  }

  const errors = validateVenueInput(req.body);
  if (Object.keys(errors).length > 0) return res.status(400).json({ errors });

  const { name, location, sport, price_peak, price_off_peak, opening_time, closing_time, amenities, photos, payout_type, payout_number, payout_account_ref, players_per_side } =
    req.body;

  const { data, error } = await supabase
    .from("venues")
    .insert({
      owner_id: req.user!.id,
      name,
      location,
      sport,
      price_peak,
      price_off_peak,
      opening_time,
      closing_time,
      amenities: amenities ?? [],
      photos: photos ?? [],
      status: "pending",
      payout_type: payout_type ?? null,
      payout_number: payout_number ?? null,
      payout_account_ref: payout_account_ref ?? null,
      ...(players_per_side !== undefined ? { players_per_side: players_per_side ?? null } : {}),
      ...placeFields(req.body),
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: "Could not create venue." });

  // Came in on a player's "Invite the owner" link: link it to this venue.
  await linkInviteToVenue(req.body.invite_code, data.id, data.place_id);

  const { data: admins } = await supabase.from("users").select("id, email").in("role", ["admin", "ceo"]);
  for (const admin of admins ?? []) {
    await notify({
      userId: admin.id,
      type: "venue_submitted",
      title: "New venue awaiting review",
      body: `${data.name} · ${data.location}`,
      link: `/admin-dashboard/venues/${data.id}`,
    });
    if (admin.email) {
      await sendTemplatedEmail("venue_submitted", admin.email, {
        venueName: data.name,
        ownerName: req.user!.name,
        ownerEmail: req.user!.email ?? "",
        ownerPhone: req.user!.phone ?? "",
        location: data.location,
        sport: data.sport,
        hoursLine: `${fmtTime(data.opening_time)} – ${fmtTime(data.closing_time)}`,
        pricingLine: `KES ${Number(data.price_peak).toLocaleString()} / ${Number(data.price_off_peak).toLocaleString()}`,
        submittedAt: new Date(data.created_at).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }),
        amenitiesText: (data.amenities as string[]).length > 0 ? (data.amenities as string[]).join(", ") : "None listed",
        photoCount: String((data.photos as string[]).length),
        photoUrl1: (data.photos as string[])[0] ?? "",
        photoUrl2: (data.photos as string[])[1] ?? "",
        photoUrl3: (data.photos as string[])[2] ?? "",
        reviewUrl: `${FRONTEND_URL}/admin-dashboard/venues/${data.id}`,
        manageNotificationsUrl: `${FRONTEND_URL}/admin-dashboard/settings`,
      });
    }
  }

  res.status(201).json({ venue: data });
}

/** Updates a venue — must belong to the caller. Status is not editable here. */
export async function updateVenue(req: Request, res: Response) {
  if (req.user!.role !== "owner") {
    return res.status(403).json({ error: "Only venue owners can manage venues." });
  }

  const errors = validateVenueInput(req.body);
  if (Object.keys(errors).length > 0) return res.status(400).json({ errors });

  const { name, location, sport, price_peak, price_off_peak, opening_time, closing_time, amenities, photos, payout_type, payout_number, payout_account_ref, players_per_side } =
    req.body;

  const { data, error } = await supabase
    .from("venues")
    .update({
      name,
      location,
      sport,
      price_peak,
      price_off_peak,
      opening_time,
      closing_time,
      amenities: amenities ?? [],
      photos: photos ?? [],
      payout_type: payout_type ?? null,
      payout_number: payout_number ?? null,
      payout_account_ref: payout_account_ref ?? null,
      ...(players_per_side !== undefined ? { players_per_side: players_per_side ?? null } : {}),
      ...placeFields(req.body),
    })
    .eq("id", req.params.id)
    .eq("owner_id", req.user!.id)
    .or(NOT_DELETED)
    .select()
    .maybeSingle();

  if (error) return res.status(500).json({ error: "Could not update venue." });
  if (!data) return res.status(404).json({ error: "Venue not found." });
  res.status(200).json({ venue: data });
}

/**
 * Starts a flat KES 500 STK push for an owner who wants admin to add photos
 * to their venue instead of uploading them directly (see VenuePhotoGallery
 * on the create/edit form). Same shape as every other paid action in this
 * backend: initiate STK, insert a pending payments row, let the client
 * confirm it (payments.controller.ts#confirmPayment flags the venue for
 * admin once it succeeds).
 */
export async function requestVenuePhotoAssist(req: Request, res: Response) {
  if (req.user!.role !== "owner") {
    return res.status(403).json({ error: "Only venue owners can request this." });
  }

  const { phone_number } = req.body;
  if (typeof phone_number !== "string" || !phone_number.trim()) {
    return res.status(400).json({ error: "phone_number is required." });
  }

  const { data: venue, error: venueError } = await supabase
    .from("venues")
    .select("id, name")
    .eq("id", req.params.id)
    .eq("owner_id", req.user!.id)
    .or(NOT_DELETED)
    .maybeSingle();
  if (venueError) return res.status(500).json({ error: "Could not load this venue." });
  if (!venue) return res.status(404).json({ error: "Venue not found." });

  let stk: StkPushResult;
  try {
    stk = await initiateStkPush({ phoneNumber: phone_number, amount: PHOTO_ASSIST_FEE, accountReference: venue.id, email: req.user!.email, payerId: req.user!.id });
  } catch (err) {
    if (err instanceof StkPushError) return res.status(400).json({ error: err.message });
    console.error("initiateStkPush failed:", err);
    return res.status(502).json({ error: "Could not start M-Pesa payment. Try again." });
  }
  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .insert({
      venue_id: venue.id,
      payer_id: req.user!.id,
      purpose: "venue_photo_assist",
      amount: PHOTO_ASSIST_FEE,
      phone_number: phone_number.trim(),
      provider: stk.provider,

      provider_reference: stk.providerReference,
      status: "pending",
    })
    .select()
    .single();
  if (paymentError) return res.status(500).json({ error: "Could not start payment." });

  res.status(201).json({ payment });
}

/** Takes a venue off Kicko — must belong to the caller. See removeVenue.service.ts for what's kept. */
export async function deleteVenue(req: Request, res: Response) {
  if (req.user!.role !== "owner") {
    return res.status(403).json({ error: "Only venue owners can manage venues." });
  }

  const { status, error } = await removeVenue(req.params.id, req.user!.id);
  if (error) return res.status(status).json({ error });
  res.status(204).send();
}
