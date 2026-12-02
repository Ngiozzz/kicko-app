import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { venuesApi, Venue } from '../../src/lib/venuesApi';
import { bookingsApi, Booking } from '../../src/lib/bookingsApi';
import { managersApi, Manager } from '../../src/lib/managersApi';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import { addDays, formatKenyaDate, kenyaToday, localDate } from '../../src/lib/slots';
import { useNow } from '../../src/components/TimePicker';
import { KickoLoader } from '../../src/components/KickoLoader';
import { LinkButton } from '../../src/components/ui';

// Owner Home, built around "what's happening at my venues today, and where's
// my money?" — the same shape as the player Home:
//   1. a greeting (the top bar already says "Home")
//   2. Today at your venues — games, takings, each game with its status
//   3. Needs attention — unpaid bookings, payouts on hold (only when there are any)
//   4. Money — this month, on the way, paid out, and the last 7 days
//   5. Your venues — with today's games at each
//   6. Managers
// Gone: the four stat cards, "Quick actions" (repeated the nav and the add
// links), emoji icons, the unlabelled bar chart.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const isPaid = (b: Booking) => b.payment_status === 'paid' || b.payment_status === 'partially_refunded';
const dayOf = (b: Booking) => localDate(new Date(b.start_at));

type Tone = 'good' | 'warn' | 'muted' | 'bad';

function gameStatus(b: Booking, now: number): { label: string; tone: Tone } {
  if (b.status === 'pending_payment') return { label: 'Awaiting payment', tone: 'warn' };
  const state = b.checkin?.state;
  if (state === 'held' || state === 'holding') return { label: 'Payout on hold', tone: 'bad' };
  if (state === 'paid' || state === 'releasing') return { label: 'Match code in', tone: 'good' };
  if (now >= new Date(b.end_at).getTime()) return { label: 'Played', tone: 'muted' };
  if (now >= new Date(b.start_at).getTime()) return { label: 'On now', tone: 'good' };
  if (b.is_walk_in) return { label: 'Walk-in', tone: 'muted' };
  return { label: 'Paid', tone: 'good' };
}

function Thumb({ venue, style }: { venue: Pick<Venue, 'photos' | 'sport'>; style: object }) {
  return (
    <View style={[styles.thumb, style]}>
      {venue.photos[0] ? (
        <Image source={{ uri: venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <SportIcon sport={venue.sport as Sport} size={24} />
      )}
    </View>
  );
}

function Pill({ label, tone }: { label: string; tone: Tone }) {
  return <Text style={[styles.pill, tone === 'good' ? styles.pillGood : tone === 'warn' ? styles.pillWarn : tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{label}</Text>;
}

export default function OwnerHome() {
  const now = useNow();
  const [name, setName] = useState<string | null>(null);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [managers, setManagers] = useState<Manager[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ venues }, { bookings }, { managers }] = await Promise.all([venuesApi.list(), bookingsApi.venue(), managersApi.list()]);
      setVenues(venues);
      setBookings(bookings);
      setManagers(managers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your venues.');
    }
    apiFetch<{ user: { name: string | null } }>('/api/account/me')
      .then(({ user }) => setName(user.name))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loading = (venues === null || bookings === null) && !error;
  const all = bookings ?? [];
  const today = kenyaToday();
  const firstName = name?.trim().split(/\s+/)[0];

  // Today
  const todays = all.filter((b) => b.status !== 'cancelled' && dayOf(b) === today).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const todayTakings = todays.filter(isPaid).reduce((s, b) => s + b.subtotal, 0);
  const nextUp = todays.find((b) => new Date(b.start_at).getTime() > now);

  // Needs attention
  const awaiting = all.filter((b) => b.status === 'pending_payment');
  const onHold = all.filter((b) => b.checkin?.state === 'held' || b.checkin?.state === 'holding' || b.payouts?.some((p) => p.status === 'held'));

  // Money — subtotal is the venue's slot price (the player's service fee is Kicko's).
  const month = today.slice(0, 7);
  const thisMonth = all.filter((b) => isPaid(b) && dayOf(b).startsWith(month)).reduce((s, b) => s + b.subtotal, 0);
  const payouts = all.flatMap((b) => b.payouts ?? []);
  const onTheWay = payouts.filter((p) => p.status === 'pending' || p.status === 'held').reduce((s, p) => s + p.amount, 0);
  const paidOut = payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { date: d, total: all.filter((b) => isPaid(b) && dayOf(b) === d).reduce((s, b) => s + b.subtotal, 0) };
  });
  const weekMax = Math.max(1, ...week.map((d) => d.total));
  const weekTotal = week.reduce((s, d) => s + d.total, 0);

  // Venues, busiest today first
  const gamesToday = (venueId: string) => todays.filter((b) => b.venue_id === venueId).length;
  const venueList = [...(venues ?? [])].sort((a, b) => gamesToday(b.id) - gamesToday(a.id)).slice(0, 4);

  return (
    <View style={styles.page}>
      <View style={styles.hello}>
        <Text style={styles.helloTitle}>{firstName ? `Hi ${firstName}` : 'Hi there'}</Text>
        <Text style={styles.helloDate}>{formatKenyaDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {loading ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : (
        <>
          {/* Today */}
          <View style={[styles.today, todays.length === 0 && styles.todayEmpty]}>
            <Text style={styles.eyebrow}>Today at your venues</Text>
            {todays.length === 0 ? (
              <>
                <Text style={styles.todayHead}>No games booked yet</Text>
                <Text style={styles.todaySub}>Your free hours are open for players to book.</Text>
              </>
            ) : (
              <>
                <Text style={styles.todayHead}>
                  {todays.length} {todays.length === 1 ? 'game' : 'games'} · {kes(todayTakings)}
                </Text>
                <Text style={styles.todaySub}>{nextUp ? `Next: ${timeOf(nextUp.start_at)} at ${nextUp.venue.name}` : 'All of today’s games have started.'}</Text>
                <View style={styles.games}>
                  {todays.slice(0, 6).map((b) => {
                    const st = gameStatus(b, now);
                    return (
                      <View key={b.id} style={styles.gameRow}>
                        <View style={styles.gameTime}>
                          <Text style={styles.gameTimeStart}>{timeOf(b.start_at)}</Text>
                          <Text style={styles.gameTimeEnd}>{timeOf(b.end_at)}</Text>
                        </View>
                        <View style={styles.gameMain}>
                          <Text style={styles.gameVenue} numberOfLines={1}>
                            {b.venue.name}
                          </Text>
                          <Text style={styles.gamePlayer} numberOfLines={1}>
                            {b.is_walk_in ? 'Walk-in' : (b.player?.name ?? 'Player')}
                          </Text>
                        </View>
                        <Pill {...st} />
                      </View>
                    );
                  })}
                </View>
              </>
            )}
            <LinkButton href="/owner/bookings" label="All bookings" style={{ alignSelf: 'center' }} />
          </View>

          {/* Needs attention */}
          {(awaiting.length > 0 || onHold.length > 0) && (
            <View style={styles.section}>
              <Text style={styles.secTitle}>Needs attention</Text>
              <View style={styles.list}>
                {awaiting.length > 0 && (
                  <Link href="/owner/bookings?filter=pending_payment" asChild>
                    <Pressable style={styles.listRow}>
                      <View style={[styles.dot, styles.dotWarn]} />
                      <View style={styles.listMain}>
                        <Text style={styles.listTitle}>
                          {awaiting.length} {awaiting.length === 1 ? 'booking' : 'bookings'} not paid yet
                        </Text>
                        <Text style={styles.listSub}>Held for the player until the payment deadline</Text>
                      </View>
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  </Link>
                )}
                {onHold.length > 0 && (
                  <Link href="/owner/payments" asChild>
                    <Pressable style={styles.listRow}>
                      <View style={[styles.dot, styles.dotBad]} />
                      <View style={styles.listMain}>
                        <Text style={styles.listTitle}>
                          {onHold.length} {onHold.length === 1 ? 'payout' : 'payouts'} on hold
                        </Text>
                        <Text style={styles.listSub}>No match code, or a player reported a problem</Text>
                      </View>
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  </Link>
                )}
              </View>
            </View>
          )}

          {/* Money */}
          <View style={styles.section}>
            <View style={styles.secHead}>
              <Text style={styles.secTitle}>Money</Text>
              <LinkButton href="/owner/payments" label="Payments" style={{ alignSelf: 'center' }} />
            </View>
            <View style={styles.money}>
              <Text style={styles.moneyLabel}>Earned in {formatKenyaDate(today, { month: 'long' })}</Text>
              <Text style={styles.moneyBig}>{kes(thisMonth)}</Text>
              <View style={styles.moneySplit}>
                <View style={styles.moneyCell}>
                  <Text style={styles.moneyLabel}>On the way</Text>
                  <Text style={styles.moneyMid}>{kes(onTheWay)}</Text>
                </View>
                <View style={[styles.moneyCell, styles.moneyCellRight]}>
                  <Text style={styles.moneyLabel}>Paid to you</Text>
                  <Text style={styles.moneyMid}>{kes(paidOut)}</Text>
                </View>
              </View>

              <View style={styles.weekHead}>
                <Text style={styles.moneyLabel}>Last 7 days</Text>
                <Text style={styles.weekTotal}>{kes(weekTotal)}</Text>
              </View>
              <View style={styles.bars}>
                {week.map((d) => (
                  <View key={d.date} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, d.date === today && styles.barToday, { height: d.total > 0 ? `${Math.max(8, (d.total / weekMax) * 100)}%` : 3 }]} />
                    </View>
                    <Text style={[styles.barDay, d.date === today && styles.barDayToday]}>{formatKenyaDate(d.date, { weekday: 'narrow' })}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Venues */}
          <View style={styles.section}>
            <View style={styles.secHead}>
              <Text style={styles.secTitle}>Your venues</Text>
              <View style={styles.secLinks}>
                <LinkButton href="/owner/venues/new" label="+ Add venue" variant="primary" style={{ alignSelf: 'center' }} />
                {(venues?.length ?? 0) > venueList.length && (
                  <LinkButton href="/owner/venues" label={`All ${venues!.length}`} style={{ alignSelf: 'center' }} />
                )}
              </View>
            </View>
            {venueList.length === 0 ? (
              <Link href="/owner/venues/new" asChild>
                <Pressable style={StyleSheet.flatten([styles.card, styles.cardEmpty])}>
                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle}>List your first venue</Text>
                    <Text style={styles.cardMeta}>Add your hours and prices. Players can book as soon as it's approved.</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            ) : (
              <View style={styles.cards}>
                {venueList.map((v) => {
                  const n = gamesToday(v.id);
                  return (
                    <Link key={v.id} href={`/owner/venues/${v.id}` as any} asChild>
                      <Pressable style={styles.card}>
                        <Thumb venue={v} style={styles.cardThumb} />
                        <View style={styles.cardBody}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {v.name}
                          </Text>
                          <Text style={styles.cardMeta} numberOfLines={1}>
                            <Text style={styles.cap}>{v.sport}</Text> · {v.location}
                          </Text>
                          <Text style={[styles.cardToday, n === 0 && styles.cardTodayNone]}>{n === 0 ? 'No games today' : `${n} ${n === 1 ? 'game' : 'games'} today`}</Text>
                        </View>
                        <Text style={styles.chev}>›</Text>
                      </Pressable>
                    </Link>
                  );
                })}
              </View>
            )}
          </View>

          {/* Managers */}
          <View style={styles.section}>
            <View style={styles.secHead}>
              <Text style={styles.secTitle}>Managers</Text>
              <LinkButton href="/owner/managers" label={managers && managers.length > 0 ? 'Manage' : 'Add manager'} style={{ alignSelf: 'center' }} />
            </View>
            {managers === null ? (
              <KickoLoader inline />
            ) : managers.length === 0 ? (
              <Text style={styles.emptyText}>No managers yet. Add someone to run a venue day to day.</Text>
            ) : (
              <View style={styles.list}>
                {managers.map((m) => (
                  <Link key={m.id} href={`/owner/managers/${m.id}` as any} asChild>
                    <Pressable style={styles.listRow}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{(m.name?.trim()[0] ?? '?').toUpperCase()}</Text>
                      </View>
                      <View style={styles.listMain}>
                        <Text style={styles.listTitle}>{m.name}</Text>
                        <Text style={styles.listSub}>{m.suspended ? 'Suspended' : (m.venue?.name ?? 'No venue yet')}</Text>
                      </View>
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  </Link>
                ))}
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  hello: { marginBottom: 18 },
  helloTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  helloDate: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 16 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  // Today
  today: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, gap: 3 },
  todayEmpty: { borderStyle: 'dashed', borderColor: colors.border },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  todayHead: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.text },
  todaySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  todayLink: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent, marginTop: 12, alignSelf: 'flex-start' },
  games: { marginTop: 12, borderTopWidth: 1, borderColor: colors.border },
  gameRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border },
  gameTime: { width: 46 },
  gameTimeStart: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  gameTimeEnd: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  gameMain: { flex: 1, minWidth: 0 },
  gameVenue: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  gamePlayer: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },

  // Sections
  section: { marginTop: 30, gap: 12 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secLinks: { flexDirection: 'row', alignItems: 'baseline', gap: 16 },
  seeAll: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  addLink: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accent },
  chev: { fontSize: 18, color: colors.textSoft },

  // Rows (attention, managers)
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: colors.border },
  listMain: { flex: 1, minWidth: 0 },
  listTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  listSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotWarn: { backgroundColor: colors.accent },
  dotBad: { backgroundColor: colors.danger },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },

  // Money
  money: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  moneyLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  moneyBig: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.text, marginTop: 2 },
  moneySplit: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
  moneyCell: { flex: 1 },
  moneyCellRight: { paddingLeft: 14, borderLeftWidth: 1, borderColor: colors.border },
  moneyMid: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, marginTop: 2 },
  weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 18 },
  weekTotal: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },
  bars: { flexDirection: 'row', gap: 8, marginTop: 10 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { width: '100%', height: 72, justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: colors.accentSoft, borderRadius: 5 },
  barToday: { backgroundColor: colors.accent },
  barDay: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.textSoft },
  barDayToday: { color: colors.accent },

  // Venues
  cards: { gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardEmpty: { borderStyle: 'dashed', padding: 14 },
  cardThumb: { width: 56, height: 56, borderRadius: 10 },
  cardBody: { flex: 1, minWidth: 0, gap: 1 },
  cardTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  cardMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  cap: { textTransform: 'capitalize' },
  cardToday: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, marginTop: 2 },
  cardTodayNone: { color: colors.textSoft, fontFamily: fonts.sans },

  thumb: { backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
