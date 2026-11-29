import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Link } from 'expo-router';
import { colors, fonts } from '@kicko/shared';
import { Logo } from './Logo';
import { Role, roleContent } from '../content/roleContent';

// Landing page footer. Says what Kicko is in plain words, then three short
// groups: Play (the site's main action), Kicko for (the role tabs) and Help
// (contact + legal). No sign-in links (accounts only come up when someone
// books) and no social icons until those accounts exist.

const ROLES: Role[] = ['player', 'owner', 'manager'];
const SPORTS = 'Football · Basketball · Tennis · Padel · Volleyball · Rugby';
const SUPPORT_EMAIL = 'info@kicko-app.co.ke';

export function Footer({ onSelectRole }: { onSelectRole: (role: Role) => void }) {
  const { width } = useWindowDimensions();
  const narrow = width < 720;

  return (
    <View style={styles.root}>
      <View style={styles.inner}>
        <View style={[styles.top, narrow && styles.topNarrow]}>
          <View style={[styles.brand, narrow && styles.brandNarrow]}>
            <Link href="/" asChild>
              <Pressable style={styles.logoLink} accessibilityLabel="Kicko home">
                <Logo />
              </Pressable>
            </Link>
            <Text style={styles.tagline}>Book a pitch or court in minutes and pay with M-Pesa.</Text>
            <Text style={styles.sports}>{SPORTS}</Text>
          </View>

          <View style={[styles.groups, narrow && styles.groupsNarrow]}>
            <View style={[styles.group, narrow && styles.groupNarrow]}>
              <Text style={styles.heading}>Play</Text>
              <Link href="/venues" style={styles.link}>
                Browse venues
              </Link>
            </View>

            <View style={[styles.group, narrow && styles.groupNarrow]}>
              <Text style={styles.heading}>Kicko for</Text>
              {ROLES.map((role) => (
                <Pressable key={role} onPress={() => onSelectRole(role)} accessibilityRole="link">
                  <Text style={styles.link}>{roleContent[role].tabLabel.replace(/^For /, '').replace(/^./, (c) => c.toUpperCase())}</Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.group, narrow && styles.groupNarrow]}>
              <Text style={styles.heading}>Help</Text>
              <Pressable onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} accessibilityRole="link">
                <Text style={styles.link}>Email us</Text>
              </Pressable>
              <Link href="/terms" style={styles.link}>
                Terms
              </Link>
              <Link href="/privacy" style={styles.link}>
                Privacy
              </Link>
            </View>
          </View>
        </View>

        <View style={[styles.bottom, narrow && styles.bottomNarrow]}>
          <Text style={styles.small}>© {new Date().getFullYear()} Kicko · Nairobi, Kenya</Text>
          <Pressable onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
            <Text style={styles.small}>{SUPPORT_EMAIL}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  inner: { maxWidth: 1040, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },

  top: { flexDirection: 'row', paddingTop: 48, paddingBottom: 36, gap: 56 },
  topNarrow: { flexDirection: 'column', paddingTop: 32, paddingBottom: 24, gap: 26 },

  brand: { flex: 1.1, maxWidth: 320, gap: 10 },
  brandNarrow: { maxWidth: '100%' },
  logoLink: { alignSelf: 'flex-start' },
  tagline: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 20, color: colors.text },
  sports: { fontFamily: fonts.sans, fontSize: 12.5, lineHeight: 18, color: colors.textSoft },

  groups: { flex: 1, flexDirection: 'row', gap: 40 },
  groupsNarrow: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', flexWrap: 'wrap', columnGap: 24, rowGap: 24 },
  group: { flex: 1, gap: 11 },
  groupNarrow: { flexGrow: 1, flexShrink: 0, flexBasis: '42%' },
  heading: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, marginBottom: 2 },
  link: { fontFamily: fonts.sans, fontSize: 14, color: colors.text },

  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 18, borderTopWidth: 1, borderTopColor: colors.border },
  bottomNarrow: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  small: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
});
