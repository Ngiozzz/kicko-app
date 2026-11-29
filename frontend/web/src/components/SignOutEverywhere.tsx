import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { clearBrowserCookie } from '../lib/sessionActivity';

// "Sign out of all devices": ends every session this account has, on every
// phone and computer (Supabase global sign-out revokes all refresh tokens),
// for a lost phone or a shared computer. Lives on each role's Settings page.
export function SignOutEverywhere({ signInHref }: { signInHref: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) {
      setBusy(false);
      setError(error.message);
      return;
    }
    clearBrowserCookie();
    router.replace(signInHref as any);
  }

  return (
    <View style={styles.wrap}>
      {!confirming ? (
        <Pressable onPress={() => setConfirming(true)} style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.title}>Sign out of all devices</Text>
            <Text style={styles.sub}>Lost a phone or used a shared computer? This signs you out everywhere, including here.</Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>
      ) : (
        <View style={styles.panel}>
          <Text style={styles.sub}>You'll need to sign in again on every phone and computer.</Text>
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable onPress={go} disabled={busy} style={[styles.danger, busy && styles.disabled]}>
              <Text style={styles.dangerText}>{busy ? 'Signing out…' : 'Sign out everywhere'}</Text>
            </Pressable>
            <Pressable onPress={() => setConfirming(false)} style={styles.ghost}>
              <Text style={styles.ghostText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  flex: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },
  chev: { fontSize: 18, color: colors.textSoft },
  panel: { paddingVertical: 12, gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  danger: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  dangerText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: '#fff' },
  ghost: { paddingVertical: 11, paddingHorizontal: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  error: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger },
  disabled: { opacity: 0.6 },
});
