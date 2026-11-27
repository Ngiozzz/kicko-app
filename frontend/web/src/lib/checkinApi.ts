import { apiFetch } from '@kicko/shared';

// Mirrors backend/src/services/matchCode.service.ts#CheckInState.
export type CheckInState =
  | 'not_required'
  | 'upcoming'
  | 'open'
  | 'missed'
  | 'holding'
  | 'releasing'
  | 'held'
  | 'paid'
  | 'failed'
  | 'cancelled';

export type VenueCheckIn = {
  state: CheckInState;
  shows_at: string;
  entry_closes_at: string;
  release_at: string | null;
  hold_reason: 'reported' | 'no_code' | null;
  amount: number;
  attempts_left: number;
};

export type PlayerCheckIn = VenueCheckIn & {
  // Only for the booker/captain, and only while the window is open.
  code: string | null;
  is_booker: boolean;
  can_report: boolean;
};

export type HeldPayout = {
  id: string;
  amount: number;
  hold_reason: 'reported' | 'no_code' | null;
  held_at: string | null;
  report_note: string | null;
  code_entered_at: string | null;
  match_code_attempts: number;
  venue: { id: string; name: string; location: string } | null;
  owner: { name: string; phone: string | null } | null;
  reporter: { name: string; phone: string | null } | null;
  booking: { start_at: string; end_at: string; booking_type: string; player: { name: string; phone: string | null } | null } | null;
  session: { start_at: string; end_at: string; organizer: { name: string; phone: string | null } | null } | null;
};

export type GameRef = { booking_id: string } | { session_id: string };

export const checkinApi = {
  forBooking: (id: string) => apiFetch<{ checkin: PlayerCheckIn | null }>(`/api/checkin/booking/${id}`),
  forSession: (id: string) => apiFetch<{ checkin: PlayerCheckIn | null }>(`/api/checkin/session/${id}`),
  enter: (bookingId: string, code: string) =>
    apiFetch<{ release_at: string; hold_minutes: number }>('/api/checkin/enter', { method: 'POST', body: JSON.stringify({ booking_id: bookingId, code }) }),
  report: (ref: GameRef, note: string) => apiFetch<{ ok: true }>('/api/checkin/report', { method: 'POST', body: JSON.stringify({ ...ref, note }) }),
  held: () => apiFetch<{ payouts: HeldPayout[] }>('/api/admin/payouts/held'),
  release: (id: string) => apiFetch<{ payout: unknown }>(`/api/admin/payouts/${id}/release`, { method: 'POST' }),
  refund: (id: string) => apiFetch<{ ok: true }>(`/api/admin/payouts/${id}/refund`, { method: 'POST' }),
};

/** Short owner-facing label for a check-in state. */
export function venueCheckInLabel(c: VenueCheckIn): string {
  switch (c.state) {
    case 'not_required':
      return 'Paid at full time';
    case 'upcoming':
      return 'Check-in opens near kick-off';
    case 'open':
      return 'Ask the players for the match code';
    case 'missed':
      return 'No code entered, on hold';
    case 'holding':
      return 'Checked in, payout on the way';
    case 'releasing':
      return 'Sending payout';
    case 'held':
      return c.hold_reason === 'reported' ? 'On hold: a player reported a problem' : 'On hold: no code was entered';
    case 'paid':
      return 'Paid out';
    case 'failed':
      return 'Payout failed';
    case 'cancelled':
      return 'Refunded to players';
  }
}

export function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false });
}
