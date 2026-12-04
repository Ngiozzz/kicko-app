import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { autocomplete, details, isPlaceId, PlacesUnavailable, staticMap } from "../services/places.service.js";

// The website's only way to Google Maps (see places.service.ts). No login:
// the "Send to the owner" card and "near me" work for visitors too. Rate
// limited per IP (placesLimiter) and capped per day.

const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;

function fail(res: Response, err: unknown) {
  // 503 + fallback tells the website to switch to a plain text box.
  if (err instanceof PlacesUnavailable) return res.status(503).json({ error: err.message, fallback: true });
  console.error("[places]", err);
  return res.status(502).json({ error: "Place search isn't working right now.", fallback: true });
}

/** GET /api/places/autocomplete?q=&session=&kind=venue|area */
export async function placesAutocomplete(req: Request, res: Response) {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  if (q.length < 3) return res.status(200).json({ suggestions: [] });
  const session = typeof req.query.session === "string" && SESSION_RE.test(req.query.session) ? req.query.session : undefined;
  const kind = req.query.kind === "area" ? "area" : "venue";
  try {
    res.status(200).json({ suggestions: await autocomplete(q, session, kind) });
  } catch (err) {
    fail(res, err);
  }
}

/** GET /api/places/details/:placeId?session= */
export async function placeDetails(req: Request, res: Response) {
  if (!isPlaceId(req.params.placeId)) return res.status(400).json({ error: "Unknown place." });
  const session = typeof req.query.session === "string" && SESSION_RE.test(req.query.session) ? req.query.session : undefined;
  try {
    res.status(200).json({ place: await details(req.params.placeId, session) });
  } catch (err) {
    fail(res, err);
  }
}

/**
 * GET /api/public/venues/:id/map.png. A picture of where a verified venue
 * is. Fetched from Google once, then served from memory; browsers keep it
 * for a week. The URL carries the coordinates (?v=lat,lng) so moving the
 * pin gives a new URL instead of a stale picture.
 */
export async function venueMap(req: Request, res: Response) {
  const { data: venue } = await supabase.from("venues").select("lat, lng, status").eq("id", req.params.id).maybeSingle();
  if (!venue || venue.status !== "verified" || venue.lat == null || venue.lng == null) return res.status(404).end();
  try {
    const png = await staticMap(venue.lat, venue.lng);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    res.status(200).send(png);
  } catch (err) {
    if (!(err instanceof PlacesUnavailable)) console.error("[places] map", err);
    res.status(503).end();
  }
}
