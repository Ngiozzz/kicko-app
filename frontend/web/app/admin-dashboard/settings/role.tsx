import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { apiFetch, colors, fonts, radius, supabase } from '@kicko/shared';
import { Field } from '../../../src/components/ui';
import { isDarkMode, setDarkMode } from '../../../src/lib/theme';
import { clearBrowserCookie, SESSION_POLICY } from '../../../src/lib/sessionActivity';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { SignOutEverywhere } from '../../../src/components/SignOutEverywhere';

// Admin → Settings → Profile. Same shape as the owner's Settings:
//   1. Profile (name, phone; email shown)
//   2. Sign-in & password: how admin sessions end, change password,
//      sign out of all devices
//   3. Appearance: Light / Dark
//   4. Sign out
// Gone: the "Toggle" button, the always-on Save buttons.

type Account = { name: string; email: string; phone: string | null; role: string; avatar_url: string | null };

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.secTitle}>{title}</Text>
      {sub ? <Text style={styles.secSub}>{sub}</Text> : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

export default function AdminProfile() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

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
  }, []);

  const dirty = !!account && (name.trim() !== (account.name ?? '') || phone.trim() !== (account.phone ?? ''));

  async function save() {
    if (!name.trim()) return setMsg({ text: "Your name can't be empty.", bad: true });
    setSaving(true);
    setMsg(null);
    try {
      const { user } = await apiFetch<{ user: Account }>('/api/account/me', { method: 'PATCH', body: JSON.stringify({ name: name.trim(), phone: phone.trim() || null }) });
      setAccount({ ...account!, ...user });
      setName(user.name ?? '');
      setPhone(user.phone ?? '');
      setMsg({ text: 'Saved.' });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : 'Could not save.', bad: true });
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
    setPwMsg({ text: 'Password changed.' });
  }

  async function signOut() {
    clearBrowserCookie();
    await supabase.auth.signOut();
    router.replace('/admin');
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

  const policy = SESSION_POLICY[account.role === 'ceo' ? 'ceo' : 'admin'];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Profile</Text>

      <Section title="You">
        <View style={styles.who}>
          <View style={styles.avatar}>
            {account.avatar_url ? <Image source={{ uri: account.avatar_url }} style={StyleSheet.absoluteFill} /> : <Text style={styles.avatarText}>{(account.name?.trim()[0] ?? '?').toUpperCase()}</Text>}
          </View>
          <View style={styles.flex}>
            <Text style={styles.whoName} numberOfLines={1}>
              {account.name}
            </Text>
            <Text style={styles.whoSub} numberOfLines={1}>
              {account.role === 'ceo' ? 'CEO' : 'Admin'} · {account.email}
            </Text>
          </View>
        </View>
        <Field label="Full name" value={name} onChangeText={setName} />
        <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="0712 345 678" keyboardType="phone-pad" />
        {msg && <Text style={[styles.msg, msg.bad && styles.msgBad]}>{msg.text}</Text>}
        <Pressable onPress={save} disabled={!dirty || saving} style={[styles.primary, (!dirty || saving) && styles.primaryOff]}>
          <Text style={[styles.primaryText, (!dirty || saving) && styles.primaryTextOff]}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </Section>

      <Section
        title="Sign-in & password"
        sub={`For safety, admin sign-ins end after ${policy.idleMs / 60000} minutes without activity, after ${policy.maxMs / 3600000} hours in total, and when the browser closes.`}
      >
        {!pwOpen ? (
          <Pressable
            onPress={() => {
              setPwOpen(true);
              setPwMsg(null);
            }}
            style={styles.rowBtn}
          >
            <Text style={styles.rowBtnText}>Change password</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ) : (
          <View style={styles.pwPanel}>
            <Field label="New password" secureTextEntry value={pw} onChangeText={setPw} placeholder="At least 8 characters" autoCapitalize="none" />
            <Field label="Type it again" secureTextEntry value={pw2} onChangeText={setPw2} autoCapitalize="none" />
            {pwMsg && <Text style={[styles.msg, pwMsg.bad && styles.msgBad]}>{pwMsg.text}</Text>}
            <View style={styles.actions}>
              <Pressable onPress={savePassword} disabled={pwBusy} style={[styles.primary, pwBusy && styles.primaryOff]}>
                <Text style={styles.primaryText}>{pwBusy ? 'Saving…' : 'Change password'}</Text>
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
        {!pwOpen && pwMsg && <Text style={[styles.msg, pwMsg.bad && styles.msgBad]}>{pwMsg.text}</Text>}
        <SignOutEverywhere signInHref="/admin" />
      </Section>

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
  flex: { flex: 1, minWidth: 0 },

  section: { marginTop: 22 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2, lineHeight: 17 },
  card: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 4, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },

  who: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, marginBottom: 6 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  whoName: { fontFamily: fonts.sansSemiBold, fontSize: 15.5, color: colors.text },
  whoSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },

  msg: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.good, marginBottom: 10 },
  msgBad: { color: colors.danger },
  primary: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22, marginBottom: 12 },
  primaryOff: { backgroundColor: colors.surface2 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  primaryTextOff: { color: colors.textSoft },
  ghost: { paddingVertical: 11, paddingHorizontal: 12, marginBottom: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pwPanel: { paddingTop: 12 },
  rowBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13 },
  rowBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },

  segment: { flexDirection: 'row', padding: 4, marginVertical: 10, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.pill },
  segBtnOn: { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  segTextOn: { color: colors.accentText },

  signOut: { alignSelf: 'center', marginTop: 28, paddingVertical: 12, paddingHorizontal: 28, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  signOutText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.danger },
});
