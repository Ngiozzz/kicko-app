import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { settingsApi, PlatformSettings } from '../../../src/lib/settingsApi';

// Admin → Settings: grouped list, each line showing what's set right now so
// you can check the rules without opening every page.
// Gone: the six big link cards with arrows.

const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

function summaries(s: PlatformSettings | null) {
  if (!s) return { fees: 'Fee added to each booking', refunds: 'How much players get back', windows: 'Timings for shared games and match codes' };
  const fees = s.service_fee_tiers.map((t) => t.fee);
  const refunds = [...s.refund_tiers].sort((a, b) => b.min_hours - a.min_hours);
  return {
    fees: `${s.service_fee_tiers.length} ${s.service_fee_tiers.length === 1 ? 'tier' : 'tiers'} · ${kes(Math.min(...fees))}–${kes(Math.max(...fees))} per booking`,
    refunds: refunds.length ? `${refunds.map((r) => `${r.pct}% from ${r.min_hours}h`).join(', ')} · walk-ins ${s.walk_in_refund_pct}%` : `Walk-ins ${s.walk_in_refund_pct}%`,
    windows: `Join ${s.session_join_window_minutes} min · pay ${s.session_pay_window_minutes} min · ${s.session_max_per_side} a side`,
  };
}

export default function AdminSettings() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  useFocusEffect(
    useCallback(() => {
      settingsApi
        .get()
        .then(({ settings }) => setSettings(settings))
        .catch(() => {});
    }, []),
  );

  const sum = summaries(settings);
  const GROUPS: { title: string; sub?: string; items: { href: string; title: string; sub: string }[] }[] = [
    { title: 'Your account', items: [{ href: '/admin-dashboard/settings/role', title: 'Profile', sub: 'Name, phone, password, sign out of all devices' }] },
    {
      title: 'Rules for the whole platform',
      sub: 'Changes apply to everyone straight away.',
      items: [
        { href: '/admin-dashboard/settings/fees', title: 'Service fees', sub: sum.fees },
        { href: '/admin-dashboard/settings/refunds', title: 'Cancellation refunds', sub: sum.refunds },
        { href: '/admin-dashboard/settings/windows', title: 'Match windows', sub: sum.windows },
      ],
    },
    {
      title: 'Communication and system',
      items: [
        { href: '/admin-dashboard/settings/emails', title: 'Email templates', sub: 'What every automatic email says' },
        { href: '/admin-dashboard/settings/logs', title: 'Server logs', sub: 'Recent errors and warnings' },
      ],
    },
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Settings</Text>
      {GROUPS.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle}>{g.title}</Text>
          {g.sub ? <Text style={styles.groupSub}>{g.sub}</Text> : null}
          <View style={styles.list}>
            {g.items.map((it, i) => (
              <Link key={it.href} href={it.href as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.row, i < g.items.length - 1 && styles.sep])}>
                  <View style={styles.main}>
                    <Text style={styles.rowTitle}>{it.title}</Text>
                    <Text style={styles.rowSub}>{it.sub}</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 760 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  group: { marginTop: 22, gap: 6 },
  groupTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  groupSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  list: { marginTop: 4, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  main: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2, lineHeight: 17 },
  chev: { fontSize: 18, color: colors.textSoft },
});
