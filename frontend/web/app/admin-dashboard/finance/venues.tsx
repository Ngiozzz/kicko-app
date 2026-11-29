import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, fonts } from '@kicko/shared';
import { adminApi, VenueFinance } from '../../../src/lib/adminApi';
import { useAdminRole } from '../../../src/lib/adminRoleContext';
import { VenueFinanceList } from '../../../src/components/admin/VenueFinanceList';
import { CeoOnlyNotice } from '../../../src/components/admin/CeoOnlyNotice';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Finance → All venues (CEO only): every venue with a paid booking,
// ranked by the fees Kicko earned there. Same rows as Finance's top list.
// Gone: the four-column table.

export default function FinanceByVenue() {
  const role = useAdminRole();
  const [venues, setVenues] = useState<VenueFinance[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { venues } = await adminApi.financeByVenue();
      setVenues(venues);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the venue breakdown.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (role === 'ceo') load();
    }, [role, load]),
  );

  if (role !== 'ceo') return <CeoOnlyNotice />;

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Venues by Kicko’s earnings</Text>
      <Text style={styles.subtitle}>Every venue with a paid booking, most fees earned first.</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {venues === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : venues && venues.length === 0 ? (
        <Text style={styles.subtitle}>No paid bookings yet.</Text>
      ) : venues ? (
        <VenueFinanceList venues={venues} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2, marginBottom: 16 },
});
