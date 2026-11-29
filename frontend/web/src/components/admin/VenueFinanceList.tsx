import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import type { VenueFinance } from '../../lib/adminApi';

// Venues ranked by the fees Kicko earned there, with each one's share as a
// bar. Used on Finance (top few) and Finance → All venues (everything).

const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

export function VenueFinanceList({ venues }: { venues: VenueFinance[] }) {
  const total = venues.reduce((s, v) => s + v.platformProfit, 0);
  return (
    <View style={styles.list}>
      {venues.map((v, i) => {
        const pct = total > 0 ? Math.round((v.platformProfit / total) * 100) : 0;
        return (
          <Link key={v.venueId} href={`/admin-dashboard/venues/${v.venueId}` as any} asChild>
            <Pressable style={StyleSheet.flatten([styles.row, i < venues.length - 1 && styles.sep])}>
              <View style={styles.top}>
                <Text style={styles.rank}>{i + 1}</Text>
                <View style={styles.main}>
                  <Text style={styles.name} numberOfLines={1}>
                    {v.venueName}
                  </Text>
                  <Text style={styles.sub}>
                    {v.bookings} paid {v.bookings === 1 ? 'booking' : 'bookings'} · players paid {kes(v.totalRevenue)}
                  </Text>
                </View>
                <View style={styles.side}>
                  <Text style={styles.fee}>{kes(v.platformProfit)}</Text>
                  <Text style={styles.sub}>{pct}%</Text>
                </View>
              </View>
              <View style={styles.track}>
                <View style={[styles.bar, { width: `${pct}%` }]} />
              </View>
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rank: { width: 20, fontFamily: fonts.sansBold, fontSize: 13, color: colors.textSoft },
  main: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  side: { alignItems: 'flex-end' },
  fee: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden', marginLeft: 32 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
});
