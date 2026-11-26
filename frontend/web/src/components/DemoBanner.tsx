import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { exitDemo } from '../lib/demo';

// Shown on every owner screen during the public demo (see lib/demo.ts), so
// nobody mistakes the sample venue for real data.
export function DemoBanner() {
  return (
    <View style={styles.banner}>
      <View style={styles.copy}>
        <Text style={styles.title}>You're looking at a demo</Text>
        <Text style={styles.body}>
          Greenfield Turf is a sample venue. Click around: nothing you do here is saved.
        </Text>
      </View>
      <View style={styles.actions}>
        <Link href="/sign-up?role=owner" asChild>
          <Pressable style={styles.primary} onPress={() => exitDemo()}>
            <Text style={styles.primaryText}>List your venue</Text>
          </Pressable>
        </Link>
        <Pressable
          style={styles.secondary}
          onPress={() => {
            exitDemo();
            router.replace('/');
          }}
        >
          <Text style={styles.secondaryText}>Exit demo</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 18,
    marginBottom: 20,
  },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: 260, gap: 2 },
  title: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  body: { fontFamily: fonts.sans, fontSize: 13.5, lineHeight: 19, color: colors.textSoft },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 16 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
  secondary: { paddingVertical: 9, paddingHorizontal: 8 },
  secondaryText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
});
