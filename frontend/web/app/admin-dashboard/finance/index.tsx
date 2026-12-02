import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, FinanceOverview, VenueFinance } from '../../../src/lib/adminApi';
import { useAdminRole } from '../../../src/lib/adminRoleContext';
import { VenueFinanceList } from '../../../src/components/admin/VenueFinanceList';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { CeoOnlyNotice } from '../../../src/components/admin/CeoOnlyNotice';
import { LinkButton } from '../../../src/components/ui';

// Admin → Finance (CEO only): what Kicko itself has made. The service fee
// is Kicko's: it's never paid out or refunded (admin.controller.ts
// getFinanceOverview). Top: Kicko's earnings and where players' money went.
// Then the venues that earn Kicko the most.
// Gone: the four stat cards and the link cards.
// A plain admin who guesses the URL sees a notice; the backend enforces it.

const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const TOP = 5;

export default function AdminFinance() {
  const role = useAdminRole();
  const [finance, setFinance] = useState<FinanceOverview | null>(null);
  const [venues, setVenues] = useState<VenueFinance[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFinance(await adminApi.financeOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load finances.');
    }
    adminApi
      .financeByVenue()
      .then(({ venues }) => setVenues(venues))
      .catch(() => setVenues([]));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (role === 'ceo') load();
    }, [role, load]),
  );

  if (role !== 'ceo') return <CeoOnlyNotice />;
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!finance) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const ownersShare = finance.totalRevenue - finance.platformProfit;
  const steps = [
    { label: 'Players paid', value: finance.totalRevenue, note: 'Slot prices plus Kicko’s fee' },
    { label: 'Owners’ share', value: ownersShare, note: 'The slot prices' },
    { label: 'Paid out to owners so far', value: finance.totalPayouts, note: 'Sent to owners’ M-Pesa' },
    { label: 'Refunded to players', value: finance.totalRefunded, note: 'Slot price only; the fee is kept' },
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Finance</Text>
      <Text style={styles.subtitle}>What Kicko itself has made. Only CEOs see this page.</Text>

      <View style={styles.hero}>
        <Text style={styles.label}>Kicko’s earnings, all time</Text>
        <Text style={styles.big}>{kes(finance.platformProfit)}</Text>
        <Text style={styles.heroSub}>Service fees on paid bookings. Kicko keeps these even when a booking is refunded.</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.secTitle}>Where players’ money went</Text>
        <View style={styles.list}>
          {steps.map((s, i) => (
            <View key={s.label} style={[styles.row, i < steps.length - 1 && styles.sep]}>
              <View style={styles.main}>
                <Text style={styles.rowTitle}>{s.label}</Text>
                {s.note ? <Text style={styles.sub}>{s.note}</Text> : null}
              </View>
              <Text style={styles.amount}>{kes(s.value)}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Top venues for Kicko</Text>
          {venues && venues.length > TOP && (
            <LinkButton href="/admin-dashboard/finance/venues" label={`All ${venues.length} venues`} style={{ alignSelf: 'center' }} />
          )}
        </View>
        {venues === null ? (
          <KickoLoader inline />
        ) : venues.length === 0 ? (
          <Text style={styles.sub}>No paid bookings yet.</Text>
        ) : (
          <VenueFinanceList venues={venues.slice(0, TOP)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2, marginBottom: 16 },

  hero: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  big: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.text, marginTop: 2 },
  heroSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 4, lineHeight: 17 },

  section: { marginTop: 26, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  seeAll: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  main: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },
  amount: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
});
