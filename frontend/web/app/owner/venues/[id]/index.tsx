import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { venuesApi, Venue, VenueStats } from '../../../../src/lib/venuesApi';
import { bookingsApi, Booking } from '../../../../src/lib/bookingsApi';
import { managersApi, Manager } from '../../../../src/lib/managersApi';
import { useVenueReviews } from '../../../../src/lib/useVenueReviews';
import { StarRating } from '../../../../src/components/StarRating';
import { VenuePhotos } from '../../../../src/components/VenuePhotos';
import { Sport } from '../../../../src/components/SportIcon';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { useIsMobile } from '../../../../src/lib/useIsMobile';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { dateOptions, hourSlots, kenyaToday, localDate, slotRange } from '../../../../src/lib/slots';
import { useNow } from '../../../../src/components/TimePicker';

// Owner → one venue. Answers, top to bottom: what does it look like, is it
// live and who runs it, what's booked (day by day, hour by hour), how is it
// doing, what does it charge, what do players say, where does the money go.
// The old page was four stat cards and two links.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const isPaid = (b: Booking) => b.payment_status === 'paid' || b.payment_status === 'partially_refunded';

type Row =
  | { kind: 'game'; booking: Booking }
  | { kind: 'free'; from: number; to: number; past: boolean };

/** The day's hours as rows: each game once, runs of free hours merged. */
function dayRows(venue: Venue, date: string, games: Booking[], now: number): Row[] {
  const rows: Row[] = [];
  const shown = new Set<string>();
  for (const h of hourSlots(venue.opening_time, venue.closing_time)) {
    const { start, end } = slotRange(date, h);
    const game = games.find((b) => start < new Date(b.end_at) && end > new Date(b.start_at));
    if (game) {
      if (!shown.has(game.id)) {
        shown.add(game.id);
        rows.push({ kind: 'game', booking: game });
      }
      continue;
    }
    const past = start.getTime() < now;
    const last = rows[rows.length - 1];
    if (last && last.kind === 'free' && last.to === h && last.past === past) last.to = h + 1;
    else rows.push({ kind: 'free', from: h, to: h + 1, past });
  }
  return rows;
}

function gameStatus(b: Booking, now: number): { label: string; tone: 'good' | 'warn' | 'bad' | 'muted' } {
  if (b.status === 'pending_payment') return { label: 'Awaiting payment', tone: 'warn' };
  const st = b.checkin?.state;
  if (st === 'held' || st === 'holding') return { label: 'Payout on hold', tone: 'bad' };
  if (st === 'paid' || st === 'releasing') return { label: 'Match code in', tone: 'good' };
  if (now >= new Date(b.end_at).getTime()) return { label: 'Played', tone: 'muted' };
  if (now >= new Date(b.start_at).getTime()) return { label: 'On now', tone: 'good' };
  return { label: 'Paid', tone: 'good' };
}

const kindLabel = (b: Booking) => (b.is_walk_in ? 'Walk-in' : b.booking_type === 'session' ? 'Match session' : b.booking_type === 'split' ? 'Split with friends' : 'Single booking');

function payoutLine(v: Venue): string | null {
  if (!v.payout_type || !v.payout_number) return null;
  const n = v.payout_number.replace(/\s+/g, '');
  const masked = n.length > 5 ? `${n.slice(0, 4)} ••• ${n.slice(-3)}` : n;
  if (v.payout_type === 'phone') return `M-Pesa ${masked}`;
  if (v.payout_type === 'paybill') return `Paybill ${v.payout_number}${v.payout_account_ref ? ` · account ${v.payout_account_ref}` : ''}`;
  return `Till ${v.payout_number}`;
}

export default function VenueOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isMobile = useIsMobile();
  const now = useNow();
  const [venue, setVenue] = useState<Venue | null>(null);
  const [stats, setStats] = useState<VenueStats | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [date, setDate] = useState(kenyaToday());
  const { reviews, average, count } = useVenueReviews(id);

  const load = useCallback(async () => {
    try {
      const { venue, stats } = await venuesApi.get(id);
      setVenue(venue);
      setStats(stats);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this venue.');
    }
    bookingsApi
      .venue()
      .then(({ bookings }) => setBookings(bookings.filter((b) => b.venue_id === id)))
      .catch(() => {});
    managersApi
      .list()
      .then(({ managers }) => setManagers(managers.filter((m) => m.venue_id === id && !m.suspended)))
      .catch(() => {});
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(venue ? [{ label: 'Home', href: '/owner' }, { label: 'Venues', href: '/owner/venues' }, { label: venue.name }] : null);

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!venue) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const live = bookings.filter((b) => b.status !== 'cancelled');
  const dayGames = live.filter((b) => localDate(new Date(b.start_at)) === date).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const rows = dayRows(venue, date, dayGames, now);
  const openHours = hourSlots(venue.opening_time, venue.closing_time).length;
  const bookedHours = dayGames.reduce((s, b) => s + Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 3600000), 0);
  const dayTakings = dayGames.filter(isPaid).reduce((s, b) => s + b.subtotal, 0);
  const gamesPerDay = (d: string) => live.filter((b) => localDate(new Date(b.start_at)) === d).length;

  const month = kenyaToday().slice(0, 7);
  const monthEarned = live.filter((b) => isPaid(b) && localDate(new Date(b.start_at)).startsWith(month)).reduce((s, b) => s + b.subtotal, 0);
  const runBy = managers.map((m) => m.name.trim().split(/\s+/)[0]);
  const payout = payoutLine(venue);
  const editHref = `/owner/venues/${id}/edit` as any;

  return (
    <View style={styles.page}>
      <VenuePhotos photos={venue.photos} sport={venue.sport as Sport} narrow={isMobile} venueName={venue.name} />
      {venue.photos.length === 0 && (
        <Link href={editHref} style={styles.addPhotos}>
          Add photos. Players book more when they can see the pitch ›
        </Link>
      )}

      {/* Header */}
      <View style={styles.head}>
        <View style={styles.headText}>
          {venue.status !== 'verified' && (
            <Text style={[styles.status, venue.status === 'suspended' ? styles.statusBad : styles.statusWarn]}>{venue.status === 'suspended' ? 'Suspended' : 'Waiting for approval'}</Text>
          )}
          <Text style={styles.title}>{venue.name}</Text>
          <Text style={styles.meta}>
            <Text style={styles.cap}>{venue.sport}</Text> · {venue.location}
          </Text>
          <Text style={styles.runBy}>{runBy.length > 0 ? `Run by ${runBy.join(', ')}` : 'You run this venue'}</Text>
        </View>
        <Link href={editHref} asChild>
          <Pressable style={styles.editBtn}>
            <Text style={styles.editBtnText}>Edit</Text>
          </Pressable>
        </Link>
      </View>
      {venue.status === 'pending' && <Text style={styles.note}>Players can't book it until Kicko approves it. We'll email you when it's live.</Text>}
      {venue.status === 'suspended' && <Text style={styles.note}>Hidden from players. Contact Kicko to get it back online.</Text>}

      {/* Schedule */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Schedule</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
          {dateOptions().map((d) => {
            const n = gamesPerDay(d.date);
            const on = d.date === date;
            return (
              <Pressable key={d.date} onPress={() => setDate(d.date)} style={[styles.dateChip, on && styles.dateChipOn]}>
                <Text style={[styles.dateLabel, on && styles.dateLabelOn]}>{d.label}</Text>
                <Text style={[styles.dateCount, on && styles.dateLabelOn]}>{n === 0 ? 'No games' : `${n} ${n === 1 ? 'game' : 'games'}`}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.card}>
          <Text style={styles.daySummary}>
            {bookedHours} of {openHours} hours booked{dayTakings > 0 ? ` · ${kes(dayTakings)}` : ''}
          </Text>
          {rows.map((r) =>
            r.kind === 'game' ? (
              <View key={r.booking.id} style={[styles.row, styles.gameRow]}>
                <View style={styles.rowTime}>
                  <Text style={styles.rowStart}>{timeOf(r.booking.start_at)}</Text>
                  <Text style={styles.rowEnd}>{timeOf(r.booking.end_at)}</Text>
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.booking.is_walk_in ? 'Walk-in' : (r.booking.player?.name ?? 'Player')}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {kindLabel(r.booking)} · {kes(r.booking.subtotal)}
                  </Text>
                </View>
                {(() => {
                  const st = gameStatus(r.booking, now);
                  return <Text style={[styles.pill, st.tone === 'good' ? styles.pillGood : st.tone === 'warn' ? styles.pillWarn : st.tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{st.label}</Text>;
                })()}
              </View>
            ) : (
              <View key={`f${r.from}`} style={[styles.row, r.past && styles.rowPast]}>
                <View style={styles.rowTime}>
                  <Text style={[styles.rowStart, styles.freeTime]}>{hh(r.from)}</Text>
                  <Text style={styles.rowEnd}>{hh(r.to)}</Text>
                </View>
                <Text style={styles.freeText}>
                  {r.past ? 'Not booked' : 'Free'} · {r.to - r.from} {r.to - r.from === 1 ? 'hour' : 'hours'}
                </Text>
              </View>
            ),
          )}
        </View>
      </View>

      {/* Numbers */}
      <View style={styles.facts}>
        <View style={styles.fact}>
          <Text style={styles.factValue}>{kes(monthEarned)}</Text>
          <Text style={styles.factLabel}>earned this month</Text>
        </View>
        <View style={[styles.fact, styles.factMid]}>
          <Text style={styles.factValue}>{stats ? stats.totalBookings : '—'}</Text>
          <Text style={styles.factLabel}>bookings, all time</Text>
        </View>
        <View style={styles.fact}>
          <Text style={styles.factValue}>{count > 0 ? `★ ${average.toFixed(1)}` : '—'}</Text>
          <Text style={styles.factLabel}>{count > 0 ? `${count} ${count === 1 ? 'review' : 'reviews'}` : 'No reviews'}</Text>
        </View>
      </View>

      {/* Prices & hours */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Prices & hours</Text>
          <Link href={editHref} style={styles.secLink}>
            Change ›
          </Link>
        </View>
        <View style={styles.card}>
          <View style={styles.kv}>
            <Text style={styles.k}>Open</Text>
            <Text style={styles.v}>
              {venue.opening_time.slice(0, 5)}–{venue.closing_time.slice(0, 5)} every day
            </Text>
          </View>
          <View style={styles.kv}>
            <Text style={styles.k}>Peak hours</Text>
            <Text style={styles.v}>{kes(venue.price_peak)}/hr</Text>
          </View>
          <View style={[styles.kv, venue.amenities.length === 0 && styles.kvLast]}>
            <Text style={styles.k}>Off-peak hours</Text>
            <Text style={styles.v}>{kes(venue.price_off_peak)}/hr</Text>
          </View>
          {venue.amenities.length > 0 && (
            <View style={styles.chips}>
              {venue.amenities.map((a) => (
                <Text key={a} style={styles.chip}>
                  {a}
                </Text>
              ))}
            </View>
          )}
        </View>
      </View>

      {/* Reviews */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Reviews</Text>
          {count > 0 && (
            <Link href={`/owner/venues/${id}/reviews` as any} style={styles.secLink}>
              All {count} ›
            </Link>
          )}
        </View>
        {count === 0 ? (
          <Text style={styles.empty}>No reviews yet. Players can leave one after they've played here.</Text>
        ) : (
          <View style={styles.card}>
            {reviews.slice(0, 2).map((r, i) => (
              <View key={r.id} style={[styles.review, i > 0 && styles.reviewSep]}>
                <View style={styles.reviewHead}>
                  <StarRating value={r.rating} size={12} />
                  <Text style={styles.reviewWho}>
                    {r.player?.name?.split(/\s+/)[0] ?? 'Player'} · {new Date(r.created_at).toLocaleDateString('en-KE', { timeZone: KTZ, day: 'numeric', month: 'short' })}
                  </Text>
                </View>
                {r.comment ? <Text style={styles.reviewText}>{r.comment}</Text> : null}
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Payouts */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Payouts</Text>
        <Link href={editHref} asChild>
          <Pressable style={StyleSheet.flatten([styles.card, styles.payout, !payout && styles.payoutMissing])}>
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle}>{payout ?? 'Not set up yet'}</Text>
              <Text style={styles.rowSub}>{payout ? 'Your money for each game goes here once the match code is in.' : "Add where we should send your money, or payouts can't go out."}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.danger },
  addPhotos: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent, marginTop: 8 },

  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 16 },
  headText: { flex: 1, minWidth: 0 },
  status: { alignSelf: 'flex-start', marginBottom: 6, fontFamily: fonts.sansBold, fontSize: 11.5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  statusWarn: { backgroundColor: colors.accent, color: colors.accentText },
  statusBad: { backgroundColor: colors.danger, color: '#fff' },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  cap: { textTransform: 'capitalize' },
  runBy: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, marginTop: 4 },
  editBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 18, marginTop: 4 },
  editBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  note: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 8 },

  section: { marginTop: 28, gap: 12 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secLink: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent },
  empty: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 4 },

  dates: { gap: 8, paddingRight: 8 },
  dateChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center' },
  dateChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dateLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  dateLabelOn: { color: colors.accentText },
  dateCount: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSoft, marginTop: 1 },

  daySummary: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.border },
  rowPast: { opacity: 0.45 },
  gameRow: {},
  rowTime: { width: 46 },
  rowStart: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  rowEnd: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  freeTime: { color: colors.textSoft, fontFamily: fonts.sansSemiBold },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  freeText: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },

  facts: { flexDirection: 'row', marginTop: 24, paddingVertical: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  fact: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  factMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  factValue: { fontFamily: fonts.sansBold, fontSize: 15.5, color: colors.text },
  factLabel: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft, marginTop: 1, textAlign: 'center' },

  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 12 },
  chip: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.surface2, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },

  review: { paddingVertical: 12, gap: 4 },
  reviewSep: { borderTopWidth: 1, borderColor: colors.border },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewWho: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  reviewText: { fontFamily: fonts.sans, fontSize: 13.5, lineHeight: 19, color: colors.text },

  payout: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  payoutMissing: { borderColor: colors.danger, borderStyle: 'dashed' },
  chev: { fontSize: 18, color: colors.textSoft },
});
