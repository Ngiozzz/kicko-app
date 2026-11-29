import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { signInMessage } from '../../lib/managersApi';

/** Kenyan numbers for wa.me: 0712… → 254712…, +254… → 254…. */
function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

// Shown right after an owner adds a manager or resets their password: the
// sign-in details, once, with Copy and WhatsApp. Kicko never texts the
// password itself; the owner passes it on.
export function ShareSignIn({ name, phone, password, title, onDone }: { name: string; phone: string; password: string; title: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = signInMessage(name, phone, password);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>Send these to {name.trim().split(/\s+/)[0]}. You won't see this password again, but you can always set a new one.</Text>

      <View style={styles.details}>
        <View style={styles.kv}>
          <Text style={styles.k}>Sign in with phone</Text>
          <Text style={styles.v} selectable>
            {phone}
          </Text>
        </View>
        <View style={[styles.kv, styles.kvLast]}>
          <Text style={styles.k}>Password</Text>
          <Text style={[styles.v, styles.mono]} selectable>
            {password}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(message)}`)} style={styles.primary}>
          <Text style={styles.primaryText}>Send on WhatsApp</Text>
        </Pressable>
        <Pressable onPress={copy} style={styles.ghost}>
          <Text style={styles.ghostText}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
      </View>
      <Pressable onPress={onDone} style={styles.done}>
        <Text style={styles.doneText}>Done</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  title: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },
  details: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  v: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  mono: { fontFamily: fonts.sansBold, letterSpacing: 1, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primary: { flex: 1, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center' },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  ghost: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 22, alignItems: 'center' },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  done: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  doneText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
});
