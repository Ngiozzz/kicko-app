import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { autocomplete, coordsFromMapsUrl, details, inKenya, isPlaceId, PlacesUnavailable, resolveMapsLink, reverseGeocode, staticMap } from "../services/places.service.js";

// The website's only way to Google Maps (see places.service.ts). No login:
// the "Send to the owner" card and "near me" work for visitors too. Rate
// limited per IP (placesLimiter) and capped per day.

const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;

/** Signed in (optionalAuth) or a visitor known only by IP: each gets its own daily share. */
const requester = (req: Request) => ({ userId: req.user?.id ?? null, ip: req.ip });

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
    res.status(200).json({ suggestions: await autocomplete(q, session, kind, requester(req)) });
  } catch (err) {
    fail(res, err);
  }
}

/** GET /api/places/details/:placeId?session= */
export async function placeDetails(req: Request, res: Response) {
  if (!isPlaceId(req.params.placeId)) return res.status(400).json({ error: "Unknown place." });
  const session = typeof req.query.session === "string" && SESSION_RE.test(req.query.session) ? req.query.session : undefined;
  try {
    res.status(200).json({ place: await details(req.params.placeId, session, requester(req)) });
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

const PIN_ROLES = new Set(["owner", "admin", "ceo"]);

function readCoords(v: { lat?: unknown; lng?: unknown }) {
  const lat = Number(v.lat);
  const lng = Number(v.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/**
 * POST /api/places/pin (owners). Pins a venue from where the owner is
 * standing ({ lat, lng } from their phone) or from what they pasted
 * ({ text }: "-1.29, 36.78" or a Google Maps link). Returns the point plus
 * its area name, so the form can fill in "Area shown to players". Works for
 * places Google has no listing for: the point is all that's needed.
 */
export async function pinLocation(req: Request, res: Response) {
  if (!PIN_ROLES.has(req.user!.role)) return res.status(403).json({ error: "Only venue owners can pin a venue." });

  let point = readCoords(req.body ?? {});
  if (!point && typeof req.body?.text === "string") {
    const text = req.body.text.trim().slice(0, 2000);
    const plain = text.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if (plain) point = readCoords({ lat: plain[1], lng: plain[2] });
    else if (/^https?:\/\//i.test(text)) {
      point = coordsFromMapsUrl(text);
      if (!point) {
        try {
          point = await resolveMapsLink(text);
        } catch {
          point = null;
        }
      }
    }
    if (!point) {
      return res.status(400).json({ error: "We couldn’t find a location in that. Paste coordinates like -1.2921, 36.7856 or a Google Maps link." });
    }
  }
  if (!point) return res.status(400).json({ error: "Send a location." });
  if (!inKenya(point.lat, point.lng)) {
    return res.status(400).json({ error: "That point isn’t in Kenya. If you pasted coordinates, check they’re the right way round (latitude first)." });
  }

  try {
    const { area, address } = await reverseGeocode(point.lat, point.lng);
    res.status(200).json({ pin: { ...point, area, address } });
  } catch (err) {
    // The point is still good without a name: the owner types the area.
    if (!(err instanceof PlacesUnavailable)) console.error("[places] reverse", err);
    res.status(200).json({ pin: { ...point, area: "", address: "" } });
  }
}

/** GET /api/places/preview.png?lat=&lng= (owners). The map with the pin, so an owner can check it before saving. */
export async function pinPreview(req: Request, res: Response) {
  if (!PIN_ROLES.has(req.user!.role)) return res.status(403).end();
  const point = readCoords(req.query as any);
  if (!point || !inKenya(point.lat, point.lng)) return res.status(400).end();
  try {
    const png = await staticMap(point.lat, point.lng);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.status(200).send(png);
  } catch (err) {
    if (!(err instanceof PlacesUnavailable)) console.error("[places] preview", err);
    res.status(503).end();
  }
}
