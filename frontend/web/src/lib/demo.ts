import { setApiInterceptor } from '@kicko/shared';
import type { Booking } from './bookingsApi';
import type { Venue } from './venuesApi';
import type { CheckInState, VenueCheckIn } from './checkinApi';
import type { Manager } from './managersApi';
import type { Notification } from './notificationsApi';
import type { Review } from './reviewsApi';

// Public owner demo: a visitor clicks "See the owner dashboard" on the
// landing page and gets the REAL /owner screens, fed from the sample data
// below instead of the backend. Nothing is saved: every write is refused
// with DEMO_WRITE_MESSAGE. The flag lives in sessionStorage (this tab
// only) and is cleared by leaving the demo, signing in, or going home.

const KEY = 'kicko_demo';
export const DEMO_WRITE_MESSAGE = 'This is a demo, so nothing is saved. List your venue to do this for real.';
export const DEMO_OWNER_NAME = 'Demo owner';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function isDemo(): boolean {
  return storage()?.getItem(KEY) === 'owner';
}

export function startDemo() {
  storage()?.setItem(KEY, 'owner');
  installDemo();
}

export function exitDemo() {
  storage()?.removeItem(KEY);
  setApiInterceptor(null);
}

// ---------- sample data (times are relative to now, so it always looks live) ----------

const VENUE_ID = 'demo-venue';
const OWNER_ID = 'demo-owner';

const venue: Venue = {
  id: VENUE_ID,
  owner_id: OWNER_ID,
  name: 'Greenfield Turf (sample)',
  location: 'Syokimau',
  sport: 'football',
  price_peak: 3000,
  price_off_peak: 2000,
  opening_time: '06:00',
  closing_time: '23:00',
  amenities: ['Floodlights', 'Parking', 'Changing rooms', 'Drinking water'],
  status: 'verified',
  photos: [],
  photo_assist_requested_at: null,
  created_at: '2026-09-01T08:00:00.000Z',
  updated_at: '2026-11-01T08:00:00.000Z',
  avg_rating: 4.6,
  review_count: 3,
  payout_type: 'phone',
  payout_number: '0700 000 000',
  payout_account_ref: null,
};

const PLAYERS = ['Kevin O.', 'Brian M.', 'Faith W.', 'Dennis K.', 'Amina H.', 'Collins N.', 'Mercy A.', 'Tom J.'];

function hourOffset(base: Date, dayOffset: number, hour: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, 0, 0, 0);
  return d;
}

function checkin(state: CheckInState, start: Date, end: Date, amount: number, extra: Partial<VenueCheckIn> = {}): VenueCheckIn {
  return {
    state,
    shows_at: new Date(start.getTime() - 15 * 60_000).toISOString(),
    entry_closes_at: new Date(end.getTime() + 30 * 60_000).toISOString(),
    release_at: null,
    hold_reason: null,
    amount,
    attempts_left: 5,
    ...extra,
  };
}

function buildBookings(): Booking[] {
  const now = new Date();
  const thisHour = now.getHours();
  const rows: Booking[] = [];
  let n = 0;

  function add(dayOffset: number, hour: number, opts: { type?: Booking['booking_type']; walkIn?: boolean; cancelled?: boolean } = {}) {
    const start = hourOffset(now, dayOffset, hour);
    const end = hourOffset(now, dayOffset, hour + 1);
    const peak = hour >= 17;
    const subtotal = peak ? venue.price_peak : venue.price_off_peak;
    const fee = 100;
    const past = end <= now;
    const live = start <= now && now < end;

    let state: CheckInState = 'upcoming';
    let extra: Partial<VenueCheckIn> = {};
    if (opts.cancelled) state = 'cancelled';
    else if (opts.walkIn) state = 'not_required';
    else if (past && end.getTime() + 30 * 60_000 < now.getTime()) state = 'paid';
    else if (past || live) state = 'open';
    else if (start.getTime() - now.getTime() < 15 * 60_000) state = 'open';
    if (state === 'paid') extra = { release_at: new Date(end.getTime() + 20 * 60_000).toISOString() };

    const id = `demo-b${++n}`;
    rows.push({
      id,
      venue_id: VENUE_ID,
      player_id: `demo-p${n}`,
      booking_type: opts.type ?? 'individual',
      session_id: null,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      subtotal,
      service_fee: opts.walkIn ? 0 : fee,
      total_amount: subtotal + (opts.walkIn ? 0 : fee),
      is_walk_in: !!opts.walkIn,
      format: null,
      status: opts.cancelled ? 'cancelled' : past ? 'completed' : 'confirmed',
      payment_status: opts.cancelled ? 'refunded' : 'paid',
      payment_deadline: null,
      is_open: false,
      cancelled_at: opts.cancelled ? new Date(start.getTime() - 26 * 3600_000).toISOString() : null,
      refund_amount: opts.cancelled ? subtotal : null,
      refund_pct: opts.cancelled ? 100 : null,
      created_at: new Date(start.getTime() - 2 * 86400_000).toISOString(),
      venue: {
        id: VENUE_ID,
        name: venue.name,
        location: venue.location,
        sport: venue.sport,
        photos: [],
        price_peak: venue.price_peak,
        price_off_peak: venue.price_off_peak,
        owner_id: OWNER_ID,
        status: 'verified',
      },
      player: { id: `demo-p${n}`, name: PLAYERS[n % PLAYERS.length], email: '', phone: null },
      payouts: opts.cancelled
        ? [{ status: 'cancelled', amount: subtotal }]
        : [{ status: state === 'paid' || opts.walkIn ? 'paid' : 'pending', amount: subtotal }],
      checkin: checkin(state, start, end, subtotal, extra),
      refunds: opts.cancelled ? [{ status: 'completed', amount: subtotal, pct: 100 }] : [],
    });
  }

  // Past week: a steady evening rhythm.
  for (let d = -6; d <= -1; d++) {
    add(d, 18, { type: d % 2 ? 'session' : 'individual' });
    add(d, 19);
    add(d, 20, { type: 'split' });
    if (d % 3 === 0) add(d, 7);
  }
  add(-3, 21, { cancelled: true });

  // Today: one just played, one on the pitch or about to start, evening fully booked.
  const nowHour = Math.min(Math.max(thisHour, 7), 21);
  add(0, nowHour - 1);
  add(0, nowHour, { type: 'session' });
  for (const h of [18, 19, 20, 21]) if (h > nowHour) add(0, h, { type: h === 19 ? 'split' : 'individual' });
  if (nowHour < 17) add(0, 16, { walkIn: true });

  // Next few days.
  for (let d = 1; d <= 4; d++) {
    add(d, 18);
    add(d, 19, { type: 'session' });
    if (d !== 3) add(d, 20);
  }
  return rows.sort((a, b) => b.start_at.localeCompare(a.start_at));
}

const managers: Manager[] = [
  {
    id: 'demo-m1',
    name: 'Joseph (pitch manager)',
    email: null,
    phone: '0711 000 000',
    suspended: false,
    venue_id: VENUE_ID,
    venue: { id: VENUE_ID, name: venue.name },
    created_at: '2026-09-05T08:00:00.000Z',
  },
];

function notifications(): Notification[] {
  const now = Date.now();
  return [
    { id: 'demo-n1', type: 'booking', title: 'New booking: tonight 20:00', body: 'Paid by M-Pesa, KES 3,000 to you.', link: '/owner/bookings', read: false, created_at: new Date(now - 40 * 60_000).toISOString() },
    { id: 'demo-n2', type: 'payout', title: 'Payout released: KES 3,000', body: 'Match code entered for yesterday 19:00.', link: '/owner/payments', read: false, created_at: new Date(now - 18 * 3600_000).toISOString() },
    { id: 'demo-n3', type: 'review', title: 'New 5-star review', body: '"Great pitch, lights were perfect."', link: null, read: true, created_at: new Date(now - 2 * 86400_000).toISOString() },
  ];
}

const reviews: Review[] = [
  { id: 'demo-r1', booking_id: 'demo-b3', venue_id: VENUE_ID, rating: 5, comment: 'Great pitch, lights were perfect for our evening game.', created_at: '2026-11-20T19:30:00.000Z', flagged_at: null, flag_reason: null, player: { id: 'demo-p3', name: 'Faith W.' } },
  { id: 'demo-r2', booking_id: 'demo-b5', venue_id: VENUE_ID, rating: 5, comment: 'Booked and paid in two minutes. Will be back.', created_at: '2026-11-14T20:10:00.000Z', flagged_at: null, flag_reason: null, player: { id: 'demo-p5', name: 'Amina H.' } },
  { id: 'demo-r3', booking_id: 'demo-b7', venue_id: VENUE_ID, rating: 4, comment: 'Good turf. Parking fills up on Fridays.', created_at: '2026-11-08T21:00:00.000Z', flagged_at: null, flag_reason: null, player: { id: 'demo-p7', name: 'Mercy A.' } },
];

// ---------- request router ----------

function respond(path: string, init: RequestInit): Promise<unknown> | undefined {
  const method = (init.method ?? 'GET').toUpperCase();
  const url = path.split('?')[0];

  if (method !== 'GET') return Promise.reject(new Error(DEMO_WRITE_MESSAGE));

  const bookings = buildBookings();
  const paid = bookings.filter((b) => b.status !== 'cancelled');

  switch (url) {
    case '/api/account/me':
      return Promise.resolve({ user: { role: 'owner', name: DEMO_OWNER_NAME, email: 'demo@kicko-app.co.ke', phone: null, avatar_url: null } });
    case '/api/venues':
      return Promise.resolve({ venues: [venue] });
    case `/api/venues/${VENUE_ID}`:
      return Promise.resolve({
        venue,
        stats: { totalBookings: paid.length, totalRevenue: paid.reduce((sum, b) => sum + b.subtotal, 0) },
      });
    case '/api/bookings/venue':
      return Promise.resolve({ bookings });
    case '/api/managers':
      return Promise.resolve({ managers });
    case '/api/notifications':
      return Promise.resolve({ notifications: notifications() });
    case `/api/reviews/venue/${VENUE_ID}`:
      return Promise.resolve({ reviews, average: 4.6, count: reviews.length, page: 1, pageSize: 10, hasMore: false, eligible_booking_id: null });
    case '/api/tournaments/mine':
    case '/api/tournaments':
      return Promise.resolve({ tournaments: [] });
  }

  // Anything else the owner screens ask for in the demo: answer empty rather
  // than leaking through to the real backend without a session.
  if (typeof console !== 'undefined') console.warn('[kicko demo] no sample data for', method, path);
  return Promise.reject(new Error('Not available in the demo.'));
}

export function installDemo() {
  setApiInterceptor((path, init) => (isDemo() ? respond(path, init) : undefined));
}

// Re-arm after a page reload mid-demo (sessionStorage survives reloads).
if (isDemo()) installDemo();
