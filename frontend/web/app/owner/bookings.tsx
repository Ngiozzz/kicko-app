import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { bookingsApi, Booking } from '../../src/lib/bookingsApi';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import { CheckInControl } from '../../src/components/owner/CheckInControl';
import { KickoLoader } from '../../src/components/KickoLoader';
import { formatKenyaDate, kenyaToday, localDate } from '../../src/lib/slots';
import { useNow } from '../../src/components/TimePicker';

// Owner → Bookings. Three tabs (Upcoming / Past / Cancelled), a venue filter
// when there's more than one venue, games grouped under day headings, and
// match-code check-in right on the games that need it. Unpaid bookings show
// their pay-by time. ?filter=pending_payment (from Home's "not paid yet")
// opens Upcoming showing only unpaid ones.
// Gone: the four stat cards, the five wrapping status tabs, raw status words.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const dayOf = (b: Booking) => localDate(new Date(b.start_at));
const PAGE = 20;

type Tab = 'upcoming' | 'past' | 'cancelled';
type Tone = 'good' | 'warn' | 'bad' | 'muted';

function dayHeading(date: string): string {
  const today = kenyaToday();
  const tomorrow = localDate(new Date(Date.now() + 24 * 3600 * 1000));
  const yesterday = localDate(new Date(Date.now() - 24 * 3600 * 1000));
  if (date === today) return 'Today';
  if (date === tomorrow) return 'Tomorrow';
  if (date === yesterday) return 'Yesterday';
  return formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}

const kindLabel = (b: Booking) => (b.is_walk_in ? 'Walk-in' : b.booking_type === 'session' ? 'Match session' : b.booking_type === 'split' ? 'Split with friends' : 'Single booking');

function status(b: Booking, now: number): { label: string; tone: Tone } {
  if (b.status === 'cancelled') {
    const refunded = b.refund_amount ?? b.refunds?.reduce((s, r) => s + r.amount, 0) ?? 0;
    return { label: refunded > 0 ? `Cancelled · ${kes(refunded)} refunded` : 'Cancelled', tone: 'muted' };
  }
  if (b.status === 'pending_payment') return { label: 'Not paid yet', tone: 'warn' };
  if (new Date(b.end_at).getTime() <= now) return { label: 'Played', tone: 'muted' };
  if (new Date(b.start_at).getTime() <= now) return { label: 'On now', tone: 'good' };
  return { label: 'Paid', tone: 'good' };
}

function Pill({ label, tone }: { label: string; tone: Tone }) {
  return <Text style={[styles.pill, tone === 'good' ? styles.pillGood : tone === 'warn' ? styles.pillWarn : tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{label}</Text>;
}

function BookingCard({ b, now, onChanged }: { b: Booking; now: number; onChanged: () => void }) {
  const st = status(b, now);
  const hours = Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 3600000);
  // Check-in only matters from game day on; days ahead it would just say "opens near kick-off".
  const showCheckIn = !!b.checkin && b.status !== 'cancelled' && b.checkin.state !== 'not_required' && (b.checkin.state !== 'upcoming' || dayOf(b) === kenyaToday());
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.time}>
          <Text style={styles.timeStart}>{timeOf(b.start_at)}</Text>
          <Text style={styles.timeEnd}>{timeOf(b.end_at)}</Text>
        </View>
        <View style={styles.cardMain}>
          <Text style={styles.player} numberOfLines={1}>
            {b.is_walk_in ? 'Walk-in' : (b.player?.name ?? 'Player')}
          </Text>
          <View style={styles.venueLine}>
            <SportIcon sport={b.venue.sport as Sport} size={12} />
            <Text style={styles.venueText} numberOfLines={1}>
              {b.venue.name}
            </Text>
          </View>
          <Text style={styles.kind}>
            {kindLabel(b)} · {hours} {hours === 1 ? 'hour' : 'hours'}
          </Text>
        </View>
        <View style={styles.cardSide}>
          <Text style={[styles.amount, b.status === 'cancelled' && styles.amountStruck]}>{kes(b.subtotal)}</Text>
          {!showCheckIn && <Pill {...st} />}
        </View>
      </View>
      {b.status === 'pending_payment' && b.payment_deadline && (
        <Text style={styles.deadline}>Held for the player until {timeOf(b.payment_deadline)}. If they don't pay by then, the slot opens up again.</Text>
      )}
      {showCheckIn && <CheckInControl bookingId={b.id} checkin={b.checkin!} onCheckedIn={onChanged} />}
    </View>
  );
}

export default function OwnerBookings() {
  const { filter: filterParam } = useLocalSearchParams<{ filter?: string }>();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (filterParam === 'pending_payment') {
      setTab('upcoming');
      setUnpaidOnly(true);
    }
  }, [filterParam]);

  const load = useCallback(async () => {
    try {
      const { bookings } = await bookingsApi.venue();
      setBookings(bookings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load bookings.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = bookings ?? [];
  const venues = Array.from(new Map(all.map((b) => [b.venue.id, b.venue])).values()).sort((a, b) => a.name.localeCompare(b.name));
  const inVenue = all.filter((b) => !venueId || b.venue_id === venueId);
  const isUpcoming = (b: Booking) => b.status !== 'cancelled' && new Date(b.end_at).getTime() > now;
  const byTab: Record<Tab, Booking[]> = {
    upcoming: inVenue.filter(isUpcoming).sort((a, b) => a.start_at.localeCompare(b.start_at)),
    past: inVenue.filter((b) => b.status !== 'cancelled' && !isUpcoming(b)).sort((a, b) => b.start_at.localeCompare(a.start_at)),
    cancelled: inVenue.filter((b) => b.status === 'cancelled').sort((a, b) => b.start_at.localeCompare(a.start_at)),
  };
  const list = (tab === 'upcoming' && unpaidOnly ? byTab.upcoming.filter((b) => b.status === 'pending_payment') : byTab[tab]).slice(0, shown);
  const total = tab === 'upcoming' && unpaidOnly ? byTab.upcoming.filter((b) => b.status === 'pending_payment').length : byTab[tab].length;

  // Group under day headings, keeping the list's order.
  const groups: { date: string; items: Booking[] }[] = [];
  for (const b of list) {
    const d = dayOf(b);
    const last = groups[groups.length - 1];
    if (last && last.date === d) last.items.push(b);
    else groups.push({ date: d, items: [b] });
  }

  const pickTab = (t: Tab) => {
    setTab(t);
    setShown(PAGE);
    if (t !== 'upcoming') setUnpaidOnly(false);
  };

  const unpaidCount = byTab.upcoming.filter((b) => b.status === 'pending_payment').length;

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Bookings</Text>

      <View style={styles.tabs}>
        {(
          [
            ['upcoming', 'Upcoming'],
            ['past', 'Past'],
            ['cancelled', 'Cancelled'],
          ] as [Tab, string][]
        ).map(([key, label]) => {
          const on = tab === key;
          return (
            <Pressable key={key} onPress={() => pickTab(key)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
              <Text style={[styles.tabCount, on && styles.tabTextOn]}>{bookings ? byTab[key].length : ''}</Text>
            </Pressable>
          );
        })}
      </View>

      {venues.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.venueChips}>
          {[{ id: null as string | null, name: 'All venues' }, ...venues.map((v) => ({ id: v.id as string | null, name: v.name }))].map((v) => {
            const on = venueId === v.id;
            return (
              <Pressable
                key={v.id ?? 'all'}
                onPress={() => {
                  setVenueId(v.id);
                  setShown(PAGE);
                }}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{v.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {tab === 'upcoming' && unpaidCount > 0 && (
        <Pressable onPress={() => setUnpaidOnly((u) => !u)} style={[styles.unpaid, unpaidOnly && styles.unpaidOn]}>
          <View style={styles.unpaidDot} />
          <Text style={styles.unpaidText}>{unpaidOnly ? `Showing only the ${unpaidCount} not paid yet` : `${unpaidCount} not paid yet`}</Text>
          <Text style={styles.unpaidAction}>{unpaidOnly ? 'Show all' : 'Show only these'}</Text>
        </Pressable>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {bookings === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}

      {bookings && list.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{tab === 'upcoming' ? 'Nothing booked yet' : tab === 'past' ? 'No games played yet' : 'No cancellations'}</Text>
          <Text style={styles.emptySub}>
            {tab === 'upcoming' ? 'New bookings show up here the moment a player books.' : tab === 'past' ? 'Games move here once they finish.' : 'Bookings that players or Kicko cancel show up here, with any refund.'}
          </Text>
        </View>
      )}

      {groups.map((g) => {
        const paid = g.items.filter((b) => b.payment_status === 'paid' || b.payment_status === 'partially_refunded').reduce((s, b) => s + b.subtotal, 0);
        return (
          <View key={g.date} style={styles.group}>
            <View style={styles.groupHead}>
              <Text style={styles.groupTitle}>{dayHeading(g.date)}</Text>
              <Text style={styles.groupMeta}>
                {g.items.length} {g.items.length === 1 ? 'game' : 'games'}
                {tab !== 'cancelled' && paid > 0 ? ` · ${kes(paid)}` : ''}
              </Text>
            </View>
            <View style={styles.cards}>
              {g.items.map((b) => (
                <BookingCard key={b.id} b={b} now={now} onChanged={load} />
              ))}
            </View>
          </View>
        );
      })}

      {total > shown && (
        <Pressable onPress={() => setShown((s) => s + PAGE)} style={styles.more}>
          <Text style={styles.moreText}>Show more ({total - shown} left)</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text, marginBottom: 14 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  tabs: { flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: 12 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.accent },
  tabText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  tabTextOn: { color: colors.accentText },
  tabCount: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },

  venueChips: { gap: 8, paddingBottom: 12 },
  chip: { paddingVertical: 7, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },

  unpaid: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 6 },
  unpaidOn: { borderColor: colors.accent },
  unpaidDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  unpaidText: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  unpaidAction: { fontFamily: fonts.sansBold, fontSize: 12.5, color: colors.accent },

  empty: { marginTop: 10, padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },

  group: { marginTop: 18 },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  groupTitle: { fontFamily: fonts.serifMedium, fontSize: 17, color: colors.text },
  groupMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  cards: { gap: 8 },

  card: { padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  time: { width: 46, paddingTop: 1 },
  timeStart: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  timeEnd: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  cardMain: { flex: 1, minWidth: 0, gap: 1 },
  player: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  venueLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  venueText: { flex: 1, fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  kind: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  cardSide: { alignItems: 'flex-end', gap: 6, maxWidth: '45%' },
  amount: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  amountStruck: { color: colors.textSoft, textDecorationLine: 'line-through' },
  deadline: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderColor: colors.border, lineHeight: 17 },

  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden', textAlign: 'right' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },

  more: { alignSelf: 'center', marginTop: 18, paddingVertical: 10, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  moreText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
});
