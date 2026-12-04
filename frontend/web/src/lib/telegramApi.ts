import { apiFetch } from '@kicko/shared';

// Telegram alerts: players through @KickoAppBot, owners and managers through the
// venue bot (the backend picks by role). See backend/src/services/telegram.service.ts.
export type TelegramStatus = { available: boolean; connected: boolean; firstName: string | null; bot: string | null; kind?: 'app' | 'venue' };

export const telegramApi = {
  status: () => apiFetch<TelegramStatus>('/api/telegram/status'),
  /** A one-time t.me link (valid 15 minutes) that connects this account when Start is tapped in the bot. */
  link: () => apiFetch<{ url: string }>('/api/telegram/link', { method: 'POST' }),
  disconnect: () => apiFetch<null>('/api/telegram/link', { method: 'DELETE' }),
  /** The bot sends a "Share my number" button; sharing saves the number as verified. */
  sharePhone: () => apiFetch<{ sent: true }>('/api/telegram/share-phone', { method: 'POST' }),
};
