import { apiFetch } from '@kicko/shared';

// Google Maps, always through our backend (/api/places/*): the key never
// reaches the browser. See backend/src/services/places.service.ts.

export type PlaceSuggestion = { place_id: string; name: string; secondary: string };
export type PlaceDetails = { place_id: string; address: string; area: string; lat: number; lng: number };
/** A picked place: the suggestion's name plus where it is. */
export type PickedPlace = PlaceDetails & { name: string };

export const placesApi = {
  autocomplete: (q: string, session: string, kind: 'venue' | 'area' = 'venue') =>
    apiFetch<{ suggestions: PlaceSuggestion[] }>(`/api/places/autocomplete?q=${encodeURIComponent(q)}&session=${session}&kind=${kind}`),
  details: (placeId: string, session: string) => apiFetch<{ place: PlaceDetails }>(`/api/places/details/${encodeURIComponent(placeId)}?session=${session}`),
};

/** One per search, from first letter to pick: Google then bills the whole search once. */
export function newPlacesSession(): string {
  return crypto.randomUUID();
}

type Located = { id?: string; name: string; location: string; lat?: number | null; lng?: number | null; place_id?: string | null };

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

/** The venue's map picture, served (and cached) by our backend. Null when the venue has no map point yet. */
export function venueMapUrl(v: Located & { id: string }): string | null {
  if (v.lat == null || v.lng == null) return null;
  return `${API_URL}/api/public/venues/${v.id}/map.png?v=${v.lat.toFixed(6)},${v.lng.toFixed(6)}`;
}

/** Google Maps directions. Needs no key. Falls back to a name search for venues without a map point. */
export function directionsUrl(v: Located): string {
  if (v.lat != null && v.lng != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}${v.place_id ? `&destination_place_id=${encodeURIComponent(v.place_id)}` : ''}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.name}, ${v.location}`)}`;
}

/** Straight-line distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function distanceLabel(km: number): string {
  return km < 1 ? `${Math.max(100, Math.round((km * 1000) / 100) * 100)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}
