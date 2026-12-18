import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, apiFetch, supabase } from '@kicko/shared';
import { AuthLayout } from '../../src/components/AuthLayout';
import { resolveNext } from '../../src/lib/roleRoute';
import { readAndClearOAuthIntent } from '../../src/lib/oauthIntent';
import { KickoLoader } from '../../src/components/KickoLoader';
import { LinkButton } from '../../src/components/ui';
import { explainBanned } from '../../src/lib/suspendedMessage';

const BULLETS = [
  'Real-time bookings across every court you manage',
  'Clear payout tracking, no spreadsheets',
  'Add managers and staff without giving up control',
];

const TIMEOUT_MS = 7000;
// The loader stays up at least this long, even when sign-in is instant,
// so the hop back from Google reads as a deliberate moment, not a flicker.
const MIN_LOADER_MS = 2000;

// Slideshow under the loader: what's actually happening first, then a few
// sporty lines for longer waits. Cycles until the next page is ready.
function loaderLines(role: string | null | undefined, next: string | null | undefined): string[] {
  const hour = next?.startsWith('/player/explore/') ? new URL(next, 'http://kicko.local').searchParams.get('hour') : null;
  const held = hour && /^\d{1,2}$/.test(hour) ? `Holding your ${hour.padStart(2, '0')}:00 game…` : null;
  return [
    'Checking in with Google…',
    'Finding your Kicko account…',
    ...(held ? [held] : []),
    ...(role === 'owner' ? ['Opening your venues…'] : role === 'admin' ? ['Opening the admin dashboard…'] : ['Getting your games ready…']),
    'Lacing up your boots…',
    'Marking the pitch lines…',
    'Pumping up the ball…',
    'Warming up…',
  ];
}

function parseHashOrQueryParam(name: string): string | null {
  const fromQuery = new URLSearchParams(window.location.search).get(name);
  if (fromQuery) return fromQuery;
  // Supabase puts OAuth errors in the hash under the implicit-flow default.
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  return new URLSearchParams(hash).get(name);
}

// Reached only via redirectTo from GoogleSignInButton's (or the /admin
// Zoho button's) signInWithOAuth call. supabase-js's client picks up the session from the redirect URL
// automatically (detectSessionInUrl, on by default) — this page just
// waits for that to settle via onAuthStateChange, then claims the tab's
// role for a brand-new signup (POST /api/account/me/role) before routing
// by the account's real role, same as sign-in.tsx does.
//
// An 'admin' intent (the Zoho button on /admin) skips all of that: the
// account must already be admin/ceo, otherwise it's a stranger's Zoho
// login — discard it if it was just created, sign out, and say so.
export default function AuthCallback() {
  const [error, setError] = useState<string | null>(null);
  const [backHref, setBackHref] = useState<'/sign-in' | '/admin'>('/sign-in');
  const [lines, setLines] = useState<string[]>(() => loaderLines(undefined, undefined));
  const handledRef = useRef(false);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    // Dev-only: /auth/callback?preview=1 just shows the loader (with a
    // held 11:00 game) and touches nothing — no session, no redirects.
    if (__DEV__ && new URLSearchParams(window.location.search).get('preview') === '1') {
      setLines(loaderLines('player', '/player/explore/x?date=2026-01-01&hour=11&hours=2'));
      return;
    }
    const { role, next } = readAndClearOAuthIntent();
    setLines(loaderLines(role, next));
    // Every exit from the loader goes through here so it's on screen for at least MIN_LOADER_MS.
    const go = (path: string) => {
      const wait = Math.max(0, MIN_LOADER_MS - (Date.now() - startedAt.current));
      setTimeout(() => router.replace(path as any), wait);
    };
    const isAdminFlow = role === 'admin';
    const fallback = isAdminFlow ? '/admin' : '/sign-in';
    setBackHref(fallback);

    const oauthError = parseHashOrQueryParam('error_description') ?? parseHashOrQueryParam('error');
    if (oauthError) {
      setError(explainBanned(oauthError));
      return;
    }

    const timeout = setTimeout(() => {
      if (!handledRef.current) go(fallback);
    }, TIMEOUT_MS);

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (handledRef.current) return;
      if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN') return;

      if (!session) {
        // INITIAL_SESSION with no session means there was nothing to pick
        // up from the URL — a direct/stale hit to this page, not an
        // in-progress OAuth flow.
        if (event === 'INITIAL_SESSION') {
          handledRef.current = true;
          clearTimeout(timeout);
          go(fallback);
        }
        return;
      }

      handledRef.current = true;
      clearTimeout(timeout);

      if (isAdminFlow) {
        try {
          const { user } = await apiFetch<{ user: { role: string } }>('/api/account/me');
          if (user.role === 'admin' || user.role === 'ceo') {
            apiFetch('/api/account/device-event', { method: 'POST', body: JSON.stringify({ event: 'signin' }) }).catch(() => {});
            go('/admin-dashboard');
            return;
          }
          // Refused server-side for anything but a fresh Zoho-only account.
          await apiFetch('/api/account/me/discard-zoho-signup', { method: 'POST' }).catch(() => {});
        } catch {
          // Fall through to signing out — never leave a non-admin session here.
        }
        await supabase.auth.signOut();
        setError("That Zoho account isn't a Kicko admin. Sign in with your kicko-app.co.ke Zoho account.");
        return;
      }

      if (role === 'owner') {
        try {
          await apiFetch('/api/account/me/role', { method: 'POST', body: JSON.stringify({ role: 'owner' }) });
        } catch {
          // Best-effort — if the claim fails the account just stays on
          // whatever role the signup trigger already gave it.
        }
      }

      // Google doesn't distinguish a brand-new account from a returning
      // one here, so this is always logged as 'signin' — an
      // approximation, but device/browser is the signal that matters.
      apiFetch('/api/account/device-event', { method: 'POST', body: JSON.stringify({ event: 'signin' }) }).catch(() => {});

      try {
        const { user } = await apiFetch<{ user: { role: string } }>('/api/account/me');
        go(resolveNext(next, user.role));
      } catch {
        go('/');
      }
    });

    return () => {
      clearTimeout(timeout);
      listener.subscription.unsubscribe();
    };
  }, []);

  if (!error) return <KickoLoader lines={lines} />;

  return (
    <AuthLayout headline="Good to have you back." subhead="Everything you need to run your venues, in one place." bullets={BULLETS}>
      <Text style={styles.title}>Sign-in didn't go through</Text>
      <Text style={styles.subtitle}>{error}</Text>
      <LinkButton href={backHref} label="Back to sign in" style={{ alignSelf: 'center' }} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serif, fontSize: 27, color: colors.text, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, lineHeight: 20, marginBottom: 28 },
  link: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accent },
});
