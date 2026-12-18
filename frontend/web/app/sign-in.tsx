import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { ApiError, apiFetch, colors, fonts, radius } from '@kicko/shared';
import { Button, Field, LinkButton } from '../src/components/ui';
import { AuthLayout } from '../src/components/AuthLayout';
import { GoogleSignInSection } from '../src/components/GoogleSignInButton';
import { supabase, supabaseConfigured } from '@kicko/shared';
import { resolveNext } from '../src/lib/roleRoute';
import { Role } from '../src/content/roleContent';
import { signInContent } from '../src/content/signInContent';
import { publicVenuesApi, PublicVenue } from '../src/lib/venuesApi';
import { formatKenyaDate } from '../src/lib/slots';
import { hhmm } from '../src/components/TimePicker';
import { SignedOutNotice } from '../src/components/SignedOutNotice';
import { explainBanned } from '../src/lib/suspendedMessage';

const ROLES: Role[] = ['player', 'owner', 'manager'];
const ROLE_NAMES: Record<Role, string> = { player: 'Player', owner: 'Owner', manager: 'Manager' };

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// Supabase's Phone auth provider needs a real SMS provider (Twilio, etc.)
// configured just to be turned on, even for a password-only login that
// never sends an OTP — not worth setting up for that. So managers sign
// in through the already-working Email provider with a deterministic,
// never-shown placeholder address computed from their phone. Must match
// managerPhoneToEmail in backend/src/controllers/managers.controller.ts
// exactly, or a manager's real password stops matching their account.
function managerPhoneToEmail(phone: string): string {
  return `${phone.replace(/\D/g, '')}@manager.kicko.internal`;
}

function parseRole(value: string | string[] | undefined): Role {
  const candidate = Array.isArray(value) ? value[0] : value;
  return (ROLES as string[]).includes(candidate ?? '') ? (candidate as Role) : 'owner';
}

/** The game a player picked on a venue page, read back out of `next` (/player/explore/:id?date=&hour=&hours=). */
type HeldPick = { venueId: string; date: string; start: number; hours: number };
function parseHeldPick(next: string | undefined): HeldPick | null {
  if (!next?.startsWith('/player/explore/')) return null;
  const url = new URL(next, 'http://kicko.local');
  const venueId = url.pathname.split('/')[3];
  const date = url.searchParams.get('date') ?? '';
  const hour = url.searchParams.get('hour');
  const hours = Number(url.searchParams.get('hours') ?? '1');
  if (!venueId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || hour === null || !/^\d{1,2}$/.test(hour)) return null;
  return { venueId, date, start: Number(hour), hours: Number.isFinite(hours) && hours > 0 ? hours : 1 };
}

// Arriving from a venue's Book button: shows the game being held so the
// player can see it's safe while they sign in, with a way back to change it.
function HeldPickCard({ pick }: { pick: HeldPick }) {
  const [venue, setVenue] = useState<PublicVenue | null>(null);
  useEffect(() => {
    publicVenuesApi
      .get(pick.venueId)
      .then(({ venue }) => setVenue(venue))
      .catch(() => {});
  }, [pick.venueId]);

  const backHref = `/venues/${pick.venueId}?date=${pick.date}&hour=${pick.start}&hours=${pick.hours}`;
  return (
    <View style={styles.pickCard}>
      <View style={styles.pickTop}>
        <Text style={styles.pickEyebrow}>Holding your game</Text>
        <LinkButton href={backHref as any} label="Change" style={{ alignSelf: 'center' }} />
      </View>
      <Text style={styles.pickVenue} numberOfLines={1}>
        {venue?.name ?? ' '}
      </Text>
      <Text style={styles.pickWhen}>
        {formatKenyaDate(pick.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {hhmm(pick.start)}–{hhmm(pick.start + pick.hours)} · {pick.hours} {pick.hours === 1 ? 'hour' : 'hours'}
      </Text>
      {venue && <Text style={styles.pickPrice}>KES {(venue.price_peak * pick.hours).toLocaleString()}</Text>}
    </View>
  );
}

type FieldErrors = { identifier?: string; password?: string };

export default function SignIn() {
  // /sign-in?role=player|owner|manager — picks which copy shows on the
  // brand panel and how the form signs in. Defaults to owner when reached
  // with no context (e.g. a bare /sign-in link, or forgot/reset-password's
  // "back" link). The account's real role decides where it lands after.
  const { role: roleParam, next: nextParam } = useLocalSearchParams<{ role?: string; next?: string }>();
  const role = parseRole(roleParam);
  const next = firstParam(nextParam);
  const copy = signInContent[role];
  const pick = useMemo(() => parseHeldPick(next), [next]);
  // Managers are invited by phone, not email (see owner/managers.tsx) —
  // many don't have one — so they're the one role that signs in with
  // phone + password instead (see managerPhoneToEmail above for how).
  const usesPhone = role === 'manager';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function validateIdentifier(value: string) {
    if (!value) return usesPhone ? 'Enter your phone number.' : 'Enter your email.';
    if (usesPhone ? !/^\+?[0-9]{7,15}$/.test(value.trim()) : !/^\S+@\S+\.\S+$/.test(value)) {
      return usesPhone ? 'That phone number doesn’t look right.' : 'That email doesn’t look right.';
    }
    return undefined;
  }

  function validatePassword(value: string) {
    if (!value) return 'Enter your password.';
    return undefined;
  }

  async function handleSignIn() {
    setFormError(null);
    const errors: FieldErrors = { identifier: validateIdentifier(identifier), password: validatePassword(password) };
    setFieldErrors(errors);
    if (errors.identifier || errors.password) return;

    if (!supabaseConfigured) {
      setFormError('Supabase isn’t connected yet — add your project URL and anon key to .env to sign in for real.');
      return;
    }

    setLoading(true);
    const { error: signInError } = usesPhone
      ? await supabase.auth.signInWithPassword({ email: managerPhoneToEmail(identifier.trim()), password })
      : await supabase.auth.signInWithPassword({ email: identifier, password });
    if (signInError) {
      setLoading(false);
      setFormError(signInError.message === 'Invalid login credentials' ? 'That email and password don’t match. Try again, or reset your password.' : explainBanned(signInError.message));
      return;
    }

    // Route by the account's real role, not by the ?role= this page was
    // opened with — that's just which copy to show, not a guarantee of
    // who's actually signing in.
    try {
      const { user } = await apiFetch<{ user: { role: string } }>('/api/account/me');
      apiFetch('/api/account/device-event', { method: 'POST', body: JSON.stringify({ event: 'signin' }) }).catch(() => {});
      router.replace(resolveNext(next, user.role));
    } catch (err) {
      // The account moved to Google sign-in, so this password no longer counts.
      if (err instanceof ApiError && err.status === 401) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setFormError(err.message);
        return;
      }
      router.replace('/');
    } finally {
      setLoading(false);
    }
  }

  const signUpHref = `/sign-up?role=${role}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
  const otherRoles = ROLES.filter((r) => r !== role);

  return (
    <AuthLayout
      headline={copy.headline}
      subhead={copy.subhead}
      bullets={copy.bullets}
      backHref={pick ? `/venues/${pick.venueId}?date=${pick.date}&hour=${pick.start}&hours=${pick.hours}` : '/'}
      backLabel={pick ? 'Back' : 'Back to Kicko'}
    >
      <Head>
        <title>{`${ROLE_NAMES[role]} sign in · Kicko`}</title>
      </Head>

      <Text style={styles.title}>Welcome back</Text>
      <Text style={styles.subtitle}>
        {pick ? 'Sign in to finish your booking.' : usesPhone ? 'Sign in with the phone number your venue owner added.' : `Sign in to your ${copy.roleLabel.toLowerCase()} account.`}
      </Text>

      <SignedOutNotice />
      {pick && <HeldPickCard pick={pick} />}

      {/* Google first for players and owners: one tap, no password to remember. */}
      {!usesPhone && (
        <>
          <GoogleSignInSection role={role} next={next} divider={false} />
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or use your email</Text>
            <View style={styles.dividerLine} />
          </View>
        </>
      )}

      <Field
        label={usesPhone ? 'Phone number' : 'Email'}
        placeholder={usesPhone ? '0712 345 678' : 'you@example.com'}
        autoCapitalize="none"
        autoComplete={usesPhone ? 'tel' : 'email'}
        textContentType={usesPhone ? 'telephoneNumber' : 'emailAddress'}
        inputMode={usesPhone ? 'tel' : 'email'}
        keyboardType={usesPhone ? 'phone-pad' : 'email-address'}
        value={identifier}
        onChangeText={setIdentifier}
        onBlur={() => setFieldErrors((e) => ({ ...e, identifier: validateIdentifier(identifier) }))}
        error={fieldErrors.identifier}
      />
      <Field
        label="Password"
        placeholder="Your password"
        secureTextEntry={!showPassword}
        autoComplete="current-password"
        textContentType="password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={handleSignIn}
        onBlur={() => setFieldErrors((e) => ({ ...e, password: validatePassword(password) }))}
        error={fieldErrors.password}
        accessory={
          <Pressable onPress={() => setShowPassword((s) => !s)} accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={styles.showBtn}>
            <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
          </Pressable>
        }
      />

      <View style={styles.forgotRow}>
        {usesPhone ? (
          <Text style={styles.forgotNote}>Forgot it? Ask your venue owner to set a new one.</Text>
        ) : (
          <LinkButton href="/forgot-password" label="Forgot password?" variant="quiet" />
        )}
      </View>

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}

      <Button title={loading ? 'Signing in…' : 'Sign in'} onPress={handleSignIn} disabled={loading} />

      {role === 'manager' ? (
        <Text style={[styles.footNote, styles.managerNote]}>Managers don't sign up here — your venue owner adds you.</Text>
      ) : (
        <View style={styles.newRow}>
          <Text style={styles.footNote}>{pick ? 'First time on Kicko?' : 'New to Kicko?'}</Text>
          <LinkButton href={signUpHref as any} label={pick ? 'Create an account — your game stays held' : 'Create an account'} />
        </View>
      )}

      {/* Landed on the wrong sign-in? Switch without leaving the page (review 4.2). */}
      {!pick && (
        <View style={styles.roleRow}>
          <Text style={styles.roleText}>Not {role === 'owner' ? 'an' : 'a'} {ROLE_NAMES[role].toLowerCase()}?</Text>
          {otherRoles.map((r) => (
            <LinkButton key={r} href={`/sign-in?role=${r}` as any} label={`${ROLE_NAMES[r]} sign in`} style={{ alignSelf: 'center' }} />
          ))}
        </View>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.text, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14.5, color: colors.textSoft, lineHeight: 21, marginBottom: 22 },

  pickCard: { borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.accentSoft, borderRadius: radius.lg, padding: 16, marginBottom: 22 },
  pickTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  pickEyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  pickChange: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text, textDecorationLine: 'underline' },
  pickVenue: { fontFamily: fonts.serif, fontSize: 19, color: colors.text, minHeight: 24 },
  pickWhen: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, marginTop: 2 },
  pickPrice: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text, marginTop: 6 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, marginBottom: 18 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.textSoft },

  showBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  showText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },

  forgotRow: { alignItems: 'flex-end', marginTop: -6, marginBottom: 16 },
  forgotLink: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft, textDecorationLine: 'underline' },
  forgotNote: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, textAlign: 'right' },
  formError: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10, lineHeight: 19 },

  newRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 22 },
  footNote: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', marginTop: 0 },
  footLink: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent },
  managerNote: { marginTop: 22 },

  roleRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 28, paddingTop: 18, borderTopWidth: 1, borderColor: colors.border },
  roleText: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  roleLink: { fontFamily: fonts.sansSemiBold, color: colors.text },
});
