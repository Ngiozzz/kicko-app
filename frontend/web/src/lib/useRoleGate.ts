import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { apiFetch, supabase } from '@kicko/shared';
import { resolveHomeRoute } from './roleRoute';
import { clearBrowserCookie, markActivity, sessionProblem, SessionProblem, SessionRole } from './sessionActivity';

type Role = SessionRole;

// Admin and ceo share the same dedicated sign-in page (neither self-
// registers, see app/admin.tsx); everyone else shares /sign-in with ?role=.
const SIGN_IN_HREF: Record<Role, string> = {
  player: '/sign-in?role=player',
  owner: '/sign-in?role=owner',
  manager: '/sign-in?role=manager',
  admin: '/admin',
  ceo: '/admin',
};

const CHECK_EVERY_MS = 60 * 1000;

function withReason(href: string, reason: SessionProblem): string {
  return `${href}${href.includes('?') ? '&' : '?'}signedOut=${reason}`;
}

/**
 * Auth/role gate shared by every /player, /owner, /manager and
 * /admin-dashboard layout. Bounces an unauthenticated visitor to the right
 * sign-in page and a wrong-role visitor to their own home. It also applies
 * the per-role session rules in sessionActivity.ts (idle time, time since
 * sign-in, admins' end-with-the-browser rule): on page load and then every
 * minute while the page stays open. Breaking a rule signs the person out
 * and sends them to sign in, with ?signedOut=<reason> so the page can say why.
 *
 * `expectedRole` takes an array when more than one role shares a layout,
 * e.g. admin-dashboard, where 'ceo' is an admin-equivalent account.
 */
export function useRoleGate(expectedRole: Role | Role[]) {
  // 'pending' = an admin account still awaiting a ceo's approval: matched
  // role, but no dashboard access yet.
  const [status, setStatus] = useState<'checking' | 'ready' | 'pending'>('checking');
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const signedInAt = useRef<string | null>(null);

  const allowedRoles = Array.isArray(expectedRole) ? expectedRole : [expectedRole];
  const signInHref = SIGN_IN_HREF[allowedRoles[0]];

  async function endSession(reason: SessionProblem, href: string) {
    clearBrowserCookie();
    // Also kept in this tab for a moment: another redirect on sign-out can drop the ?signedOut= param.
    try {
      window.sessionStorage.setItem('kicko:signedOutReason', reason);
    } catch {}
    await supabase.auth.signOut();
    router.replace(withReason(href, reason) as any);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.replace(signInHref);
        return;
      }
      try {
        const { user } = await apiFetch<{ user: { role: string; name: string; avatar_url: string | null; admin_approved_at?: string | null } }>('/api/account/me');
        if (cancelled) return;
        if (!allowedRoles.includes(user.role as Role)) {
          router.replace(resolveHomeRoute(user.role));
          return;
        }
        signedInAt.current = session.user.last_sign_in_at ?? null;
        const problem = sessionProblem(user.role as Role, signedInAt.current);
        if (problem) {
          await endSession(problem, SIGN_IN_HREF[user.role as Role]);
          return;
        }
        markActivity();
        setName(user.name);
        setAvatarUrl(user.avatar_url);
        setRole(user.role as Role);
        setStatus(user.role === 'admin' && !user.admin_approved_at ? 'pending' : 'ready');
      } catch {
        if (!cancelled) router.replace(signInHref);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedRoles.join(','), signInHref]);

  // Keep checking while the page is open, so a tab left alone signs itself out.
  useEffect(() => {
    if (!role) return;
    const timer = setInterval(() => {
      const problem = sessionProblem(role, signedInAt.current);
      if (problem) {
        clearInterval(timer);
        endSession(problem, SIGN_IN_HREF[role]);
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  return { status, name, avatarUrl, role };
}
