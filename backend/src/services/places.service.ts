import { supabase } from "../config/supabase.js";

// Google Maps Platform, server-side only (decided 2026-12-04): the key in
// GOOGLE_MAPS_API_KEY never reaches the browser. Every call to Google goes
// through `guard`, which counts it in google_api_usage and refuses once the
// day's cap is passed, so a bug or an abuser can't run up the bill. On top
// of that the routes have per-IP rate limits (places.routes.ts).
//
// APIs used: Places API (New) autocomplete + place details, Maps Static API.

const KEY = process.env.GOOGLE_MAPS_API_KEY ?? "";
// Per API, per day (Kenya time). Plenty for Kicko today; raise via env.
const DAILY_CAP = Number(process.env.GOOGLE_DAILY_CAP ?? 2000);

type Api = "autocomplete" | "details" | "staticmap";

export class PlacesUnavailable extends Error {}

async function guard(api: Api) {
  if (!KEY) throw new PlacesUnavailable("Google Maps is not set up.");
  const { data, error } = await supabase.rpc("bump_google_api_usage", { p_api: api });
  if (error) throw new PlacesUnavailable("Could not check today's Google usage.");
  if (typeof data === "number" && data > DAILY_CAP) {
    if (data === DAILY_CAP + 1) console.warn(`[places] daily cap of ${DAILY_CAP} reached for ${api}; falling back until tomorrow`);
    throw new PlacesUnavailable("Place search is resting for today.");
  }
}

export type PlaceSuggestion = { place_id: string; name: string; secondary: string };

/**
 * Suggestions as someone types. kind "venue" looks for any place (pitches,
 * courts, schools, clubs); kind "area" only for areas, for the "near me"
 * fallback when someone won't share their location. Kenya only.
 */
export async function autocomplete(input: string, sessionToken: string | undefined, kind: "venue" | "area"): Promise<PlaceSuggestion[]> {
  await guard("autocomplete");
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY },
    body: JSON.stringify({
      input,
      includedRegionCodes: ["ke"],
      ...(kind === "area" ? { includedPrimaryTypes: ["(regions)"] } : {}),
      ...(sessionToken ? { sessionToken } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Places autocomplete ${res.status}`);
  const body = (await res.json()) as any;
  return (body.suggestions ?? [])
    .map((s: any) => s.placePrediction)
    .filter(Boolean)
    .slice(0, 5)
    .map((p: any) => ({
      place_id: p.placeId,
      name: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: p.structuredFormat?.secondaryText?.text ?? "",
    }));
}

export type PlaceDetails = { place_id: string; address: string; area: string; lat: number; lng: number };

/**
 * Where a picked suggestion is. Passing the same session token as the
 * autocomplete calls makes Google bill the whole search as one session.
 * Only "Essentials" fields are asked for, the cheapest tier.
 */
export async function details(placeId: string, sessionToken: string | undefined): Promise<PlaceDetails> {
  await guard("details");
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${qs}`, {
    headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "id,formattedAddress,shortFormattedAddress,location,addressComponents" },
  });
  if (!res.ok) throw new Error(`Place details ${res.status}`);
  const p = (await res.json()) as any;
  const comp = (type: string) => (p.addressComponents ?? []).find((c: any) => (c.types ?? []).includes(type))?.longText as string | undefined;
  const local = comp("neighborhood") ?? comp("sublocality_level_1") ?? comp("sublocality");
  const town = comp("locality") ?? comp("administrative_area_level_1");
  const area = [local, town].filter((v, i, a) => v && a.indexOf(v) === i).join(", ") || p.shortFormattedAddress || p.formattedAddress || "";
  return { place_id: p.id, address: p.formattedAddress ?? "", area, lat: p.location?.latitude, lng: p.location?.longitude };
}

// Map pictures, kept in memory: a venue's map is fetched from Google once
// and then served from here (and from browsers' own cache, see the route).
const mapCache = new Map<string, Buffer>();
const MAP_CACHE_MAX = 500;

export async function staticMap(lat: number, lng: number): Promise<Buffer> {
  const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const hit = mapCache.get(key);
  if (hit) return hit;
  await guard("staticmap");
  const params = new URLSearchParams({
    center: key,
    zoom: "15",
    size: "640x320",
    scale: "2",
    markers: `color:0xC08A3E|${key}`,
    key: KEY,
  });
  const res = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params}`);
  if (!res.ok) throw new Error(`Static map ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (mapCache.size >= MAP_CACHE_MAX) mapCache.delete(mapCache.keys().next().value as string);
  mapCache.set(key, buf);
  return buf;
}

/** A Google place id as Google writes them; anything else is refused before calling Google. */
export function isPlaceId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(v);
}
