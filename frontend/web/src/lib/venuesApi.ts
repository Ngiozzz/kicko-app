import { apiFetch } from '@kicko/shared';
import { Payment, PaymentPending } from './bookingsApi';

export type VenueStatus = 'pending' | 'verified' | 'suspended';
export type PayoutType = 'phone' | 'paybill' | 'till';

export type Venue = {
  id: string;
  owner_id: string;
  name: string;
  location: string;
  sport: string;
  price_peak: number;
  price_off_peak: number;
  opening_time: string;
  closing_time: string;
  amenities: string[];
  status: VenueStatus;
  photos: string[];
  // Set once an owner pays the KES 500 photo-assist fee, cleared once admin
  // adds the photos — see venuePhotoAssistApi below.
  photo_assist_requested_at: string | null;
  created_at: string;
  updated_at: string;
  // Denormalized on the venues row itself (see reviews.controller.ts) so
  // showing it on a list of venues never needs a per-venue reviews query.
  avg_rating: number;
  review_count: number;
  // Where it is on the map (Google place search). Null for venues not pinned yet.
  place_id: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  // "How to find it": the owner's directions for the last stretch.
  directions_note: string | null;
  // Mobile-money only for now — see backend/src/services/b2c.service.ts.
  payout_type: PayoutType | null;
  payout_number: string | null;
  payout_account_ref: string | null;
  // Football venues: 5, 7, 8-a-side… (keeper included). Sets the side size of shared games here.
  players_per_side?: number | null;
};

export type VenueInput = {
  name: string;
  location: string;
  sport: string;
  price_peak: number;
  price_off_peak: number;
  opening_time: string;
  closing_time: string;
  amenities: string[];
  photos: string[];
  payout_type: PayoutType | null;
  payout_number: string | null;
  payout_account_ref: string | null;
  // Football venues: 5, 7, 8-a-side… (keeper included). Sets the side size of shared games here.
  players_per_side?: number | null;
  // Where it is on the map (Google place search). Null = not pinned.
  place_id?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  directions_note?: string | null;
};

export type VenueStats = { totalBookings: number; totalRevenue: number };

// What /api/public/venues* actually returns — deliberately missing
// owner_id/payout_*/status, which the public backend endpoints never select
// (see backend/src/controllers/public.controller.ts). Kept as its own type
// instead of reusing Venue so the frontend can't accidentally assume a
// public venue has fields it doesn't.
export type PublicVenue = Omit<
  Venue,
  'owner_id' | 'payout_type' | 'payout_number' | 'payout_account_ref' | 'players_per_side' | 'status' | 'updated_at' | 'photo_assist_requested_at'
>;

// What signed-in players get: the public details plus the side size.
export type PlayerVenue = PublicVenue & Pick<Venue, 'players_per_side'>;

// Owner-initiated: pay a flat KES 500 for admin to add photos to a venue
// instead of uploading them directly (see VenuePhotoGallery on the owner
// form). Same request/confirm shape as every other STK-backed payment.
export const venuePhotoAssistApi = {
  request: (venueId: string, phone_number: string) =>
    apiFetch<{ payment: Payment }>(`/api/venues/${venueId}/photo-assist`, { method: 'POST', body: JSON.stringify({ phone_number }) }),
  confirm: (paymentId: string) => apiFetch<{ venue: Venue } | PaymentPending>(`/api/payments/${paymentId}/confirm`, { method: 'POST' }),
};

export const venuesApi = {
  list: () => apiFetch<{ venues: Venue[] }>('/api/venues'),
  // For a manager the payout fields are left out.
  get: (id: string) => apiFetch<{ venue: Venue; stats: VenueStats }>(`/api/venues/${id}`),
  create: (input: VenueInput & { invite_code?: string }) =>
    apiFetch<{ venue: Venue }>('/api/venues', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: VenueInput) =>
    apiFetch<{ venue: Venue }>(`/api/venues/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  remove: (id: string) => apiFetch<null>(`/api/venues/${id}`, { method: 'DELETE' }),
};

export type BookedSlot = { start_at: string; end_at: string };
export type VenueBookedSlot = BookedSlot & { venue_id: string };

// Player-facing venue browsing, scoped to status='verified'.
export const exploreApi = {
  list: () => apiFetch<{ venues: PlayerVenue[] }>('/api/venues/explore'),
  get: (id: string) => apiFetch<{ venue: PlayerVenue }>(`/api/venues/explore/${id}`),
  availability: (id: string, date: string) =>
    apiFetch<{ booked: BookedSlot[] }>(`/api/venues/explore/${id}/availability?date=${date}`),
  availabilityForDate: (date: string) =>
    apiFetch<{ booked: VenueBookedSlot[] }>(`/api/venues/explore-availability?date=${date}`),
};

// Logged-out venue browsing (see backend/src/routes/public.routes.ts) — no
// Authorization header required; apiFetch already omits it when there's no
// Supabase session, so this needs no client-side auth handling of its own.
export const publicVenuesApi = {
  list: () => apiFetch<{ venues: PublicVenue[] }>('/api/public/venues'),
  get: (id: string) => apiFetch<{ venue: PublicVenue }>(`/api/public/venues/${id}`),
  availability: (id: string, date: string) =>
    apiFetch<{ booked: BookedSlot[] }>(`/api/public/venues/${id}/availability?date=${date}`),
  availabilityForDate: (date: string) =>
    apiFetch<{ booked: VenueBookedSlot[] }>(`/api/public/venues-availability?date=${date}`),
};
