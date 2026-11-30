// "Install Kicko" (Add to Home Screen) reminder.
//
// Android Chrome / Samsung Internet and desktop Chrome / Edge fire
// `beforeinstallprompt` when the site can be installed. We keep that event
// so our own card's button can open the browser's real install dialog
// (event.prompt()). It fires early and only once per page load, so
// listenForInstallPrompt() runs at startup in app/_layout.tsx.
//
// iPhone/iPad have no such event: the card shows the Share → Add to Home
// Screen steps instead (see PushPrompt). Opened from the Home Screen icon
// (standalone) means already installed, so no card at all.

import { isIOS, isStandalone } from './push';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const isBrowser = typeof window !== 'undefined';
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

const INSTALLED_KEY = 'kicko:installed';

export function listenForInstallPrompt() {
  if (!isBrowser) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own card instead of the browser's mini bar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    try {
      localStorage.setItem(INSTALLED_KEY, '1');
    } catch {}
    notify();
  });
}

/** Re-render when the install option appears or goes away. Returns an unsubscribe. */
export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export type InstallState = 'installed' | 'can-prompt' | 'ios' | 'unavailable';

export function getInstallState(): InstallState {
  if (!isBrowser) return 'unavailable';
  if (isStandalone()) return 'installed';
  if (isIOS()) return 'ios';
  if (deferred) return 'can-prompt';
  // No event: installed already (Chrome stops firing it), or a browser that can't install.
  return 'unavailable';
}

/** Opens the browser's install dialog. Must run from a tap. Resolves true if they installed. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // each event can only be used once
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}

// "Not now" hides the install card for two weeks — separate from the
// notifications card's own "Not now".
const DISMISS_KEY = 'kicko:installPromptDismissedAt';
const DISMISS_MS = 14 * 24 * 3600 * 1000;

export function installDismissed(): boolean {
  if (!isBrowser) return true;
  return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < DISMISS_MS;
}

export function dismissInstall() {
  if (isBrowser) localStorage.setItem(DISMISS_KEY, String(Date.now()));
}
