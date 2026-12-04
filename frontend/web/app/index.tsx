import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Pressable, useWindowDimensions } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { WebNav, RoleSwitch, NAV_COMPACT } from '../src/components/WebNav';
import { Footer } from '../src/components/Footer';
import { FaqAccordion } from '../src/components/FaqAccordion';
import { SportIcon, Sport } from '../src/components/SportIcon';
import { Role, roleContent } from '../src/content/roleContent';
import { useFade } from '../src/lib/useFade';
import { withRole } from '../src/lib/withRole';
import { invitesApi, PublicInvite, saveOwnerInvite } from '../src/lib/invitesApi';

const NARROW = 900;

// Loosely scattered, not a tidy row — each icon at its own size/rotation,
// like pins on a board rather than a logo lockup. Static across roles,
// same as Thurfa's pitch-graphic SVG doesn't change per role either —
// only the text/CTAs swap.
const COLLAGE: { sport: Sport; size: number; top: number; left: number; rotate: string }[] = [
  { sport: 'football', size: 92, top: 10, left: 130, rotate: '-8deg' },
  { sport: 'basketball', size: 58, top: 128, left: 8, rotate: '11deg' },
  { sport: 'tennis', size: 50, top: 30, left: 268, rotate: '16deg' },
  { sport: 'padel', size: 56, top: 226, left: 196, rotate: '-13deg' },
  { sport: 'volleyball', size: 46, top: 244, left: 44, rotate: '7deg' },
  { sport: 'rugby', size: 48, top: 100, left: 220, rotate: '20deg' },
];

const COLLAGE_W = 360;
const COLLAGE_H = 330;

// Same collage at any size: drawn at its full 360x330 and scaled down, so
// the icons keep their positions relative to each other on phones.
function IconCollage({ scale = 1 }: { scale?: number }) {
  if (scale !== 1) {
    return (
      <View style={{ width: COLLAGE_W * scale, height: COLLAGE_H * scale, alignSelf: 'center' }}>
        <View style={{ width: COLLAGE_W, height: COLLAGE_H, transformOrigin: 'top left', transform: [{ scale }] } as any}>
          <IconCollage />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.collage}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Circle cx={180} cy={165} r={162} fill="none" stroke="rgba(192,138,62,0.16)" strokeWidth={2} />
        <Circle cx={180} cy={165} r={130} fill="none" stroke="rgba(30,33,38,0.06)" strokeWidth={1} />
      </Svg>
      {COLLAGE.map(({ sport, size, top, left, rotate }) => (
        <View key={sport} style={[styles.collageIcon, { top, left, transform: [{ rotate }] }]}>
          <SportIcon sport={sport} size={size} />
        </View>
      ))}
    </View>
  );
}

function HowItWorks({ role, narrow }: { role: Role; narrow: boolean }) {
  const { stepsTitle, steps } = roleContent[role];
  return (
    <View style={styles.stepsWrap}>
      <Text style={styles.sectionTitle}>{stepsTitle}</Text>
      <View style={[styles.steps, narrow && styles.stepsNarrow]}>
        {steps.map((step, i) => (
          <View key={step.title} style={[styles.step, !narrow && styles.stepWide]}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepTitle}>{step.title}</Text>
            <Text style={styles.stepBody}>{step.body}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function CtaButton({ role, kind }: { role: Role; kind: 'primary' | 'secondary' }) {
  const cta = roleContent[role][kind];
  if (!cta) return null;
  const solid = kind === 'primary';

  if ('comingSoon' in cta) {
    return (
      <View style={[styles.btnBase, solid ? styles.comingSoonSolid : styles.comingSoonGhost]}>
        <Text style={solid ? styles.comingSoonSolidText : styles.comingSoonGhostText}>{cta.text}</Text>
      </View>
    );
  }

  if ('external' in cta) {
    return (
      <Link href={cta.external as any} target="_blank" asChild>
        <Pressable style={StyleSheet.flatten([styles.btnBase, solid ? styles.primaryBtn : styles.secondaryBtn])}>
          <Text style={solid ? styles.primaryBtnText : styles.secondaryBtnText}>{cta.text}</Text>
        </Pressable>
      </Link>
    );
  }

  // Carry the role forward so /sign-in or /sign-up shows the right copy.
  const href = withRole(cta.href, role);

  // expo-router's <Link asChild> forwards props through <Slot> onto its
  // direct child, which can't take an array of styles — flatten first.
  return (
    <Link href={href} asChild>
      <Pressable style={StyleSheet.flatten([styles.btnBase, solid ? styles.primaryBtn : styles.secondaryBtn])}>
        <Text style={solid ? styles.primaryBtnText : styles.secondaryBtnText}>{cta.text}</Text>
      </Pressable>
    </Link>
  );
}

export default function Landing() {
  const { width } = useWindowDimensions();
  const narrow = width < NARROW;
  const compactNav = width < NAV_COMPACT;
  const phone = width < 600;
  const { for: forParam, invite: inviteParam } = useLocalSearchParams<{ for?: string; invite?: string }>();
  const startRole = ({ players: 'player', owners: 'owner', managers: 'manager' } as const)[forParam as 'players'] ?? 'player';
  const [activeRole, setActiveRole] = useState<Role>(startRole);
  const scrollRef = useRef<ScrollView>(null);
  const data = roleContent[activeRole];
  const fade = useFade(activeRole);

  // A player's "Invite the owner" link: say who sent it, and keep the code
  // so the venue the owner lists later is linked to the invite.
  const [invite, setInvite] = useState<PublicInvite | null>(null);
  useEffect(() => {
    if (typeof inviteParam !== 'string' || !inviteParam) return;
    let cancelled = false;
    invitesApi
      .publicGet(inviteParam)
      .then(({ invite }) => {
        if (cancelled) return;
        saveOwnerInvite(inviteParam);
        setInvite(invite);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inviteParam]);


  function handleSelectRole(role: Role) {
    setActiveRole(role);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  return (
    <ScrollView ref={scrollRef} style={styles.root} contentContainerStyle={styles.rootContent}>
      <WebNav activeRole={activeRole} onSelectRole={handleSelectRole} />

      {/* Hero: content swaps per role tab (see roleContent.ts) instead of
          scrolling to a different section — same interaction Thurfa's
          role switcher uses, rebuilt in Kicko's own design language. */}
      <View style={[styles.hero, narrow && styles.heroNarrow]}>
        <View style={[styles.heroCopy, narrow && styles.heroCopyNarrow]}>
          {/* On tablets and phones the nav is too narrow for the role tabs, so they sit here */}
          {compactNav && (
            <View style={styles.heroRoleSwitch}>
              <RoleSwitch activeRole={activeRole} onSelectRole={handleSelectRole} fill={phone} />
            </View>
          )}
          {invite && activeRole === 'owner' && (
            <View style={styles.inviteBanner}>
              <Text style={styles.inviteBannerText}>
                <Text style={styles.inviteBannerStrong}>{invite.inviter_first_name ?? 'A player'} invited you.</Text> They play at {invite.venue_name} and want to book it on Kicko.
              </Text>
            </View>
          )}
          <View style={fade}>
          <Text style={styles.eyebrow}>{data.eyebrow}</Text>
          <Text style={[styles.heroTitle, narrow && styles.heroTitleNarrow]}>
            {data.headlineLines[0]}
            {'\n'}
            {data.headlineLines[1]}
            {'\n'}
            <Text style={styles.heroTitleAccent}>{data.headlineLines[2]}</Text>
          </Text>
          <Text style={styles.heroSubtitle}>{data.sub}</Text>
          <View style={styles.heroActions}>
            <CtaButton role={activeRole} kind="primary" />
            {/* Phones get one clear button per tab; the second one lives in the header menu there. */}
            {!phone && <CtaButton role={activeRole} kind="secondary" />}
          </View>
          </View>
        </View>
        <IconCollage scale={phone ? 0.6 : narrow ? 0.8 : 1} />
      </View>

      <View style={fade}>
        <HowItWorks role={activeRole} narrow={narrow} />
      </View>

      {/* FAQ: kicker + intro swap per role, heading stays put */}
      <View style={[styles.faqWrap, fade]}>
        <Text style={styles.faqKicker}>{data.faqKicker}</Text>
        <Text style={styles.sectionTitle}>What people ask</Text>
        <Text style={styles.faqSubtitle}>{data.faqIntro}</Text>
        <FaqAccordion faqs={data.faqs} />
      </View>

      <Footer onSelectRole={handleSelectRole} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  rootContent: { flexGrow: 1 },

  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 1160,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 24,
    paddingTop: 56,
    paddingBottom: 72,
    gap: 40,
  },
  heroNarrow: { flexDirection: 'column', alignItems: 'stretch', paddingTop: 28, paddingBottom: 48, gap: 32 },
  heroRoleSwitch: { alignItems: 'flex-start', marginBottom: 28 },
  heroCopy: { flex: 1, maxWidth: 520 },
  heroCopyNarrow: { maxWidth: '100%' },
  inviteBanner: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 20 },
  inviteBannerText: { fontFamily: fonts.sans, fontSize: 14.5, lineHeight: 21, color: colors.text },
  inviteBannerStrong: { fontFamily: fonts.sansBold },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.accent, marginBottom: 12 },
  heroTitle: { fontFamily: fonts.serif, fontSize: 52, lineHeight: 57, color: colors.text, marginBottom: 16 },
  heroTitleNarrow: { fontSize: 38, lineHeight: 43 },
  heroTitleAccent: { color: colors.accent },
  heroSubtitle: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 24, color: colors.textSoft, marginBottom: 28 },
  heroActions: { flexDirection: 'row', gap: 14, flexWrap: 'wrap' },

  collage: { width: 360, height: 330 },
  collageIcon: { position: 'absolute' },

  btnBase: { borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 24, alignSelf: 'flex-start' },
  primaryBtn: { backgroundColor: colors.accent },
  primaryBtnText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.accentText },
  secondaryBtn: { borderWidth: 1.5, borderColor: colors.border, backgroundColor: 'transparent' },
  secondaryBtnText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  comingSoonSolid: { backgroundColor: colors.accentSoft },
  comingSoonSolidText: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.accent },
  comingSoonGhost: { borderWidth: 1.5, borderColor: colors.border },
  comingSoonGhostText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },

  stepsWrap: { maxWidth: 1160, alignSelf: 'center', width: '100%', paddingHorizontal: 24, paddingBottom: 64 },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 33, color: colors.text, marginBottom: 8 },
  steps: { flexDirection: 'row', gap: 16, marginTop: 16 },
  stepsNarrow: { flexDirection: 'column', gap: 12 },
  step: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 22 },
  stepWide: { flex: 1 },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stepNumberText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accent },
  stepTitle: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, marginBottom: 6 },
  stepBody: { fontFamily: fonts.sans, fontSize: 14.5, lineHeight: 22, color: colors.textSoft },

  faqWrap: { maxWidth: 880, alignSelf: 'center', width: '100%', paddingHorizontal: 24, paddingBottom: 56 },
  faqKicker: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.accent, marginBottom: 8 },
  faqSubtitle: { fontFamily: fonts.sans, fontSize: 14.5, lineHeight: 22, color: colors.textSoft, marginBottom: 12 },
});
