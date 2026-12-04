import { apiFetch } from '@kicko/shared';

// Telegram alerts through @KickoAppBot. See backend/src/services/telegram.service.ts.
export type TelegramStatus = { available: boolean; connected: boolean; firstName: string | null };

export const telegramApi = {
  status: () => apiFetch<TelegramStatus>('/api/telegram/status'),
  /** A one-time t.me link (valid 15 minutes) that connects this account when Start is tapped in the bot. */
  link: () => apiFetch<{ url: string }>('/api/telegram/link', { method: 'POST' }),
  disconnect: () => apiFetch<null>('/api/telegram/link', { method: 'DELETE' }),
};
