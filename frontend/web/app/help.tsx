import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { apiFetch, colors, fonts, radius, supabase } from '@kicko/shared';
import { Logo } from '../src/components/Logo';
import { FaqAccordion } from '../src/components/FaqAccordion';
import { InstallGuide } from '../src/components/InstallGuide';
import { helpContent } from '../src/content/helpContent';
import type { Role } from '../src/content/roleContent';
import { resolveHomeRoute } from '../src/lib/roleRoute';
import { LinkButton } from '../src/components/ui';

// Help Center (/help): replaces the old dead "Help Center" / "Documentation"
// labels in the dashboards. Opens on the signed-in person's role (or
// ?role=player|owner|manager); the tabs switch between roles. Public: no
// sign-in needed to read it. Copy lives in src/content/helpContent.ts.

const ROLES: Role[] = ['player', 'owner', 'manager'];
const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as string[]).includes(r);

export default function Help() {
  const params = useLocalSearchParams<{ role?: string }>();
  const [role, setRole] = useState<Role>(isRole(params.role) ? params.role : 'player');
  const [home, setHome] = useState<string | null>(null);

  // Signed in? Open on their role and offer a way back to their dashboard.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      try {
        const { user } = await apiFetch<{ user: { role: string } }>('/api/account/me');
        if (cancelled) return;
        setHome(resolveHomeRoute(user.role));
        if (!isRole(params.role) && isRole(user.role)) setRole(user.role);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const content = helpContent[role];

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageInner}>
      <Head>
        <title>Help · Kicko</title>
      </Head>

      <View style={styles.nav}>
        <Link href="/" asChild>
          <Pressable accessibilityLabel="Kicko home">
            <Logo />
          </Pressable>
        </Link>
        <LinkButton href={(home ?? '/venues') as any} label={home ? 'Back to Kicko' : 'Browse venues'} style={{ alignSelf: 'center' }} />
      </View>

      <View style={styles.wrap}>
        <Text style={styles.eyebrow}>Help Center</Text>
        <Text style={styles.h1}>How can we help?</Text>

        <View style={styles.tabs} accessibilityRole="tablist">
          {ROLES.map((r) => {
            const on = r === role;
            return (
              <Pressable key={r} onPress={() => setRole(r)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{helpContent[r].tab}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.intro}>{content.intro}</Text>

        <InstallGuide key={role} role={role} content={content} />

        {content.topics.map((t) => (
          <View key={`${role}-${t.title}`} style={styles.topic}>
            <Text style={styles.h2}>{t.title}</Text>
            <FaqAccordion faqs={t.faqs} firstOpen={false} />
          </View>
        ))}

        <View style={styles.contact}>
          <Text style={styles.contactTitle}>Still stuck?</Text>
          <Text style={styles.contactBody}>Email us and a person will get back to you. Include your phone number and, if it’s about a game, the venue and time.</Text>
          <Pressable onPress={() => Linking.openURL('mailto:info@kicko-app.co.ke')} style={({ pressed }) => [styles.contactBtn, pressed && { opacity: 0.85 }]}>
            <Text style={styles.contactBtnText}>Email info@kicko-app.co.ke</Text>
          </Pressable>
          <View style={styles.legal}>
            <Link href="/terms" style={styles.legalLink}>
              Terms
            </Link>
            <Link href="/privacy" style={styles.legalLink}>
              Privacy
            </Link>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  pageInner: { paddingBottom: 64 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, maxWidth: 880, width: '100%', alignSelf: 'center' },
  navLink: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.accent },
  wrap: { maxWidth: 880, width: '100%', alignSelf: 'center', paddingHorizontal: 20, gap: 18 },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent, marginTop: 12 },
  h1: { fontFamily: fonts.serif, fontSize: 36, color: colors.text, letterSpacing: -0.5, marginTop: -10 },
  tabs: { flexDirection: 'row', gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4, alignSelf: 'flex-start' },
  tab: { paddingVertical: 9, paddingHorizontal: 18, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.bg },
  tabText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textSoft },
  tabTextOn: { color: colors.text },
  intro: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22, color: colors.textSoft, marginBottom: 6 },
  topic: { marginTop: 18 },
  h2: { fontFamily: fonts.serif, fontSize: 22, color: colors.text, letterSpacing: -0.3, marginBottom: 2 },
  contact: { marginTop: 28, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 22, gap: 10 },
  contactTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  contactBody: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 21, color: colors.textSoft },
  contactBtn: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20, marginTop: 4 },
  contactBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: '#fff' },
  legal: { flexDirection: 'row', gap: 18, marginTop: 6 },
  legalLink: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
