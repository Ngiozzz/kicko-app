import { apiFetch } from '@kicko/shared';

export type Manager = {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  suspended: boolean;
  venue_id: string;
  venue: { id: string; name: string } | null;
  created_at: string;
};

export type ManagerCheckIn = {
  id: string;
  amount: number;
  code_entered_at: string;
  venue: { name: string } | null;
  booking: { start_at: string; end_at: string } | null;
};

export type ManagerProfile = {
  manager: Manager;
  last_sign_in_at: string | null;
  checkins: ManagerCheckIn[];
  checkin_count: number;
};

export type CreateManagerInput = { name: string; phone: string; password: string; email?: string; venue_id: string };
export type UpdateManagerInput = Partial<{ name: string; phone: string; email: string | null; venue_id: string; suspended: boolean }>;

export const managersApi = {
  list: () => apiFetch<{ managers: Manager[] }>('/api/managers'),
  get: (id: string) => apiFetch<ManagerProfile>(`/api/managers/${id}`),
  create: (input: CreateManagerInput) => apiFetch<{ manager: Manager }>('/api/managers', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: UpdateManagerInput) => apiFetch<{ manager: Manager }>(`/api/managers/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  resetPassword: (id: string, password: string) => apiFetch<null>(`/api/managers/${id}/password`, { method: 'POST', body: JSON.stringify({ password }) }),
  remove: (id: string) => apiFetch<null>(`/api/managers/${id}`, { method: 'DELETE' }),
};

/** A temporary password that's easy to read out over the phone: no 0/O or 1/l/I. */
export function makeTempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/** The message an owner sends a manager so they can sign in. */
export function signInMessage(name: string, phone: string, password: string): string {
  const first = name.trim().split(/\s+/)[0];
  return `Hi ${first}, you can now run the venue on Kicko.\n\nSign in at https://kicko-app.co.ke/sign-in?role=manager\nPhone: ${phone}\nPassword: ${password}\n\nPlease keep this password to yourself.`;
}
