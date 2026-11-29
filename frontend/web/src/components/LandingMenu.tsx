import { ReactElement, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { OWNER_SHARE_TEXT, Role } from '../content/roleContent';
import { withRole } from '../lib/withRole';
import { HomeIcon, SearchIcon, VenuesIcon } from './owner/icons';

type IconProps = { size?: number; color: string };

function ChevronIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="m9 6 6 6-6 6" />
    </Svg>
  );
}

function ShareIcon({ size = 17, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M21 3 10 14" />
      <Path d="M21 3l-7 18-4-7-7-4 18-7z" />
    </Svg>
  );
}

type Item = {
  key: string;
  title: string;
  sub: string;
  href: string;
  external?: boolean;
  Icon: (p: IconProps) => ReactElement;
};

// What each landing tab offers in the menu, most useful first. Browse
// venues is always there: it's the site's headline action.
function itemsFor(role: Role): Item[] {
  const browse: Item = { key: 'browse', title: 'Browse venues', sub: 'See which slots are free near you', href: '/venues', Icon: SearchIcon };
  if (role === 'owner') {
    return [
      { key: 'dashboard', title: 'See the owner dashboard', sub: 'Sign in to manage your venues', href: withRole('/sign-in', 'owner'), Icon: HomeIcon },
      { key: 'list', title: 'List your venue', sub: 'Free to list. You keep the full slot price', href: withRole('/sign-up', 'owner'), Icon: VenuesIcon },
      browse,
    ];
  }
  if (role === 'manager') {
    return [
      {
        key: 'share',
        title: 'Send Kicko to your owner',
        sub: 'Opens WhatsApp with a short message',
        href: `https://wa.me/?text=${encodeURIComponent(OWNER_SHARE_TEXT)}`,
        external: true,
        Icon: ShareIcon,
      },
      browse,
    ];
  }
  return [browse];
}

// expo-router's <Link asChild> passes props through a Slot that can't take
// a style array or function, so hover state is tracked here and the style
// flattened before it's handed over.
function MenuRow({ item, onClose }: { item: Item; onClose: () => void }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={item.href as any} target={item.external ? '_blank' : undefined} asChild>
      <Pressable
        onPress={onClose}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, hovered && styles.rowActive])}
      >
        <View style={styles.rowIcon}>
          <item.Icon size={18} color={colors.accent} />
        </View>
        <View style={styles.rowCopy}>
          <Text style={styles.rowTitle}>{item.title}</Text>
          <Text style={styles.rowSub}>{item.sub}</Text>
        </View>
        <ChevronIcon color={colors.textSoft} />
      </Pressable>
    </Link>
  );
}

// The landing page's phone/tablet menu (opened from WebNav's menu button).
// Opens over the page under the header, with the page dimmed behind it;
// tapping outside or pressing Escape closes it.
export function LandingMenu({ role, top, onClose, next }: { role: Role; top: number; onClose: () => void; next?: string }) {
  const [signInHovered, setSignInHovered] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <View style={[styles.overlay, { top }]}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close menu" />
      <View style={styles.sheet} role="dialog" aria-label="Menu">
        <View style={styles.rows}>
          {itemsFor(role).map((item) => (
            <MenuRow key={item.key} item={item} onClose={onClose} />
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerLabel}>Already on Kicko?</Text>
          <Link href={withRole('/sign-in', role, next)} asChild>
            <Pressable
              onPress={onClose}
              onHoverIn={() => setSignInHovered(true)}
              onHoverOut={() => setSignInHovered(false)}
              style={StyleSheet.flatten([styles.signIn, signInHovered && styles.signInActive])}
            >
              <Text style={styles.signInText}>{role === 'manager' ? 'Manager sign in' : 'Sign in'}</Text>
            </Pressable>
          </Link>
          <View style={styles.legal}>
            <Link href="/terms" onPress={onClose} style={styles.legalLink}>
              Terms
            </Link>
            <Text style={styles.legalDot}>·</Text>
            <Link href="/privacy" onPress={onClose} style={styles.legalLink}>
              Privacy
            </Link>
          </View>
        </View>
      </View>
    </View>
  );
}

const ENTER = {
  animationKeyframes: [{ from: { opacity: 0, transform: [{ translateY: -8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }],
  animationDuration: '180ms',
  animationTimingFunction: 'ease-out',
} as any;

const FADE = {
  animationKeyframes: [{ from: { opacity: 0 }, to: { opacity: 1 } }],
  animationDuration: '180ms',
  animationTimingFunction: 'ease-out',
} as any;

const styles = StyleSheet.create({
  overlay: { position: 'fixed' as any, left: 0, right: 0, bottom: 0, zIndex: 40 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', ...FADE },
  sheet: {
    backgroundColor: colors.bg,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'flex-end',
    ...ENTER,
  },

  rows: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 10, borderRadius: radius.md },
  rowActive: { backgroundColor: colors.surface },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15.5, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: colors.textSoft },

  footer: { marginTop: 14, paddingTop: 16, paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 10 },
  footerLabel: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  signIn: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  signInActive: { borderColor: colors.accent },
  signInText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  legal: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 6 },
  legalLink: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  legalDot: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
});
