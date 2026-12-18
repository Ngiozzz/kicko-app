import { supabase } from "../config/supabase.js";

// Google Maps Platform, server-side only (decided 2026-12-04): the key in
// GOOGLE_MAPS_API_KEY never reaches the browser. Every call to Google goes
// through `guard`, which counts it in google_api_usage and refuses once the
// day's cap is passed, so a bug or an abuser can't run up the bill. On top
// of that the routes have per-IP rate limits (places.routes.ts).
//
// APIs used: Places API (New) autocomplete + place details, Maps Static
// API, Geocoding API (reverse: a venue's pin -> its area name).

const KEY = process.env.GOOGLE_MAPS_API_KEY ?? "";
// Per API, per day (Kenya time). Plenty for Kicko today; raise via env.
const DAILY_CAP = Number(process.env.GOOGLE_DAILY_CAP ?? 2000);

// Visitors without an account may use only part of the day's cap, so they
// can never switch place search off for signed-in owners and players.
const VISITOR_SHARE = Number(process.env.GOOGLE_VISITOR_SHARE ?? 0.5);
// Each requester's own daily share, per API. Visitors are counted by IP,
// which mobile networks share between many people, hence the higher number.
const PER_ACCOUNT_DAILY = Number(process.env.GOOGLE_PER_ACCOUNT_DAILY ?? 300);
const PER_VISITOR_IP_DAILY = Number(process.env.GOOGLE_PER_VISITOR_IP_DAILY ?? 200);

type Api = "autocomplete" | "details" | "staticmap" | "geocode";

export class PlacesUnavailable extends Error {}
/** This requester used their own share for today; others are unaffected. */
export class PlacesQuotaUsed extends PlacesUnavailable {}

/** Who is asking, for place searches anyone can make. */
export type Requester = { userId?: string | null; ip?: string };

// In memory: resets if the server restarts, which only ever gives more.
let quotaDay = "";
const quotaUsed = new Map<string, number>();

const kenyaDay = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

function takeOwnShare(api: Api, who: Requester) {
  const today = kenyaDay();
  if (today !== quotaDay) {
    quotaDay = today;
    quotaUsed.clear();
  }
  const key = who.userId ? `${api}:user:${who.userId}` : `${api}:ip:${who.ip ?? "unknown"}`;
  const limit = who.userId ? PER_ACCOUNT_DAILY : PER_VISITOR_IP_DAILY;
  const used = quotaUsed.get(key) ?? 0;
  if (used >= limit) throw new PlacesQuotaUsed("You've used place search a lot today. Type the place instead.");
  quotaUsed.set(key, used + 1);
}

async function guard(api: Api, who?: Requester) {
  if (!KEY) throw new PlacesUnavailable("Google Maps is not set up.");
  // Checked before the shared counter, so a requester over their share uses none of it.
  if (who) takeOwnShare(api, who);
  // Visitors look before adding, so once their part is used up their
  // refused searches don't eat into what's kept for signed-in people.
  if (who && !who.userId) {
    const { data: row, error: readError } = await supabase.from("google_api_usage").select("calls").eq("day", kenyaDay()).eq("api", api).maybeSingle();
    if (readError) throw new PlacesUnavailable("Could not check today's Google usage.");
    if ((row?.calls ?? 0) >= DAILY_CAP * VISITOR_SHARE) throw new PlacesUnavailable("Place search is resting for today.");
  }
  const { data, error } = await supabase.rpc("bump_google_api_usage", { p_api: api });
  if (error) throw new PlacesUnavailable("Could not check today's Google usage.");
  if (typeof data === "number" && data > DAILY_CAP) {
    if (data === DAILY_CAP + 1) console.warn(`[places] daily cap of ${DAILY_CAP} reached for ${api}; falling back until tomorrow`);
    throw new PlacesUnavailable("Place search is resting for today.");
  }
  if (who && !who.userId && typeof data === "number" && data > DAILY_CAP * VISITOR_SHARE) {
    throw new PlacesUnavailable("Place search is resting for today.");
  }
}

export type PlaceSuggestion = { place_id: string; name: string; secondary: string };

/**
 * Suggestions as someone types. kind "venue" looks for any place (pitches,
 * courts, schools, clubs); kind "area" only for areas, for the "near me"
 * fallback when someone won't share their location. Kenya only.
 */
export async function autocomplete(input: string, sessionToken: string | undefined, kind: "venue" | "area", who: Requester): Promise<PlaceSuggestion[]> {
  await guard("autocomplete", who);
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
export async function details(placeId: string, sessionToken: string | undefined, who: Requester): Promise<PlaceDetails> {
  await guard("details", who);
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
  return { place_id: p.id, address: withoutPlusCode(p.formattedAddress ?? ""), area, lat: p.location?.latitude, lng: p.location?.longitude };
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

/**
 * The area name for a venue's pin ("Woodley, Nairobi"), for owners who
 * pinned it with their phone's location or a pasted link. Only ever called
 * for a venue's location, never a player's.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<{ area: string; address: string }> {
  await guard("geocode");
  const params = new URLSearchParams({ latlng: `${lat},${lng}`, key: KEY });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`);
  if (!res.ok) throw new Error(`Geocode ${res.status}`);
  const body = (await res.json()) as any;
  if (body.status !== "OK" && body.status !== "ZERO_RESULTS") throw new Error(`Geocode ${body.status}`);
  const results: any[] = body.results ?? [];
  const comp = (type: string) => {
    for (const r of results) {
      const c = (r.address_components ?? []).find((c: any) => (c.types ?? []).includes(type));
      if (c) return c.long_name as string;
    }
    return undefined;
  };
  const local = comp("sublocality_level_1") ?? comp("sublocality") ?? comp("neighborhood");
  const town = comp("locality") ?? comp("administrative_area_level_1");
  const area = [local, town].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
  // Skip plus-code-only results ("MPQQ+XH5, Nairobi") for the address if there's a street one.
  const street = results.find((r) => !(r.types ?? []).includes("plus_code"));
  return { area, address: withoutPlusCode((street ?? results[0])?.formatted_address ?? "") };
}

/** Kenya, roughly, with some margin: a pin outside this is almost certainly a mistake. */
export function inKenya(lat: number, lng: number): boolean {
  return lat > -5.5 && lat < 5.5 && lng > 33.5 && lng < 42.5;
}

/**
 * The point in a Google Maps link. Prefers the place's own pin (!3d..!4d..)
 * over the map's centre (@lat,lng), which can be off to one side.
 */
export function coordsFromMapsUrl(url: string): { lat: number; lng: number } | null {
  const num = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const sep = String.raw`,\+?\s*`;
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`[?&](?:q|query|ll|destination|center)=${num}${sep}${num}`),
    new RegExp(`/(?:search|place|dir)/${num}${sep}${num}`),
    new RegExp(`@${num},${num}`),
  ];
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // Malformed escapes: match on the raw text.
  }
  for (const re of patterns) {
    const m = decoded.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

const MAPS_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "www.google.com", "google.com", "maps.google.com", "www.google.co.ke", "google.co.ke", "maps.google.co.ke"]);

/**
 * Follows a Google Maps share link (maps.app.goo.gl/...) to the full URL
 * that has the coordinates in it. Only ever fetches Google Maps addresses,
 * checked at every redirect, so it can't be pointed at anything else.
 */
export async function resolveMapsLink(input: string): Promise<{ lat: number; lng: number } | null> {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:" || !MAPS_HOSTS.has(url.hostname)) return null;
    if (url.hostname === "goo.gl" && !url.pathname.startsWith("/maps")) return null;
    const direct = coordsFromMapsUrl(url.toString());
    if (direct) return direct;
    const res = await fetch(url, { redirect: "manual" });
    const next = res.headers.get("location");
    if (!next) return null;
    url = new URL(next, url);
  }
  return null;
}

/** Drops a leading Google plus code ("MPQQ+XH5 Ngong Racecourse, Nairobi" -> "Ngong Racecourse, Nairobi"): it means nothing to players. */
function withoutPlusCode(address: string): string {
  const stripped = address.replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}[\s,]*/i, "");
  return stripped || address;
}
