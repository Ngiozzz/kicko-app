// How long a signed-in session is trusted, by role. Supabase's own session
// persists (and silently refreshes) forever by default, so without this,
// reopening the app days later drops you straight back in. useRoleGate asks
// sessionProblem() on every /player, /owner, /manager and /admin-dashboard
// page (and again every minute while one is open); any answer other than
// null signs the person out and sends them to sign in again.
//
//   admin / ceo   15 min idle · 8 h since sign-in · ends when the browser closes
//   owner/manager 30 min idle · 7 days since sign-in
//   player        30 min idle · 30 days since sign-in
//
// "Since sign-in" uses Supabase's own user.last_sign_in_at, which only moves
// on a real sign-in (not on the silent token refresh), so it can't be
// stretched by staying active.

export type SessionRole = 'player' | 'owner' | 'manager' | 'admin' | 'ceo';
export type SessionProblem = 'idle' | 'too_long' | 'browser_closed';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const SESSION_POLICY: Record<SessionRole, { idleMs: number; maxMs: number; endsWithBrowser: boolean }> = {
  admin: { idleMs: 15 * MIN, maxMs: 8 * HOUR, endsWithBrowser: true },
  ceo: { idleMs: 15 * MIN, maxMs: 8 * HOUR, endsWithBrowser: true },
  owner: { idleMs: 30 * MIN, maxMs: 7 * DAY, endsWithBrowser: false },
  manager: { idleMs: 30 * MIN, maxMs: 7 * DAY, endsWithBrowser: false },
  player: { idleMs: 30 * MIN, maxMs: 30 * DAY, endsWithBrowser: false },
};

// localStorage (not sessionStorage) on purpose: activity in any tab of the
// browser counts, so tabs share one clock.
const LAST_ACTIVITY_KEY = 'kicko:lastActivityAt';
// A cookie with no expiry lives until the browser closes. Admin pages need
// it; it's only ever set right after a real sign-in (see sessionProblem).
const BROWSER_COOKIE = 'kicko_browser_session';
// How soon after signing in the browser marker may be set.
const FRESH_SIGN_IN_MS = 5 * MIN;

// Avoids writing localStorage on every keystroke/scroll tick.
const MIN_WRITE_INTERVAL_MS = 5_000;
let lastWriteAt = 0;

/** Records that a person is using the app. Ignores events a script made up (isTrusted false). */
export function markActivity(event?: Event): void {
  if (typeof window === 'undefined') return;
  if (event && event.isTrusted === false) return;
  const now = Date.now();
  if (now - lastWriteAt < MIN_WRITE_INTERVAL_MS) return;
  lastWriteAt = now;
  try {
    window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
  } catch {
    // Storage unavailable (private browsing, quota): fail open.
  }
}

function lastActivity(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVITY_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function hasBrowserCookie(): boolean {
  return typeof document !== 'undefined' && document.cookie.split('; ').some((c) => c.startsWith(`${BROWSER_COOKIE}=`));
}

function setBrowserCookie(): void {
  if (typeof document === 'undefined') return;
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${BROWSER_COOKIE}=1; path=/; SameSite=Strict${secure}`;
}

export function clearBrowserCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${BROWSER_COOKIE}=; path=/; Max-Age=0; SameSite=Strict`;
}

/**
 * Why this session should end now, or null if it's fine.
 * `signedInAt` is the session user's last_sign_in_at.
 */
export function sessionProblem(role: SessionRole, signedInAt: string | null | undefined): SessionProblem | null {
  if (typeof window === 'undefined') return null;
  const policy = SESSION_POLICY[role];
  const now = Date.now();
  const signedIn = signedInAt ? new Date(signedInAt).getTime() : NaN;
  const hasSignIn = Number.isFinite(signedIn);

  if (hasSignIn && now - signedIn > policy.maxMs) return 'too_long';

  // A fresh sign-in counts as activity, so signing in after a long break
  // isn't immediately treated as idle.
  const active = Math.max(lastActivity() ?? 0, hasSignIn ? signedIn : 0);
  if (active > 0 && now - active > policy.idleMs) return 'idle';

  if (policy.endsWithBrowser && !hasBrowserCookie()) {
    if (hasSignIn && now - signedIn < FRESH_SIGN_IN_MS) setBrowserCookie();
    else return 'browser_closed';
  }
  return null;
}
