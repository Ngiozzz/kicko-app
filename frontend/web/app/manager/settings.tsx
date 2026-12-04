import { useEffect, useState } from 'react';
import { PushRow } from '../../src/components/PushRow';
import { TelegramRow } from '../../src/components/TelegramRow';
import { unlinkPushDevice } from '../../src/lib/push';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { apiFetch, colors, fonts, radius, supabase } from '@kicko/shared';
import { Field } from '../../src/components/ui';
import { isDarkMode, setDarkMode } from '../../src/lib/theme';
import { KickoLoader } from '../../src/components/KickoLoader';
import { SignOutEverywhere } from '../../src/components/SignOutEverywhere';

// Manager → Settings: same shape as the owner's.
//   1. Profile: name (editable), phone shown as how they sign in (only the
//      owner can change it, see owner/managers/[id])
//   2. Password: change it (their owner can also set a new one for them)
//   3. Appearance: Light / Dark
//   4. Help, sign out
// Gone: the "Toggle" button.

type Account = { name: string; phone: string | null };

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.secTitle}>{title}</Text>
      {sub ? <Text style={styles.secSub}>{sub}</Text> : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

export default function ManagerSettings() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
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
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Could not load your account.'));
  }, []);

  const dirty = !!account && name.trim() !== (account.name ?? '');

  async function saveName() {
    if (!name.trim()) return setMsg({ text: "Your name can't be empty.", bad: true });
    setSaving(true);
    setMsg(null);
    try {
      // Phone isn't sent: managers can't change it themselves (account.controller.ts).
      const { user } = await apiFetch<{ user: Account }>('/api/account/me', { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) });
      setAccount(user);
      setName(user.name ?? '');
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
    setPwMsg({ text: 'Password changed. Use it next time you sign in.' });
  }

  async function signOut() {
    await unlinkPushDevice();
    await supabase.auth.signOut();
    router.replace('/sign-in?role=manager');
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

      <Section title="Profile">
        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(account.name?.trim()[0] ?? '?').toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.whoName}>{account.name}</Text>
            <Text style={styles.whoSub}>Manager</Text>
          </View>
        </View>
        <Field label="Full name" value={name} onChangeText={setName} />
        {msg && <Text style={[styles.msg, msg.bad && styles.msgBad]}>{msg.text}</Text>}
        <Pressable onPress={saveName} disabled={!dirty || saving} style={[styles.primary, (!dirty || saving) && styles.primaryOff]}>
          <Text style={[styles.primaryText, (!dirty || saving) && styles.primaryTextOff]}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </Section>

      <Section title="Sign-in & password">
        <View style={styles.kv}>
          <Text style={styles.k}>You sign in with</Text>
          <Text style={styles.v}>{account.phone ?? '—'}</Text>
        </View>
        <Text style={styles.hint}>Only your venue owner can change this number.</Text>
        {!pwOpen ? (
          <Pressable
            onPress={() => {
              setPwOpen(true);
              setPwMsg(null);
            }}
            style={[styles.rowBtn, styles.topSep]}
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
        {!pwOpen && pwMsg && <Text style={[styles.msg, styles.msgPad, pwMsg.bad && styles.msgBad]}>{pwMsg.text}</Text>}
        <SignOutEverywhere signInHref="/sign-in?role=manager" />
      </Section>

      <Section title="Notifications" sub="Per device: turn it on on each phone or computer you use.">
        <PushRow role="manager" />
        <TelegramRow last />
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

      <Section title="Help" sub="Questions about the venue or your hours? Ask your venue owner.">
        <Pressable onPress={() => Linking.openURL('mailto:info@kicko-app.co.ke')} style={styles.rowBtn}>
          <View style={styles.flex}>
            <Text style={styles.rowBtnText}>Problem with Kicko? Email us</Text>
            <Text style={styles.whoSub}>info@kicko-app.co.ke</Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>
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
  secSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  card: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 4, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },

  who: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, marginBottom: 6 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  whoName: { fontFamily: fonts.sansSemiBold, fontSize: 15.5, color: colors.text },
  whoSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },

  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, paddingBottom: 10, lineHeight: 17 },
  msg: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.good, marginBottom: 10 },
  msgBad: { color: colors.danger },
  msgPad: { paddingBottom: 6 },

  primary: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22, marginBottom: 12 },
  primaryOff: { backgroundColor: colors.surface2 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  primaryTextOff: { color: colors.textSoft },
  ghost: { paddingVertical: 11, paddingHorizontal: 12, marginBottom: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pwPanel: { paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },

  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  rowBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13 },
  topSep: { borderTopWidth: 1, borderColor: colors.border },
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
