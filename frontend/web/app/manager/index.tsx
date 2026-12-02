import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { venuesApi, Venue } from '../../src/lib/venuesApi';
import { bookingsApi, Booking } from '../../src/lib/bookingsApi';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import { DaySchedule, kindLabel } from '../../src/components/venue/DaySchedule';
import { formatKenyaDate, kenyaToday, localDate } from '../../src/lib/slots';
import { useNow } from '../../src/components/TimePicker';
import { KickoLoader } from '../../src/components/KickoLoader';
import { LinkButton } from '../../src/components/ui';

// Manager Home: the pitch today. A manager runs one venue, so this is
// built around "what's on today and who do I check in?":
//   1. Hi + venue + date
//   2. Today, hour by hour, with match-code check-in on each game
//   3. Coming up: the next games after today
//   4. The venue: hours, prices, status; this month's games and takings
// Gone: the four stat cards and the flat "recent bookings" list.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const isPaid = (b: Booking) => b.payment_status === 'paid' || b.payment_status === 'partially_refunded';

function dayWord(date: string): string {
  const tomorrow = localDate(new Date(Date.now() + 24 * 3600 * 1000));
  if (date === tomorrow) return 'Tomorrow';
  return formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}

export default function ManagerHome() {
  const now = useNow();
  const [name, setName] = useState<string | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [noVenue, setNoVenue] = useState(false);

  const load = useCallback(async () => {
    try {
      const { user } = await apiFetch<{ user: { name: string | null; venue_id: string | null } }>('/api/account/me');
      setName(user.name);
      if (!user.venue_id) {
        setNoVenue(true);
        return;
      }
      const [venueRes, bookingsRes] = await Promise.all([venuesApi.get(user.venue_id), bookingsApi.venue()]);
      setVenue(venueRes.venue);
      setBookings(bookingsRes.bookings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your venue.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const today = kenyaToday();
  const first = name?.trim().split(/\s+/)[0];

  if (noVenue) {
    return (
      <View style={styles.page}>
        <Text style={styles.hello}>{first ? `Hi ${first}` : 'Hi there'}</Text>
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No venue yet</Text>
          <Text style={styles.emptySub}>Your venue owner hasn't put you in charge of a venue. Ask them to pick one for you on their Managers page.</Text>
        </View>
      </View>
    );
  }

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!venue) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const live = bookings.filter((b) => b.status !== 'cancelled');
  const todays = live.filter((b) => localDate(new Date(b.start_at)) === today);
  const nextToday = todays.filter((b) => new Date(b.start_at).getTime() > now).sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
  const needCode = todays.filter((b) => b.checkin?.state === 'open').length;
  const comingUp = live
    .filter((b) => localDate(new Date(b.start_at)) > today)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .slice(0, 5);
  const month = today.slice(0, 7);
  const monthGames = live.filter((b) => localDate(new Date(b.start_at)).startsWith(month));
  const monthTakings = monthGames.filter(isPaid).reduce((s, b) => s + b.subtotal, 0);

  return (
    <View style={styles.page}>
      <Text style={styles.hello}>{first ? `Hi ${first}` : 'Hi there'}</Text>
      <Text style={styles.date}>
        {venue.name} · {formatKenyaDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>

      {venue.status !== 'verified' && (
        <Text style={styles.note}>{venue.status === 'suspended' ? 'This venue is suspended, so players can’t book it right now.' : 'This venue is waiting for Kicko’s approval, so players can’t book it yet.'}</Text>
      )}

      {/* Today */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Today</Text>
          <Text style={styles.secMeta}>
            {todays.length === 0 ? 'No games' : `${todays.length} ${todays.length === 1 ? 'game' : 'games'}`}
            {nextToday ? ` · next ${timeOf(nextToday.start_at)}` : ''}
          </Text>
        </View>
        {needCode > 0 && (
          <Text style={styles.codeNote}>
            {needCode === 1 ? 'A game needs' : `${needCode} games need`} checking in. Ask the players for their 6-digit match code and type it in below.
          </Text>
        )}
        <DaySchedule venue={venue} date={today} bookings={bookings} now={now} checkIn onChanged={load} />
      </View>

      {/* Coming up */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Coming up</Text>
          <LinkButton href="/manager/bookings" label="All bookings" style={{ alignSelf: 'center' }} />
        </View>
        {comingUp.length === 0 ? (
          <Text style={styles.emptyText}>Nothing booked after today yet.</Text>
        ) : (
          <View style={styles.list}>
            {comingUp.map((b, i) => (
              <View key={b.id} style={[styles.row, i < comingUp.length - 1 && styles.rowSep]}>
                <View style={styles.when}>
                  <Text style={styles.whenDay}>{dayWord(localDate(new Date(b.start_at)))}</Text>
                  <Text style={styles.whenTime}>
                    {timeOf(b.start_at)}–{timeOf(b.end_at)}
                  </Text>
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {b.is_walk_in ? 'Walk-in' : (b.player?.name ?? 'Player')}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {kindLabel(b)}
                  </Text>
                </View>
                {b.status === 'pending_payment' && <Text style={styles.unpaid}>Not paid yet</Text>}
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Venue */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Your venue</Text>
        <View style={styles.card}>
          <View style={styles.venueHead}>
            <View style={styles.venueIcon}>
              <SportIcon sport={venue.sport as Sport} size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle}>{venue.name}</Text>
              <Text style={styles.rowSub}>{venue.location}</Text>
            </View>
          </View>
          <View style={styles.kv}>
            <Text style={styles.k}>Open</Text>
            <Text style={styles.v}>
              {venue.opening_time.slice(0, 5)}–{venue.closing_time.slice(0, 5)} every day
            </Text>
          </View>
          <View style={styles.kv}>
            <Text style={styles.k}>Price per hour</Text>
            <Text style={styles.v}>
              KES {Math.min(venue.price_off_peak, venue.price_peak).toLocaleString()}–{Math.max(venue.price_off_peak, venue.price_peak).toLocaleString()}
            </Text>
          </View>
          <View style={styles.kv}>
            <Text style={styles.k}>Games in {formatKenyaDate(today, { month: 'long' })}</Text>
            <Text style={styles.v}>{monthGames.length}</Text>
          </View>
          <View style={[styles.kv, styles.kvLast]}>
            <Text style={styles.k}>Takings in {formatKenyaDate(today, { month: 'long' })}</Text>
            <Text style={styles.v}>{kes(monthTakings)}</Text>
          </View>
        </View>
        <Text style={styles.hint}>Only the owner can change prices, hours or photos.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  hello: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  date: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  note: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text, backgroundColor: colors.surface2, padding: 12, borderRadius: radius.md, overflow: 'hidden', marginTop: 14 },

  empty: { marginTop: 16, padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  section: { marginTop: 24, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secMeta: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  seeAll: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  codeNote: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accentText, backgroundColor: colors.accent, padding: 12, borderRadius: radius.md, overflow: 'hidden', lineHeight: 18 },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  when: { width: 92 },
  whenDay: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text },
  whenTime: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  unpaid: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: colors.accentText, backgroundColor: colors.accent, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },

  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14 },
  venueHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border },
  venueIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
});
