import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { exploreApi, VenueBookedSlot } from '../../src/lib/venuesApi';
import { bookingsApi, Booking } from '../../src/lib/bookingsApi';
import { sessionsApi, MatchSession, sessionKindLabel } from '../../src/lib/sessionsApi';
import { TodayGameCard } from '../../src/components/player/TodayGameCard';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import type { Venue } from '../../src/lib/venuesApi';
import { formatKenyaDate, freeHours, kenyaToday, localDate } from '../../src/lib/slots';
import { hhmm, useNow } from '../../src/components/TimePicker';
import { KickoLoader } from '../../src/components/KickoLoader';
import { PushPrompt } from '../../src/components/player/PushPrompt';

// Player Home, built around "what's my next game?" (review P1):
//   1. a greeting (no second "Home" title under the top bar)
//   2. Your next game — where, when, a countdown, and what to do next
//      (pay, or see the booking); a "Book a game" card when there's none
//   3. Open today — venues with free hours right now, with the count
//   4. Play again — venues this player has booked before
//   5. Recent activity — with the date of each game
// Gone: the four stat cards, "Player status", the loyalty counter, quick
// actions that repeated the bottom nav, the unlabelled "+", emoji icons.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
// One upcoming game, from either a booking or a match session that's still
// gathering players — the same merge the Bookings list does, so Home never
// says "Nothing booked" while a session is on today.
type UpGame = {
  key: string;
  href: string;
  ref: { kind: 'booking' | 'session'; id: string };
  venue: Booking['venue'];
  startAt: string;
  endAt: string;
  kindLabel: string;
  status: { label: string; tone: 'good' | 'warn' | 'bad' };
  awaitingPay: boolean;
};

function upcomingGames(bookings: Booking[], sessions: MatchSession[], now: number): UpGame[] {
  const liveSessions = new Set(sessions.filter((x) => x.phase !== 'funded').map((x) => x.id));
  const fromBookings: UpGame[] = bookings
    .filter((b) => (b.status === 'confirmed' || b.status === 'pending_payment') && new Date(b.end_at).getTime() > now)
    .filter((b) => !(b.session_id && liveSessions.has(b.session_id)))
    .map((b) => {
      const isSession = b.booking_type === 'session' && !!b.session_id;
      const awaitingPay = b.status === 'pending_payment';
      return {
        key: `b-${b.id}`,
        href: isSession ? `/player/sessions/${b.session_id}` : `/player/bookings/${b.id}`,
        ref: isSession ? { kind: 'session' as const, id: b.session_id! } : { kind: 'booking' as const, id: b.id },
        venue: b.venue,
        startAt: b.start_at,
        endAt: b.end_at,
        kindLabel: isSession ? 'Match session' : b.booking_type === 'split' ? 'Split with friends' : 'Just you',
        status: awaitingPay ? { label: 'Awaiting payment', tone: 'warn' as const } : { label: 'Paid', tone: 'good' as const },
        awaitingPay,
      };
    });
  const fromSessions: UpGame[] = sessions
    .filter((x) => x.phase !== 'funded' && x.phase !== 'cancelled' && new Date(x.end_at).getTime() > now)
    .map((x) => ({
      key: `s-${x.id}`,
      href: `/player/sessions/${x.id}`,
      ref: { kind: 'session' as const, id: x.id },
      venue: x.venue,
      startAt: x.start_at,
      endAt: x.end_at,
      kindLabel: sessionKindLabel(x),
      status: x.phase === 'paying' ? { label: 'Collecting payments', tone: 'warn' as const } : x.phase === 'awaiting_decision' ? { label: 'Needs a decision', tone: 'bad' as const } : { label: 'Players joining', tone: 'warn' as const },
      awaitingPay: false,
    }));
  return [...fromBookings, ...fromSessions].sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** "Today", "Tomorrow" or "Sat, 29 Nov" for the Kenya date an instant falls on. */
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  const today = kenyaToday();
  const tomorrow = localDate(new Date(Date.now() + 24 * 3600 * 1000));
  if (d === today) return 'Today';
  if (d === tomorrow) return 'Tomorrow';
  return formatKenyaDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "in 3 hours", "in 25 min", "now" — a rough countdown to kick-off. */
function countdown(startIso: string, endIso: string, now: number): string {
  const start = new Date(startIso).getTime();
  if (now >= start) return now < new Date(endIso).getTime() ? 'On now' : 'Finished';
  const mins = Math.round((start - now) / 60000);
  if (mins < 60) return `Starts in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `Starts in ${hours} hour${hours === 1 ? '' : 's'}`;
  return `Starts in ${Math.round(hours / 24)} days`;
}

function Thumb({ venue, style }: { venue: Pick<Venue, 'photos' | 'sport'>; style: object }) {
  return (
    <View style={[styles.thumb, style]}>
      {venue.photos[0] ? (
        <Image source={{ uri: venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <SportIcon sport={venue.sport as Sport} size={26} />
      )}
    </View>
  );
}

function NextGame({ game, now }: { game: UpGame; now: number }) {
  // Today: the same game-day card as Bookings → Today (countdown, match code, directions).
  if (localDate(new Date(game.startAt)) === kenyaToday()) {
    return (
      <View style={styles.todayWrap}>
        <Text style={styles.eyebrow}>Your next game</Text>
        <TodayGameCard
          now={now}
          game={{ href: game.href, ref: game.ref, sport: game.venue.sport, photo: game.venue.photos[0] ?? null, venueName: game.venue.name, location: game.venue.location, startAt: game.startAt, endAt: game.endAt, kindLabel: game.kindLabel, status: game.status }}
        />
      </View>
    );
  }
  const hours = Math.round((new Date(game.endAt).getTime() - new Date(game.startAt).getTime()) / 3600000);
  return (
    <Link href={game.href as any} asChild>
      <Pressable style={styles.next}>
        <Thumb venue={game.venue} style={styles.nextThumb} />
        <View style={styles.nextBody}>
          <Text style={styles.eyebrow}>Your next game</Text>
          <Text style={styles.nextVenue} numberOfLines={1}>
            {game.venue.name}
          </Text>
          <Text style={styles.nextWhen}>
            {dayWord(game.startAt)} · {timeOf(game.startAt)}–{timeOf(game.endAt)} · {hours} {hours === 1 ? 'hour' : 'hours'}
          </Text>
          <Text style={styles.nextWhere}>{game.venue.location}</Text>
          <View style={styles.nextFoot}>
            <Text style={[styles.pill, game.status.tone === 'good' ? styles.pillGood : styles.pillWarn]}>{game.status.tone === 'good' ? countdown(game.startAt, game.endAt, now) : game.status.label}</Text>
            <Text style={styles.nextCta}>{game.awaitingPay ? 'Pay now ›' : 'See booking ›'}</Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

function NoGame() {
  return (
    <View style={[styles.next, styles.nextEmpty]}>
      <View style={styles.nextBody}>
        <Text style={styles.eyebrow}>Your next game</Text>
        <Text style={styles.nextVenue}>Nothing booked yet</Text>
        <Text style={styles.nextWhen}>Find a pitch with free hours and book it in a minute.</Text>
        <Link href="/player/explore" asChild>
          <Pressable style={styles.btn}>
            <Text style={styles.btnText}>Book a game</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

export default function PlayerHome() {
  const now = useNow();
  const [name, setName] = useState<string | null>(null);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [sessions, setSessions] = useState<MatchSession[]>([]);
  const [todayBooked, setTodayBooked] = useState<VenueBookedSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ venues }, { bookings }, { booked }, mine] = await Promise.all([
        exploreApi.list(),
        bookingsApi.mine(),
        exploreApi.availabilityForDate(kenyaToday()),
        sessionsApi.mine().catch(() => ({ sessions: [] as MatchSession[] })),
      ]);
      setSessions(mine.sessions);
      setVenues(venues);
      setBookings(bookings);
      setTodayBooked(booked);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your home page.');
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
  const upcoming = upcomingGames(bookings ?? [], sessions, now);
  const nextGame = upcoming[0] ?? null;
  const moreUpcoming = upcoming.length - 1;

  // Venues with free hours left today, most open first.
  const openToday = (venues ?? [])
    .map((v) => ({ venue: v, free: todayBooked ? freeHours(v.opening_time, v.closing_time, kenyaToday(), todayBooked.filter((b) => b.venue_id === v.id)) : [] }))
    .filter((x) => x.free.length > 0)
    .sort((a, b) => b.free.length - a.free.length)
    .slice(0, 4);

  // Venues booked before, most recent first, one card each.
  const seen = new Set<string>();
  const playAgain = [...(bookings ?? [])]
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
    .filter((b) => (seen.has(b.venue.id) ? false : (seen.add(b.venue.id), true)))
    .slice(0, 3);

  const recent = [...(bookings ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 4);
  const firstName = name?.trim().split(/\s+/)[0];

  return (
    <View style={styles.page}>
      <View style={styles.hello}>
        <Text style={styles.helloTitle}>{firstName ? `Hi ${firstName}` : 'Hi there'}</Text>
        <Text style={styles.helloDate}>{formatKenyaDate(kenyaToday(), { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {loading ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : (
        <>
          {nextGame && <PushPrompt />}
          {nextGame ? <NextGame game={nextGame} now={now} /> : <NoGame />}
          {moreUpcoming > 0 && (
            <Link href="/player/bookings" style={styles.moreLink}>
              {moreUpcoming} more upcoming {moreUpcoming === 1 ? 'game' : 'games'} ›
            </Link>
          )}

          <View style={styles.section}>
            <View style={styles.secHead}>
              <Text style={styles.secTitle}>Open today</Text>
              <Link href="/player/explore" style={styles.seeAll}>
                All venues ›
              </Link>
            </View>
            {openToday.length === 0 ? (
              <Text style={styles.emptyText}>No free hours left anywhere today. Try tomorrow on Explore.</Text>
            ) : (
              <View style={styles.cards}>
                {openToday.map(({ venue, free }) => (
                  <Link key={venue.id} href={`/player/explore/${venue.id}?date=${kenyaToday()}&hour=${free[0]}` as any} asChild>
                    <Pressable style={styles.card}>
                      <Thumb venue={venue} style={styles.cardThumb} />
                      <View style={styles.cardBody}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {venue.name}
                        </Text>
                        <Text style={styles.cardMeta} numberOfLines={1}>
                          {venue.location} · KES {venue.price_peak.toLocaleString()}/hr
                        </Text>
                        <Text style={styles.cardOpen}>
                          <Text style={styles.cardOpenNum}>{free.length}</Text> {free.length === 1 ? 'hour' : 'hours'} open · next {hhmm(free[0])}
                        </Text>
                      </View>
                    </Pressable>
                  </Link>
                ))}
              </View>
            )}
          </View>

          {playAgain.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.secTitle}>Play again</Text>
              <View style={styles.cards}>
                {playAgain.map((b) => (
                  <Link key={b.venue.id} href={`/player/explore/${b.venue.id}` as any} asChild>
                    <Pressable style={styles.card}>
                      <Thumb venue={b.venue} style={styles.cardThumb} />
                      <View style={styles.cardBody}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {b.venue.name}
                        </Text>
                        <Text style={styles.cardMeta} numberOfLines={1}>
                          Last played {dayWord(b.start_at).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}
                        </Text>
                        <Text style={styles.cardLink}>Book again ›</Text>
                      </View>
                    </Pressable>
                  </Link>
                ))}
              </View>
            </View>
          )}

          {recent.length > 0 && (
            <View style={styles.section}>
              <View style={styles.secHead}>
                <Text style={styles.secTitle}>Recent activity</Text>
                <Link href="/player/bookings" style={styles.seeAll}>
                  All bookings ›
                </Link>
              </View>
              <View style={styles.activity}>
                {recent.map((b) => (
                  <Link key={b.id} href={`/player/bookings/${b.id}` as any} asChild>
                    <Pressable style={styles.activityRow}>
                      <View style={styles.activityMain}>
                        <Text style={styles.activityTitle} numberOfLines={1}>
                          {b.venue.name}
                        </Text>
                        <Text style={styles.activitySub}>
                          {dayWord(b.start_at)} · {timeOf(b.start_at)}–{timeOf(b.end_at)}
                        </Text>
                      </View>
                      <View style={styles.activitySide}>
                        <Text style={styles.activityAmount}>KES {b.total_amount.toLocaleString()}</Text>
                        <Text style={[styles.activityStatus, b.status === 'cancelled' && styles.statusMuted, b.status === 'pending_payment' && styles.statusWarn]}>{statusLabel(b)}</Text>
                      </View>
                    </Pressable>
                  </Link>
                ))}
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}

function statusLabel(b: Booking): string {
  if (b.status === 'cancelled') return 'Cancelled';
  if (b.status === 'completed' || (b.status === 'confirmed' && new Date(b.end_at).getTime() < Date.now())) return 'Played';
  if (b.payment_status === 'paid') return 'Paid';
  return 'Awaiting payment';
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820, gap: 0 },
  hello: { marginBottom: 18 },
  helloTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  helloDate: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 16 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  todayWrap: { gap: 8 },
  next: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface },
  nextEmpty: { borderStyle: 'dashed', borderColor: colors.border },
  nextThumb: { width: 108, height: 108, borderRadius: 14 },
  nextBody: { flex: 1, minWidth: 200, gap: 3 },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  nextVenue: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.text },
  nextWhen: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  nextWhere: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  nextFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 12, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  nextCta: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent },
  moreLink: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, marginTop: 10, alignSelf: 'flex-start' },

  btn: { alignSelf: 'flex-start', marginTop: 10, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },

  section: { marginTop: 30, gap: 12 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  seeAll: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },

  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexGrow: 1, flexBasis: 240, flexDirection: 'row', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardThumb: { width: 64, height: 64, borderRadius: 10 },
  cardBody: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 2 },
  cardTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  cardMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  cardOpen: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text, marginTop: 2 },
  cardOpenNum: { fontFamily: fonts.sansBold, color: colors.accent },
  cardLink: { fontFamily: fonts.sansBold, fontSize: 12.5, color: colors.accent, marginTop: 2 },

  thumb: { backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },

  activity: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: colors.border },
  activityMain: { flex: 1, minWidth: 0 },
  activityTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  activitySub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  activitySide: { alignItems: 'flex-end' },
  activityAmount: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  activityStatus: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: colors.accent, marginTop: 1 },
  statusMuted: { color: colors.textSoft },
  statusWarn: { color: colors.danger },
});
