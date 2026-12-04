import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi } from '../../../../src/lib/adminApi';
import { Booking } from '../../../../src/lib/bookingsApi';
import { formatKenyaDate, localDate } from '../../../../src/lib/slots';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { MPESA_CODE_FONT } from '../../../../src/lib/mpesaCode';

// Admin → Payments → Transactions: every paid booking on Kicko, grouped by
// month. Each line: venue, date, player; what the player paid and Kicko's
// fee; where the owner's payout is. Search plus filter chips.
// ?filter=attention (from the overview) opens "Needs attention".
// Each line opens the full story of that transaction (transactions/[id]).
// Gone: the seven-column table.

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short' });
const PAGE = 30;

type Filter = 'all' | 'attention' | 'waiting' | 'paid' | 'refund';
type Tone = 'good' | 'warn' | 'bad' | 'muted';

function payoutState(b: Booking): { key: Exclude<Filter, 'all'> | 'none'; label: string; tone: Tone } {
  const p = b.payouts?.[0];
  const refundPending = b.refunds?.some((r) => r.status === 'pending');
  if (refundPending) return { key: 'attention', label: 'Refund waiting', tone: 'bad' };
  if (p?.status === 'failed') return { key: 'attention', label: 'Payout failed', tone: 'bad' };
  if (p?.status === 'held') return { key: 'attention', label: 'Payout on hold', tone: 'bad' };
  if (b.refunds?.length) return { key: 'refund', label: 'Refunded', tone: 'muted' };
  if (p?.status === 'paid') return { key: 'paid', label: 'Paid out', tone: 'good' };
  if (p?.status === 'cancelled') return { key: 'refund', label: 'Refunded', tone: 'muted' };
  if (p) return { key: 'waiting', label: 'Waiting to pay out', tone: 'warn' };
  return { key: 'none', label: b.payment_status === 'unpaid' ? 'Not paid' : 'No payout', tone: 'muted' };
}

export default function AdminTransactions() {
  const { filter: param } = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(param === 'attention' ? 'attention' : 'all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { bookings } = await adminApi.listTransactions();
      setBookings(bookings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load transactions.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = [...(bookings ?? [])].sort((a, b) => b.start_at.localeCompare(a.start_at)).map((b) => ({ b, s: payoutState(b) }));
  const count = (f: Filter) => (f === 'all' ? all.length : all.filter((x) => x.s.key === f).length);
  const q = query.trim().toLowerCase();
  const visible = all.filter((x) => (filter === 'all' || x.s.key === filter) && (!q || [x.b.venue?.name, x.b.player?.name, x.b.player?.email, ...(x.b.mpesa_codes ?? [])].some((v) => v?.toLowerCase().includes(q))));
  const page = visible.slice(0, shown);
  const months: { key: string; items: typeof page }[] = [];
  for (const x of page) {
    const key = localDate(new Date(x.b.start_at)).slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.key === key) last.items.push(x);
    else months.push({ key, items: [x] });
  }

  const FILTERS: [Filter, string][] = [
    ['all', 'All'],
    ['attention', 'Needs attention'],
    ['waiting', 'Waiting to pay out'],
    ['paid', 'Paid out'],
    ['refund', 'Refunds'],
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Transactions</Text>
      <Text style={styles.subtitle}>The player pays the slot price plus Kicko's fee. The owner gets the slot price after the game.</Text>

      <TextInput value={query} onChangeText={(v) => (setQuery(v), setShown(PAGE))} placeholder="Search venue, player or M-Pesa code" placeholderTextColor={colors.textSoft} style={styles.search} autoCapitalize="none" />
      <View style={styles.chips}>
        {FILTERS.map(([key, label]) => {
          const on = filter === key;
          const n = bookings ? count(key) : 0;
          return (
            <Pressable key={key} onPress={() => (setFilter(key), setShown(PAGE))} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {label} <Text style={[styles.chipCount, key === 'attention' && n > 0 && styles.red]}>{bookings ? n : ''}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {bookings === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>{q ? `Nothing matches "${query.trim()}".` : filter === 'attention' ? 'Nothing needs attention.' : 'No transactions here yet.'}</Text>
      ) : (
        months.map((m) => (
          <View key={m.key} style={styles.month}>
            <Text style={styles.monthTitle}>{formatKenyaDate(`${m.key}-15`, { month: 'long', year: 'numeric' })}</Text>
            <View style={styles.list}>
              {m.items.map(({ b, s }, i) => (
                <Link key={b.id} href={`/admin-dashboard/payments/transactions/${b.id}` as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.row, i < m.items.length - 1 && styles.rowSep])}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {b.venue?.name ?? 'Venue'}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {dateOf(b.start_at)} · {b.is_walk_in ? 'Walk-in' : (b.player?.name ?? 'Player')}
                    </Text>
                    <Text style={styles.rowSub}>
                      Owner {kes(b.subtotal)} · Kicko fee {kes(b.service_fee)}
                    </Text>
                    {(b.mpesa_codes?.length ?? 0) > 0 && (
                      <Text style={styles.rowCode} selectable>
                        M-Pesa <Text style={styles.rowCodeValue}>{b.mpesa_codes!.join(', ')}</Text>
                      </Text>
                    )}
                  </View>
                  <View style={styles.side}>
                    <Text style={styles.amount}>{kes(b.total_amount)}</Text>
                    <Text style={[styles.pill, s.tone === 'good' ? styles.pillGood : s.tone === 'warn' ? styles.pillWarn : s.tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{s.label}</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
                </Link>
              ))}
            </View>
          </View>
        ))
      )}
      {visible.length > shown && (
        <Pressable onPress={() => setShown((n) => n + PAGE)} style={styles.more}>
          <Text style={styles.moreText}>Show more ({visible.length - shown} left)</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  empty: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, paddingVertical: 20 },
  red: { color: colors.danger, fontFamily: fonts.sansBold },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, marginBottom: 14, lineHeight: 18 },
  search: { fontFamily: fonts.sans, fontSize: 14, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 16, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  chipCount: { fontFamily: fonts.sans, color: colors.textSoft },
  month: { marginTop: 16, gap: 8 },
  monthTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  rowCode: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  rowCodeValue: { fontFamily: MPESA_CODE_FONT, fontWeight: '600', color: colors.text, letterSpacing: 0.3 },
  side: { alignItems: 'flex-end', gap: 5 },
  amount: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },
  chev: { fontSize: 18, color: colors.textSoft },
  more: { alignSelf: 'center', marginTop: 14, paddingVertical: 10, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  moreText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
});
