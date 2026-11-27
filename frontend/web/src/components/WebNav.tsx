import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Link, usePathname } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { Logo } from './Logo';
import { LandingMenu } from './LandingMenu';
import { Role, roleContent } from '../content/roleContent';
import { withRole } from '../lib/withRole';

const ROLES: Role[] = ['player', 'owner', 'manager'];

// Below this width the full row (logo + role tabs + three actions) doesn't
// fit on one line, so the nav collapses to logo + Sign in + menu and the
// role tabs move into the hero (see RoleSwitch, rendered by app/index.tsx).
export const NAV_COMPACT = 1040;
// Below this the brass "Browse venues" button also moves into the menu.
const NAV_PHONE = 600;

const TRANSITION = { transitionProperty: 'all', transitionDuration: '160ms', transitionTimingFunction: 'ease' } as const;

function RoleTab({ role, active, onPress, tight }: { role: Role; active: boolean; onPress: () => void; tight?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      role="tab"
      aria-selected={active}
      style={[styles.roleTab, tight && styles.roleTabTight, active && styles.roleTabActive]}
    >
      <Text numberOfLines={1} style={[styles.roleTabText, active && styles.roleTabTextActive]}>{roleContent[role].tabLabel}</Text>
    </Pressable>
  );
}

function LogoLink() {
  const [hovered, setHovered] = useState(false);
  return (
    <Link href="/" asChild>
      <Pressable onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}>
        <View style={[styles.logoWrap, hovered && styles.logoWrapHovered]}>
          <Logo />
        </View>
      </Pressable>
    </Link>
  );
}

function SignInLink({ role, next }: { role: Role; next?: string }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={withRole('/sign-in', role, next)} asChild>
      <Pressable onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}>
        <Text style={[styles.signInText, hovered && styles.signInTextHovered]}>Sign in</Text>
      </Pressable>
    </Link>
  );
}

// The header's brass button always browses venues: showing what's on
// Kicko comes before asking anyone to sign up. Players are only asked to
// create an account when they go to book a slot.
function NavCta() {
  const [hovered, setHovered] = useState(false);
  return (
    <Link href="/venues" asChild>
      <Pressable onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}>
        <View style={StyleSheet.flatten([styles.ctaBtn, hovered && styles.ctaBtnHovered])}>
          <Text style={styles.ctaText}>Browse venues</Text>
        </View>
      </Pressable>
    </Link>
  );
}

export function RoleSwitch({ activeRole, onSelectRole, fill }: { activeRole: Role; onSelectRole: (role: Role) => void; fill?: boolean }) {
  return (
    <View style={[styles.roleSwitch, fill && styles.roleSwitchFill]} role="tablist" aria-label="Choose your role">
      {ROLES.map((role) => (
        <View key={role} style={fill ? styles.roleTabFill : undefined}>
          <RoleTab role={role} active={activeRole === role} onPress={() => onSelectRole(role)} tight={fill} />
        </View>
      ))}
    </View>
  );
}

function MenuButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.menuBtn}
      accessibilityLabel={open ? 'Close menu' : 'Open menu'}
      aria-expanded={open}
    >
      <View style={[styles.menuBar, open && styles.menuBarTopOpen]} />
      <View style={[styles.menuBar, open && styles.menuBarHidden]} />
      <View style={[styles.menuBar, open && styles.menuBarBottomOpen]} />
    </Pressable>
  );
}

// Public nav for the landing page (see app/index.tsx). Sticky (position:
// sticky, web-only) so it's always reachable. On laptops it's one row with
// the role tabs in the middle; on tablets and phones it collapses to one
// short row (logo, Sign in, menu) so it doesn't eat the screen while
// scrolling, and the role tabs move into the hero instead.
// Also the header of the public venue pages: there it gets no
// onSelectRole (so no role tabs), a `next` path so signing in returns the
// visitor to the venue they were looking at, and `menuOnly` — logo + menu
// at every width, so browsing never shows a "Sign in" prompt up front
// (sign-in lives inside the menu, under "Already on Kicko?").
export function WebNav({
  activeRole = 'player',
  onSelectRole,
  next,
  menuOnly = false,
}: {
  activeRole?: Role;
  onSelectRole?: (role: Role) => void;
  next?: string;
  menuOnly?: boolean;
}) {
  // No point offering "Browse venues" on the venue list itself.
  const showCta = usePathname() !== '/venues';
  const { width } = useWindowDimensions();
  const compact = menuOnly || width < NAV_COMPACT;
  const phone = width < NAV_PHONE;
  const [menuOpen, setMenuOpen] = useState(false);
  const [barHeight, setBarHeight] = useState(64);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // Close the menu if the window grows into the laptop layout.
  useEffect(() => {
    if (!compact) setMenuOpen(false);
  }, [compact]);

  if (!compact) {
    return (
      <View style={styles.stickyBar}>
        <View style={styles.nav}>
          <LogoLink />
          {onSelectRole && <RoleSwitch activeRole={activeRole} onSelectRole={onSelectRole} />}
          <View style={styles.navActions}>
            <SignInLink role={activeRole} next={next} />
            {showCta && <NavCta />}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.stickyBar} onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
      <View style={[styles.nav, styles.navCompact]}>
        <LogoLink />
        <View style={styles.navActions}>
          {!phone && showCta && <NavCta />}
          <MenuButton open={menuOpen} onPress={() => setMenuOpen((o) => !o)} />
        </View>
      </View>
      {menuOpen && <LandingMenu role={activeRole} top={barHeight} onClose={closeMenu} next={next} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stickyBar: {
    position: 'sticky' as any,
    top: 0,
    zIndex: 30,
    width: '100%',
    backgroundColor: colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  nav: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    maxWidth: 1160,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingVertical: 14,
    gap: 16,
  },
  navCompact: { paddingHorizontal: 20, paddingVertical: 12 },

  logoWrap: { opacity: 1, ...TRANSITION },
  logoWrapHovered: { opacity: 0.75 },

  roleSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 4,
    gap: 2,
  },
  roleSwitchFill: { alignSelf: 'stretch' },
  roleTabFill: { flex: 1 },
  roleTabTight: { paddingHorizontal: 8 },
  roleTab: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: radius.pill, alignItems: 'center', ...TRANSITION },
  roleTabActive: { backgroundColor: colors.bg },
  roleTabText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.textSoft, ...TRANSITION },
  roleTabTextActive: { color: colors.text, fontFamily: fonts.sansSemiBold },

  navActions: { flexDirection: 'row', alignItems: 'center', gap: 20 },

  menuBtn: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 4, marginRight: -8 },
  menuBar: { width: 18, height: 2, borderRadius: 1, backgroundColor: colors.text, ...TRANSITION },
  menuBarTopOpen: { transform: [{ translateY: 6 }, { rotate: '45deg' }] },
  menuBarHidden: { opacity: 0 },
  menuBarBottomOpen: { transform: [{ translateY: -6 }, { rotate: '-45deg' }] },
  signInText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text, ...TRANSITION },
  signInTextHovered: { color: colors.accent },

  ctaBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignItems: 'center',
    ...TRANSITION,
  },
  ctaBtnHovered: { opacity: 0.85 },
  ctaText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
});
