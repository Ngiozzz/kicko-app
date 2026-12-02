import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, PaymentsOverview } from '../../../src/lib/adminApi';
import { HeldPayouts } from '../../../src/components/admin/HeldPayouts';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { LinkButton } from '../../../src/components/ui';

// Admin → Payments: the money across Kicko, then payouts waiting for an
// admin's decision (HeldPayouts: pay the owner or refund the players), then
// links to the detail pages.
// Gone: the four stat cards and the big link cards.

const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

const LINKS = [
  { href: '/admin-dashboard/payments/transactions', title: 'Transactions', sub: 'Every payment, payout and refund' },
  { href: '/admin-dashboard/payments/sessions', title: 'Match sessions', sub: 'Shared games: how many fill, why some fail' },
  { href: '/admin-dashboard/payments/reliability', title: 'M-Pesa reliability', sub: 'Not measured yet' },
];

export default function AdminPayments() {
  const [money, setMoney] = useState<PaymentsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMoney(await adminApi.paymentsOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payments.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Payments</Text>
      <Text style={styles.subtitle}>Real money across every venue on Kicko.</Text>

      {error && <Text style={styles.error}>{error}</Text>}
      {!money && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : money ? (
        <View style={styles.card}>
          <Text style={styles.label}>Collected from players, all time</Text>
          <Text style={styles.big}>{kes(money.totalCollected)}</Text>
          <View style={styles.split}>
            <View style={styles.cell}>
              <Text style={styles.label}>Paid to owners</Text>
              <Text style={styles.mid}>{kes(money.paidOut)}</Text>
            </View>
            <View style={[styles.cell, styles.cellRight]}>
              <Text style={styles.label}>Refunded</Text>
              <Text style={styles.mid}>{kes(money.refunded)}</Text>
            </View>
          </View>
          {money.needsAttention > 0 && (
            <LinkButton href="/admin-dashboard/payments/transactions?filter=attention" variant="danger" label={`${money.needsAttention} ${money.needsAttention === 1 ? 'payment needs' : 'payments need'} a look`} />
          )}
        </View>
      ) : null}

      <HeldPayouts />

      <View style={styles.section}>
        <Text style={styles.secTitle}>More</Text>
        <View style={styles.list}>
          {LINKS.map((l, i) => (
            <Link key={l.href} href={l.href as any} asChild>
              <Pressable style={StyleSheet.flatten([styles.row, i < LINKS.length - 1 && styles.rowSep])}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{l.title}</Text>
                  <Text style={styles.rowSub}>{l.sub}</Text>
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 30, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2, marginBottom: 16 },

  card: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  big: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.text, marginTop: 2 },
  split: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
  cell: { flex: 1 },
  cellRight: { paddingLeft: 14, borderLeftWidth: 1, borderColor: colors.border },
  mid: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, marginTop: 2 },
  attention: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.danger, marginTop: 14 },

  section: { marginTop: 28, gap: 10 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  chev: { fontSize: 18, color: colors.textSoft },
});
