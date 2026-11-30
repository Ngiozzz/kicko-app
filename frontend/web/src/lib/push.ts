import { apiFetch } from '@kicko/shared';

// Web push for game reminders and everything that lands in the bell.
// How it fits together:
//   public/sw.js           shows the notification when one arrives (even with Kicko closed)
//   this file              asks permission, subscribes this browser, tells the backend
//   backend push.service   sends to every subscribed device of a user (notify() + reminder job)
//
// iPhone/iPad: push only works once Kicko is added to the Home Screen and
// opened from there (iOS 16.4+), whichever browser it was added from —
// hence the 'needs-install' state and the Share → Add to Home Screen card.

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

export const NO_PUSH_SERVICE = 'This phone can’t receive notifications from websites. We’ll text your game reminders instead.';

const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

export function isIOS(): boolean {
  if (!isBrowser) return false;
  // iPadOS reports itself as a Mac — the touch points give it away.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (!isBrowser) return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

function supported(): boolean {
  return isBrowser && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers /sw.js once per page load. Safe to call repeatedly. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!registration) {
    registration =
      isBrowser && 'serviceWorker' in navigator
        ? navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
            console.warn('Service worker registration failed:', err);
            return null;
          })
        : Promise.resolve(null);
  }
  return registration;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registerServiceWorker();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function getPushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  return (await currentSubscription()) ? 'on' : 'off';
}

function keyToBytes(base64url: string): Uint8Array {
  const padded = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Must be called straight from a tap: Safari only shows the permission
 * prompt during a user gesture, so permission is asked BEFORE any network
 * call. Returns the resulting state.
 */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return getPushState();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  // Each step fails with its own message, so "it didn't work" on a phone
  // tells us WHICH step broke (no dev tools on a phone to look at).
  const step = async <T,>(what: string, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      throw new Error(`${what}${detail}. Please try again.`);
    }
  };

  const reg = await step('Couldn’t start Kicko’s background helper', async () => {
    await registerServiceWorker();
    return navigator.serviceWorker.ready;
  });
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await step('Kicko’s server isn’t ready for notifications yet', () =>
      apiFetch<{ publicKey: string }>('/api/notifications/push/key'),
    );
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) as BufferSource });
    } catch (err) {
      // "Registration failed - push service error" (AbortError): the phone has
      // no push service to hand out an address — Android without Google Play
      // Services (China-ROM Xiaomi, Huawei, Honor). Retrying never helps;
      // the reminder job texts players with no subscription instead.
      if (err instanceof Error && (err.name === 'AbortError' || /push service/i.test(err.message))) {
        throw new Error(NO_PUSH_SERVICE);
      }
      throw new Error(`This browser refused to subscribe${err instanceof Error && err.message ? ` (${err.message})` : ''}. Please try again.`);
    }
  }
  await step('Couldn’t save this device', () =>
    apiFetch<null>('/api/notifications/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub!.toJSON() }) }),
  );
  return 'on';
}

/** Turns push off on this device only (other phones stay subscribed). */
export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription();
  if (sub) {
    await apiFetch<null>('/api/notifications/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return getPushState();
}

/**
 * On each signed-in load: re-sends this device's subscription so it's tied
 * to whoever is signed in now (and survives browser key rotation).
 */
export async function syncPush(): Promise<void> {
  try {
    if (!supported() || Notification.permission !== 'granted') return;
    const sub = await currentSubscription();
    if (sub) await apiFetch<null>('/api/notifications/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  } catch {
    // Never block the app on this.
  }
}

/** Call before signing out, so a shared phone stops getting the last person's game alerts. */
export async function unlinkPushDevice(): Promise<void> {
  try {
    if (supported()) await disablePush();
  } catch {}
}

export async function sendTestPush(): Promise<number> {
  const { delivered } = await apiFetch<{ delivered: number }>('/api/notifications/push/test', { method: 'POST' });
  return delivered;
}

// "Not now" on the prompt card hides it for two weeks.
const DISMISS_KEY = 'kicko:pushPromptDismissedAt';
const DISMISS_MS = 14 * 24 * 3600 * 1000;

export function promptDismissed(): boolean {
  if (!isBrowser) return true;
  const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
  return Date.now() - at < DISMISS_MS;
}

export function dismissPrompt() {
  if (isBrowser) localStorage.setItem(DISMISS_KEY, String(Date.now()));
}
