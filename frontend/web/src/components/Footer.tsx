import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Link } from 'expo-router';
import { colors, fonts } from '@kicko/shared';
import { Logo } from './Logo';
import { Role, roleContent } from '../content/roleContent';

const ROLES: Role[] = ['player', 'owner', 'manager'];

// Privacy/Terms don't have real content yet (see app/privacy.tsx and
// app/terms.tsx — honest placeholders, not fabricated legal text), but
// the links are here now so the footer's shape doesn't need to change
// again once that copy exists.
const LEGAL_LINKS: { href: '/privacy' | '/terms'; label: string }[] = [
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Service' },
];

export function Footer({ onSelectRole }: { onSelectRole: (role: Role) => void }) {
  const { width } = useWindowDimensions();
  const narrow = width < 720;

  return (
    <View style={styles.root}>
      <View style={styles.inner}>
        <View style={[styles.topRow, narrow && styles.topRowNarrow]}>
          <View style={[styles.brandCol, narrow && styles.brandColNarrow]}>
            <Link href="/" asChild>
              <Pressable style={styles.logoLink} accessibilityLabel="Kicko home">
                <Logo />
              </Pressable>
            </Link>
            <Text style={styles.tagline}>Multi-sport venue booking, one dashboard.</Text>
          </View>

          <View style={styles.linkCols}>
            <View style={styles.linkCol}>
              <Text style={styles.colHeading}>Product</Text>
              {ROLES.map((role) => (
                <Pressable key={role} onPress={() => onSelectRole(role)}>
                  <Text style={styles.link}>{roleContent[role].tabLabel}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.linkCol}>
              <Text style={styles.colHeading}>Legal</Text>
              {LEGAL_LINKS.map((l) => (
                <Link key={l.href} href={l.href} style={styles.link}>
                  {l.label}
                </Link>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.bottomBar}>
          <Text style={styles.footerText}>© {new Date().getFullYear()} Kicko. All rights reserved.</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  inner: { maxWidth: 1040, width: '100%', alignSelf: 'center', paddingHorizontal: 24 },

  topRow: { flexDirection: 'row', paddingTop: 48, paddingBottom: 36, gap: 56 },
  topRowNarrow: { flexDirection: 'column', paddingTop: 36, paddingBottom: 28, gap: 28 },

  brandCol: { flex: 1.1, maxWidth: 300, gap: 12 },
  brandColNarrow: { maxWidth: '100%' },
  logoLink: { alignSelf: 'flex-start' },
  tagline: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19, color: colors.textSoft },

  linkCols: { flex: 1, flexDirection: 'row', gap: 40 },
  linkCol: { flex: 1, gap: 12 },
  colHeading: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, marginBottom: 4 },
  link: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },

  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerText: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
});
