import posthog from 'posthog-js';
import { supabase } from '@kicko/shared';

// PostHog product analytics + session replay (web only). Off entirely
// unless EXPO_PUBLIC_POSTHOG_KEY is set, so local dev and preview builds
// without the key send nothing.
const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com';

// The admin dashboard shows other people's names, phones and payouts —
// never record or track it, only the player/owner/manager side.
// The others are opened with a sign-in token or an invite code in the
// address. Anyone who reads one there could use the account or the invite.
const PRIVATE_PAGES = ['/admin', '/admin-dashboard', '/auth', '/reset-password', '/join-team', '/join-session'];

function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

// Supabase can also return to the home page with tokens after the #.
function addressHasToken(): boolean {
  return /token|code=/i.test(window.location.hash + window.location.search);
}

const URL_DETAILS = /((?:https?:\/\/|^\/|[\s"'(=]\/)[^\s"'<>?#]*)[?#][^\s"'<>]*/g;
const SECRET_PARAMS = /((?:token|code|token_hash|claim)(?:=|%3D))[^&\s"'<>#]+/gi;

/** Cuts what follows ? or # off every address in a text, and the value of any token left over. */
function scrubText(text: string): string {
  return text.replace(URL_DETAILS, '$1').replace(SECRET_PARAMS, '$1hidden');
}

// Replay data is compressed by now, so editing it would break it. The
// session_recording options below clean it before that.
function scrub<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (!value || typeof value !== 'object' || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1)) as T;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === '$snapshot_data' ? v : scrub(v, depth + 1)])) as T;
}

/** Words on screen in a replay: no link codes, and no long numbers (phones, match codes). */
function scrubScreenText(text: string): string {
  return scrubText(text).replace(/\+?\d(?:[\s-]?\d){5,}/g, '••••••');
}

let started = false;

export function initAnalytics() {
  if (started || !POSTHOG_KEY || typeof window === 'undefined') return;
  // Not on a private page, even for a moment: the first pageview goes out
  // straight away. trackRoute() starts it on the next page instead.
  if (isPrivatePath(window.location.pathname)) return;
  if (addressHasToken()) {
    window.addEventListener('hashchange', initAnalytics, { once: true });
    return;
  }
  started = true;

  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    defaults: '2025-05-24',
    // Expo Router navigates client-side, so pageviews come from history
    // changes rather than full page loads.
    capture_pageview: 'history_change',
    // Anonymous visitors stay anonymous; a person profile only exists once
    // identifyUser() runs after sign-in.
    person_profiles: 'identified_only',
    // Addresses are kept without anything after # or ?.
    disable_capture_url_hashes: true,
    // Replays show clicks and screens, never what people type (phones,
    // passwords, M-Pesa numbers).
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: '*',
      maskTextFn: scrubScreenText,
      // Links that carry an invite code are left out of the picture.
      blockSelector: 'a[href*="token"], a[href*="code="]',
      maskCapturedNetworkRequestFn: (request) => ({ ...request, name: request.name && scrubText(request.name) }),
    },
    before_send: (event) => {
      const path = event?.properties?.$pathname ?? window.location.pathname;
      if (typeof path === 'string' && isPrivatePath(path)) return null;
      return scrub(event);
    },
  });

  // Tie events to the Supabase user id only — no email or name is sent.
  supabase.auth.onAuthStateChange((event, session) => {
    if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
      posthog.identify(session.user.id);
    } else if (event === 'SIGNED_OUT') {
      posthog.reset();
    }
  });
}

// Called on every route change from the root layout: pauses the replay
// while on private pages, resumes it everywhere else.
export function trackRoute(pathname: string) {
  if (!started && !isPrivatePath(pathname)) initAnalytics();
  if (!started) return;
  if (isPrivatePath(pathname)) posthog.stopSessionRecording();
  else posthog.startSessionRecording();
}
