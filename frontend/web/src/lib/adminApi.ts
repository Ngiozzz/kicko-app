import { apiFetch } from '@kicko/shared';
import { Review } from './reviewsApi';
import { Booking } from './bookingsApi';

export type AdminUser = {
  id: string;
  role: 'player' | 'owner' | 'manager' | 'admin' | 'ceo';
  name: string;
  email: string;
  phone: string | null;
  suspended: boolean;
  owner_id: string | null;
  sport: string | null;
  position: string | null;
  avatar_url: string | null;
  // Only populated for role='owner' — how many venues they own.
  venue_count: number | null;
  // Admin-only: null means a plain-admin-created admin account is still
  // awaiting ceo approval (see adminApi.approveAdmin). Always set for ceo.
  admin_approved_at: string | null;
  created_at: string;
};

export type AdminUserBooking = {
  id: string;
  venue: { name: string } | null;
  start_at: string;
  total_amount: number;
  status: 'pending_payment' | 'confirmed' | 'completed' | 'cancelled';
  payment_status: 'unpaid' | 'paid' | 'refunded' | 'partially_refunded';
  booking_type: 'individual' | 'session' | 'split';
};

export type AdminUserActivity = {
  // Players
  recentBookings?: AdminUserBooking[];
  totalBookings?: number;
  totalSpent?: number;
  sessionsOrganized?: number;
  // Owners
  venues?: { id: string; name: string; location: string; sport: string; status: string; price_peak: number }[];
  // Managers
  managedBy?: { id: string; name: string; email: string; phone: string | null } | null;
};

export type AdminVenue = {
  id: string;
  owner_id: string;
  owner: { id: string; name: string; email: string; phone?: string } | null;
  name: string;
  location: string;
  sport: string;
  price_peak: number;
  price_off_peak: number;
  opening_time: string;
  closing_time: string;
  amenities: string[];
  photos: string[];
  photo_assist_requested_at: string | null;
  status: 'pending' | 'verified' | 'suspended';
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminStats = {
  totalUsers: number;
  usersByRole: { player: number; owner: number; manager: number; admin: number; ceo: number };
  // Admin-created admins still awaiting a ceo's sign-off — see
  // admin.controller.ts#createAdmin/approveAdmin.
  pendingAdminApprovals: number;
  totalVenues: number;
  venuesByStatus: { pending: number; verified: number; suspended: number };
  deviceBreakdown: { mobile: number; tablet: number; desktop: number; other: number };
};

export type AdminInput = { name: string; email: string; password: string; phone?: string; role?: 'admin' | 'ceo' };

export type LogLevel = 'info' | 'warn' | 'error';

export type ServerLog = {
  id: string;
  level: LogLevel;
  message: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  detail?: string;
  timestamp: string;
};

export type PaymentsOverview = { totalCollected: number; paidOut: number; refunded: number; needsAttention: number };

// CEO-only — see admin.controller.ts#getFinanceOverview. platformProfit is
// Kicko's own margin (the service fee), never paid out or refunded.
export type FinanceOverview = { totalRevenue: number; platformProfit: number; totalPayouts: number; totalRefunded: number };

// CEO-only — see admin.controller.ts#getFinanceByVenue. Sorted by
// platformProfit descending.
export type VenueFinance = { venueId: string; venueName: string; bookings: number; totalRevenue: number; platformProfit: number };

export type AdminSession = {
  id: string;
  phase: 'joining' | 'paying' | 'awaiting_decision' | 'funded' | 'cancelled';
  cancellation_reason: string | null;
  start_at: string;
  created_at: string;
  venue: { id: string; name: string } | null;
  organizer: { id: string; name: string } | null;
  filled: number;
  capacity: number;
};

// One transaction in full, for the admin detail page (admin.controller.ts#getAdminTransaction).
export type TxUser = { id: string; name: string; email: string | null; phone: string | null; role: string };
export type TxPayment = { id: string; payer_id: string; purpose: string; amount: number; phone_number: string; provider: string; provider_reference: string | null; mpesa_receipt: string | null; status: 'pending' | 'success' | 'failed' | 'cancelled'; initiated_at: string; completed_at: string | null; session_participant_id: string | null; result_desc: string | null };
export type TxPayout = { id: string; amount: number; status: string; failure_reason: string | null; created_at: string; resolved_at: string | null; match_code_required: boolean | null; code_entered_at: string | null; code_entered_by: string | null; release_at: string | null; hold_reason: 'reported' | 'no_code' | null; held_at: string | null; reported_by: string | null; report_note: string | null; match_code_attempts: number | null; provider_reference: string | null };
export type TxRefund = { id: string; amount: number; pct: number; reason: string | null; status: 'pending' | 'approved' | 'denied' | 'completed'; requested_by: string | null; resolved_by: string | null; resolved_at: string | null; created_at: string; session_participant_id: string | null };
export type TxSplitPerson = { id: string; user_id: string | null; is_organizer: boolean; status: string; share_amount: number; paid: boolean; paid_amount: number; display_name?: string | null };
export type TxSessionPerson = { id: string; user_id: string; side: 'home' | 'away'; is_captain: boolean; status: string; paid: boolean; paid_amount: number; joined_at: string };
export type TxSession = { id: string; kind?: string; phase: string; total_cost: number; start_at: string; end_at: string; organizer_id: string; cancellation_reason: string | null; decision_reason?: string | null; created_at: string };
export type AdminTransaction = {
  booking: Booking & { player_id: string; venue: Booking['venue'] & { owner_id: string } };
  payments: TxPayment[];
  payouts: TxPayout[];
  refunds: TxRefund[];
  split: TxSplitPerson[];
  session: TxSession | null;
  sessionParticipants: TxSessionPerson[];
  users: Record<string, TxUser>;
};

// One match session in full, for the admin detail page (admin.controller.ts#getAdminSession).
export type AdminSessionDetail = {
  session: TxSession & { venue: { id: string; name: string; location: string; sport: string; owner_id: string } | null; phase_deadline: string; resplit_active: boolean; home_team_id: string | null; away_team_id: string | null; end_at: string };
  participants: TxSessionPerson[];
  payments: TxPayment[];
  refunds: TxRefund[];
  bookings: { id: string; status: string; payment_status: string; subtotal: number; service_fee: number; total_amount: number; created_at: string; cancelled_at: string | null }[];
  payouts: TxPayout[];
  teams: Record<string, string>;
  capacity: { home: number; away: number };
  users: Record<string, TxUser>;
};

/** A deleted venue is a suspended one with this reason (backend: removeVenue.service.ts). */
export const isDeletedVenue = (v: { status: string; rejection_reason: string | null }) => v.status === 'suspended' && v.rejection_reason === 'Deleted from Kicko';

export const adminApi = {
  stats: () => apiFetch<AdminStats>('/api/admin/stats'),
  listUsers: (role?: string) => apiFetch<{ users: AdminUser[] }>(`/api/admin/users${role ? `?role=${role}` : ''}`),
  getUser: (id: string) => apiFetch<{ user: AdminUser; activity: AdminUserActivity }>(`/api/admin/users/${id}`),
  setUserSuspended: (id: string, suspended: boolean) =>
    apiFetch<{ user: AdminUser }>(`/api/admin/users/${id}/suspend`, { method: 'PATCH', body: JSON.stringify({ suspended }) }),
  approveAdmin: (id: string) => apiFetch<{ user: AdminUser }>(`/api/admin/users/${id}/approve`, { method: 'PATCH' }),
  createAdmin: (input: AdminInput) => apiFetch<{ user: AdminUser }>('/api/admin/admins', { method: 'POST', body: JSON.stringify(input) }),
  deleteAdmin: (id: string) => apiFetch<null>(`/api/admin/admins/${id}`, { method: 'DELETE' }),
  listVenues: (status?: string) => apiFetch<{ venues: AdminVenue[] }>(`/api/admin/venues${status ? `?status=${status}` : ''}`),
  getVenue: (id: string) => apiFetch<{ venue: AdminVenue }>(`/api/admin/venues/${id}`),
  setVenueStatus: (id: string, status: 'verified' | 'suspended' | 'pending', rejection_reason?: string) =>
    apiFetch<{ venue: AdminVenue }>(`/api/admin/venues/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, rejection_reason }),
    }),
  setVenuePhotos: (id: string, photos: string[]) =>
    apiFetch<{ venue: AdminVenue }>(`/api/admin/venues/${id}/photos`, { method: 'PATCH', body: JSON.stringify({ photos }) }),
  deleteVenue: (id: string) => apiFetch<null>(`/api/admin/venues/${id}`, { method: 'DELETE' }),
  deleteReview: (id: string) => apiFetch<null>(`/api/admin/reviews/${id}`, { method: 'DELETE' }),
  dismissReviewFlag: (id: string) => apiFetch<{ review: Review }>(`/api/admin/reviews/${id}/dismiss-flag`, { method: 'PATCH' }),
  listLogs: (level?: LogLevel) => apiFetch<{ logs: ServerLog[] }>(`/api/admin/logs${level ? `?level=${level}` : ''}`),
  paymentsOverview: () => apiFetch<PaymentsOverview>('/api/admin/payments/overview'),
  financeOverview: () => apiFetch<FinanceOverview>('/api/admin/finance'),
  financeByVenue: () => apiFetch<{ venues: VenueFinance[] }>('/api/admin/finance/venues'),
  listTransactions: () => apiFetch<{ bookings: Booking[] }>('/api/admin/payments/transactions'),
  getTransaction: (id: string) => apiFetch<AdminTransaction>(`/api/admin/payments/transactions/${id}`),
  listSessions: () => apiFetch<{ sessions: AdminSession[] }>('/api/admin/payments/sessions'),
  getSession: (id: string) => apiFetch<AdminSessionDetail>(`/api/admin/payments/sessions/${id}`),
};
