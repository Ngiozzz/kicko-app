import { useEffect, useState } from 'react';
import { PushRow } from '../../src/components/PushRow';
import { TelegramRow } from '../../src/components/TelegramRow';
import { unlinkPushDevice } from '../../src/lib/push';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { apiFetch, colors, fonts, radius, supabase } from '@kicko/shared';
import { Field } from '../../src/components/ui';
import { isDarkMode, setDarkMode } from '../../src/lib/theme';
import { KickoLoader } from '../../src/components/KickoLoader';
import { SignOutEverywhere } from '../../src/components/SignOutEverywhere';
import { PhoneVerify } from '../../src/components/PhoneVerify';

// Owner → Settings:
//   1. Profile (name, phone; email shown with how they sign in)
//   2. Sign-in & password (set or change a password, sign out)
//   3. Emails we send you: the real list, and where they go. There's no
//      opt-out yet, so no switches (the old ones saved nothing, and "Price
//      drops" was a player idea).
//   4. Appearance: Light / Dark
//   5. Help: support inbox, Terms, Privacy

type Account = { name: string; email: string; phone: string | null; phone_verified_at: string | null; avatar_url: string | null };

const EMAILS = [
  { title: 'New booking', sub: 'When a player books and pays at one of your venues' },
  { title: 'Payout sent', sub: 'When money for a game goes to your M-Pesa' },
  { title: 'Payout problems', sub: "If a payout fails or a venue has no payout details. These can't be turned off." },
  { title: 'Venue approved or suspended', sub: 'When Kicko reviews one of your venues' },
  { title: 'New review', sub: 'When a player rates one of your venues' },
];

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.secTitle}>{title}</Text>
      {sub ? <Text style={styles.secSub}>{sub}</Text> : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

export default function OwnerSettings() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [providers, setProviders] = useState<string[]>([]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(isDarkMode());
    apiFetch<{ user: Account }>('/api/account/me')
      .then(({ user }) => {
        setAccount(user);
        setName(user.name ?? '');
        setPhone(user.phone ?? '');
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Could not load your account.'));
    supabase.auth.getSession().then(({ data: { session } }) => setProviders((session?.user.app_metadata?.providers as string[] | undefined) ?? []));
  }, []);

  const dirty = !!account && (name.trim() !== (account.name ?? '') || phone.trim() !== (account.phone ?? ''));
  const hasPassword = providers.includes('email');
  const google = providers.includes('google');

  async function saveProfile() {
    if (!name.trim()) {
      setProfileMsg({ text: "Your name can't be empty.", bad: true });
      return;
    }
    setSaving(true);
    setProfileMsg(null);
    try {
      const { user } = await apiFetch<{ user: Account }>('/api/account/me', { method: 'PATCH', body: JSON.stringify({ name: name.trim(), phone: phone.trim() || null }) });
      setAccount(user);
      setName(user.name ?? '');
      setPhone(user.phone ?? '');
      setProfileMsg({ text: 'Saved.' });
    } catch (err) {
      setProfileMsg({ text: err instanceof Error ? err.message : 'Could not save.', bad: true });
    } finally {
      setSaving(false);
    }
  }

  async function savePassword() {
    if (pw.length < 8) return setPwMsg({ text: 'Use at least 8 characters.', bad: true });
    if (pw !== pw2) return setPwMsg({ text: "The two passwords don't match.", bad: true });
    setPwBusy(true);
    setPwMsg(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setPwBusy(false);
    if (error) return setPwMsg({ text: error.message, bad: true });
    setPw('');
    setPw2('');
    setPwOpen(false);
    setProviders((p) => (p.includes('email') ? p : [...p, 'email']));
    setPwMsg({ text: hasPassword ? 'Password changed.' : `Password set. You can now sign in with ${account?.email} and this password too.` });
  }

  async function signOut() {
    await unlinkPushDevice();
    await supabase.auth.signOut();
    router.replace('/sign-in?role=owner');
  }

  function pickTheme(next: boolean) {
    setDark(next);
    setDarkMode(next);
  }

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!account) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Settings</Text>

      {/* Profile */}
      <Section title="Profile">
        <View style={styles.who}>
          <View style={styles.avatar}>
            {account.avatar_url ? <Image source={{ uri: account.avatar_url }} style={StyleSheet.absoluteFill} /> : <Text style={styles.avatarText}>{(account.name?.trim()[0] ?? '?').toUpperCase()}</Text>}
          </View>
          <View style={styles.whoText}>
            <Text style={styles.whoName} numberOfLines={1}>
              {account.name}
            </Text>
            <Text style={styles.whoEmail} numberOfLines={1}>
              {account.email}
            </Text>
          </View>
        </View>
        <Field label="Full name" value={name} onChangeText={setName} />
        <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="0712 345 678" keyboardType="phone-pad" />
        <PhoneVerify
          saved={account}
          edited={phone}
          onVerified={(u) => {
      setAccount((a) => (a ? { ...a, ...u } : a));
      setPhone(u.phone ?? '');
            }}
        />
        <Text style={styles.hint}>Kicko and your managers can reach you on this number.</Text>
        {profileMsg && <Text style={[styles.msg, profileMsg.bad && styles.msgBad]}>{profileMsg.text}</Text>}
        <Pressable onPress={saveProfile} disabled={!dirty || saving} style={[styles.primary, (!dirty || saving) && styles.primaryOff]}>
          <Text style={[styles.primaryText, (!dirty || saving) && styles.primaryTextOff]}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </Section>

      {/* Sign-in */}
      <Section title="Sign-in & password">
        <View style={styles.kv}>
          <Text style={styles.k}>Email</Text>
          <Text style={styles.v} numberOfLines={1}>
            {account.email}
          </Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Sign in with</Text>
          <Text style={styles.v}>{[google && 'Google', hasPassword && 'Password'].filter(Boolean).join(' or ') || 'Email link'}</Text>
        </View>

        {!pwOpen ? (
          <Pressable
            onPress={() => {
              setPwOpen(true);
              setPwMsg(null);
            }}
            style={styles.rowBtn}
          >
            <Text style={styles.rowBtnText}>{hasPassword ? 'Change password' : 'Set a password'}</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ) : (
          <View style={styles.pwPanel}>
            {!hasPassword && <Text style={styles.hint}>Handy for signing in on a device without your Google account.</Text>}
            <Field label="New password" secureTextEntry value={pw} onChangeText={setPw} placeholder="At least 8 characters" autoCapitalize="none" />
            <Field label="Type it again" secureTextEntry value={pw2} onChangeText={setPw2} autoCapitalize="none" />
            {pwMsg && <Text style={[styles.msg, pwMsg.bad && styles.msgBad]}>{pwMsg.text}</Text>}
            <View style={styles.panelActions}>
              <Pressable onPress={savePassword} disabled={pwBusy} style={[styles.primary, pwBusy && styles.primaryOff]}>
                <Text style={styles.primaryText}>{pwBusy ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setPwOpen(false);
                  setPw('');
                  setPw2('');
                  setPwMsg(null);
                }}
                style={styles.ghost}
              >
                <Text style={styles.ghostText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        )}
        {!pwOpen && pwMsg && <Text style={[styles.msg, styles.msgPad, pwMsg.bad && styles.msgBad]}>{pwMsg.text}</Text>}
        <SignOutEverywhere signInHref="/sign-in?role=owner" />
      </Section>

      {/* Emails */}
      <Section title="Emails we send you" sub={`All of these go to ${account.email}.`}>
        {EMAILS.map((e, i) => (
          <View key={e.title} style={[styles.emailRow, i < EMAILS.length - 1 && styles.sep]}>
            <Text style={styles.emailTitle}>{e.title}</Text>
            <Text style={styles.emailSub}>{e.sub}</Text>
          </View>
        ))}
      </Section>

      <Section title="Notifications" sub="Per device: turn it on on each phone or computer you use.">
        <PushRow role="owner" />
        <TelegramRow last />
      </Section>

      {/* Appearance */}
      <Section title="Appearance">
        <View style={styles.segment}>
          {[
            { label: 'Light', value: false },
            { label: 'Dark', value: true },
          ].map((o) => {
            const on = dark === o.value;
            return (
              <Pressable key={o.label} onPress={() => pickTheme(o.value)} style={[styles.segBtn, on && styles.segBtnOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Text style={[styles.segText, on && styles.segTextOn]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      {/* Help */}
      <Section title="Help">
        <Pressable onPress={() => Linking.openURL('mailto:info@kicko-app.co.ke')} style={[styles.rowBtn, styles.sep]}>
          <View style={styles.flex}>
            <Text style={styles.rowBtnText}>Email Kicko</Text>
            <Text style={styles.emailSub}>info@kicko-app.co.ke</Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>
        <Link href="/terms" asChild>
          <Pressable style={StyleSheet.flatten([styles.rowBtn, styles.sep])}>
            <Text style={styles.rowBtnText}>Terms</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        </Link>
        <Link href="/privacy" asChild>
          <Pressable style={styles.rowBtn}>
            <Text style={styles.rowBtnText}>Privacy</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        </Link>
      </Section>

      <Pressable onPress={signOut} style={styles.signOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text, marginBottom: 4 },
  flex: { flex: 1 },

  section: { marginTop: 22 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  card: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 4, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },

  who: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, marginBottom: 6 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  whoText: { flex: 1, minWidth: 0 },
  whoName: { fontFamily: fonts.sansSemiBold, fontSize: 15.5, color: colors.text },
  whoEmail: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: -10, marginBottom: 14, lineHeight: 17 },
  msg: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.good, marginBottom: 10 },
  msgBad: { color: colors.danger },
  msgPad: { paddingBottom: 6 },

  primary: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22, marginBottom: 12 },
  primaryOff: { backgroundColor: colors.surface2 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  primaryTextOff: { color: colors.textSoft },
  ghost: { paddingVertical: 11, paddingHorizontal: 12, marginBottom: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  panelActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pwPanel: { paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },

  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  rowBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13 },
  rowBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },
  sep: { borderBottomWidth: 1, borderColor: colors.border },

  emailRow: { paddingVertical: 11 },
  emailTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  emailSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },

  segment: { flexDirection: 'row', padding: 4, marginVertical: 10, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.pill },
  segBtnOn: { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  segTextOn: { color: colors.accentText },

  signOut: { alignSelf: 'center', marginTop: 28, paddingVertical: 12, paddingHorizontal: 28, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  signOutText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.danger },
});
