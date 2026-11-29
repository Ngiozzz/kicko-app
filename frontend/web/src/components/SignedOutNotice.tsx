import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';

// Tells someone why they're on the sign-in page after useRoleGate ended
// their session (?signedOut=idle|too_long|browser_closed). Renders nothing
// otherwise. `dark` matches the admin sign-in page's dark card.

const MESSAGE: Record<string, string> = {
  idle: 'You were signed out because you weren’t active for a while. Sign in again to carry on.',
  too_long: 'You’ve been signed in for a long time, so please sign in again to keep your account safe.',
  browser_closed: 'For safety, admin accounts sign out when the browser closes. Sign in again to carry on.',
};

export function SignedOutNotice({ dark }: { dark?: boolean }) {
  const { signedOut } = useLocalSearchParams<{ signedOut?: string }>();
  // useRoleGate also leaves the reason in sessionStorage, in case a redirect dropped the param. Shown once.
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    try {
      const r = window.sessionStorage.getItem('kicko:signedOutReason');
      if (r) {
        setStored(r);
        window.sessionStorage.removeItem('kicko:signedOutReason');
      }
    } catch {}
  }, []);
  const reason = signedOut ? String(signedOut) : stored;
  const text = reason ? MESSAGE[reason] : undefined;
  if (!text) return null;
  return <Text style={[styles.notice, dark && styles.dark]}>{text}</Text>;
}

const styles = StyleSheet.create({
  notice: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 19, color: colors.text, backgroundColor: colors.surface2, borderRadius: radius.md, padding: 12, marginBottom: 14, overflow: 'hidden' },
  dark: { backgroundColor: 'rgba(255,255,255,0.08)', color: '#f2efe8' },
});
