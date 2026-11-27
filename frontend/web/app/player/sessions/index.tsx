import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Svg, { Rect } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { sessionsApi, MatchSession, OpenSessionSummary, sessionKindLabel } from '../../../src/lib/sessionsApi';
import { bookingsApi, Booking, OpenBookingSummary } from '../../../src/lib/bookingsApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { getSportContent } from '../../../src/content/sportContent';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { TodayGameCard } from '../../../src/components/player/TodayGameCard';
import { useNow } from '../../../src/components/TimePicker';
import { formatKenyaDate, kenyaToday, localDate } from '../../../src/lib/slots';

// Open Sessions (review P6):
//   1. Your games — the player's own upcoming sessions and open split
//      bookings; a game-day card when one is today
//   2. Open games — everyone else's, grouped by day, each with how full it
//      is, the price the player would actually pay, and a Join button
// Gone: the globe emoji, uppercase tags, "+ Session", "N players joined so
// far · KES total" (the total cost isn't what anyone pays).

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });

type Venue = Booking['venue'];

type OpenGame = {
  key: string;
  href: string;
  venue: Venue;
  startAt: string;
  endAt: string;
  kind: string;
  filled: number;
  capacity: number;
  fillWord: string;
  price: number | null;
  priceNote: string | null;
};

type MyGame = {
  key: string;
  href: string;
  ref: { kind: 'booking' | 'session'; id: string };
  venue: Venue;
  startAt: string;
  endAt: string;
  kindLabel: string;
  status: { label: string; tone: 'good' | 'warn' | 'bad' };
  line: string;
};

function formatLabel(sport: string, format: string | null): string | null {
  if (!format) return null;
  return getSportContent(sport).sessionFormats.find((f) => f.key === format)?.label ?? format;
}

const sportWord = (sport: string) => sport.charAt(0).toUpperCase() + sport.slice(1);

function fromSession(o: OpenSessionSummary): OpenGame {
  const s = o.session;
  const filled = o.home_count + o.away_count;
  const fmt = formatLabel(s.venue.sport, s.format);
  return {
    key: `s-${s.id}`,
    href: `/player/sessions/${s.id}`,
    venue: s.venue as Venue,
    startAt: s.start_at,
    endAt: s.end_at,
    kind: fmt ? `${sportWord(s.venue.sport)} · ${fmt}` : `${sportWord(s.venue.sport)} match`,
    filled,
    capacity: o.capacity,
    fillWord: 'players in',
    price: o.share_if_you_join,
    priceNote: 'less as more join',
  };
}

function fromSplit(o: OpenBookingSummary): OpenGame {
  const b = o.booking;
  const filled = o.total_players - o.open_slots;
  return {
    key: `b-${b.id}`,
    href: `/player/bookings/${b.id}`,
    venue: b.venue,
    startAt: b.start_at,
    endAt: b.end_at,
    kind: `${sportWord(b.venue.sport)} · ${o.total_players === 2 ? 'Singles' : 'Doubles'}`,
    filled,
    capacity: o.total_players,
    fillWord: 'players in',
    price: o.share_amount ?? Math.round(b.total_amount / o.total_players),
    priceNote: null,
  };
}

function sessionStatus(x: MatchSession): MyGame['status'] {
  if (x.phase === 'funded') return { label: 'Paid', tone: 'good' };
  if (x.phase === 'paying') return { label: 'Collecting payments', tone: 'warn' };
  if (x.phase === 'awaiting_decision') return { label: 'Needs a decision', tone: 'bad' };
  return { label: 'Players joining', tone: 'warn' };
}

function myGames(sessions: MatchSession[], bookings: Booking[], now: number): MyGame[] {
  const fromSessions: MyGame[] = sessions
    .filter((x) => x.phase !== 'cancelled' && new Date(x.end_at).getTime() > now)
    .map((x) => {
      const n = x.accepted_count ?? 0;
      return {
        key: `s-${x.id}`,
        href: `/player/sessions/${x.id}`,
        ref: { kind: 'session', id: x.id },
        venue: x.venue as Venue,
        startAt: x.start_at,
        endAt: x.end_at,
        kindLabel: x.kind === 'team' || x.home_team || x.away_team ? sessionKindLabel(x) : x.is_open ? 'Open match' : 'Versus',
        status: sessionStatus(x),
        line: `${n} ${n === 1 ? 'player' : 'players'} in${x.is_open ? ' · listed for anyone to join' : ''}`,
      };
    });
  const fromBookings: MyGame[] = bookings
    .filter((b) => b.booking_type === 'split' && b.is_open && (b.status === 'pending_payment' || b.status === 'confirmed') && new Date(b.end_at).getTime() > now)
    .map((b) => ({
      key: `b-${b.id}`,
      href: `/player/bookings/${b.id}`,
      ref: { kind: 'booking', id: b.id },
      venue: b.venue,
      startAt: b.start_at,
      endAt: b.end_at,
      kindLabel: 'Split with friends',
      status: b.status === 'confirmed' ? { label: 'Paid', tone: 'good' } : { label: 'Waiting on players', tone: 'warn' },
      line: 'Open spots listed for anyone to join',
    }));
  return [...fromSessions, ...fromBookings].sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** "Today", "Tomorrow" or "Saturday 29 Nov" for the Kenya date an instant falls on. */
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  if (d === kenyaToday()) return 'Today';
  if (d === localDate(new Date(Date.now() + 24 * 3600 * 1000))) return 'Tomorrow';
  return formatKenyaDate(d, { weekday: 'long', day: 'numeric', month: 'short' });
}

function Thumb({ venue }: { venue: Venue }) {
  return (
    <View style={styles.thumb}>
      {venue.photos[0] ? <Image source={{ uri: venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={venue.sport as Sport} size={24} />}
    </View>
  );
}

function WaveIcon() {
  const bars = [10, 18, 26, 18, 10];
  return (
    <Svg width={44} height={30} viewBox="0 0 44 30">
      {bars.map((h, i) => (
        <Rect key={i} x={2 + i * 8.5} y={30 - h} width={6} height={h} rx={3} fill={colors.accent} opacity={0.35 + h / 50} />
      ))}
    </Svg>
  );
}

function MyGameRow({ game }: { game: MyGame }) {
  const router = useRouter();
  return (
    <Pressable style={styles.card} onPress={() => router.push(game.href as any)} accessibilityRole="link">
      <Thumb venue={game.venue} />
      <View style={styles.cardBody}>
        <View style={styles.titleRow}>
          <Text style={styles.venue} numberOfLines={1}>
            {game.venue.name}
          </Text>
          <Text style={[styles.status, game.status.tone !== 'good' && styles.statusWarn]}>{game.status.label}</Text>
        </View>
        <Text style={styles.when}>
          {dayWord(game.startAt)} · {timeOf(game.startAt)}–{timeOf(game.endAt)}
        </Text>
        <Text style={styles.meta}>
          {game.kindLabel} · {game.line}
        </Text>
      </View>
    </Pressable>
  );
}

function OpenGameCard({ game }: { game: OpenGame }) {
  const router = useRouter();
  const pct = game.capacity > 0 ? Math.min(1, game.filled / game.capacity) : 0;
  const left = Math.max(0, game.capacity - game.filled);
  return (
    <Pressable style={styles.card} onPress={() => router.push(game.href as any)} accessibilityRole="link" accessibilityLabel={`${game.venue.name}, ${timeOf(game.startAt)}, ${left} spots left`}>
      <Thumb venue={game.venue} />
      <View style={styles.cardBody}>
        <Text style={styles.venue} numberOfLines={1}>
          {game.venue.name}
        </Text>
        <Text style={styles.when}>
          {timeOf(game.startAt)}–{timeOf(game.endAt)}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {game.kind} · {game.venue.location}
        </Text>

        <View style={styles.fill}>
          <View style={styles.fillTrack}>
            <View style={[styles.fillBar, { width: `${Math.max(pct * 100, 4)}%` }]} />
          </View>
          <Text style={styles.fillText}>
            {game.filled} of {game.capacity} {game.fillWord}
          </Text>
        </View>

        <View style={styles.footer}>
          <View>
            {game.price != null && <Text style={styles.price}>KES {game.price.toLocaleString()} each</Text>}
            {game.priceNote && <Text style={styles.priceNote}>{game.priceNote}</Text>}
          </View>
          <View style={styles.joinBtn}>
            <Text style={styles.joinText}>Join</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// Dev only: /player/sessions?preview=1 fills the page with sample games,
// since a local DB rarely has open games from other players in it.
function previewGames(venue: Venue | undefined): OpenGame[] {
  if (!venue) return [];
  const at = (days: number, hour: number) => {
    const d = new Date(Date.now() + days * 86400000);
    return new Date(`${localDate(d)}T${String(hour).padStart(2, '0')}:00:00+03:00`).toISOString();
  };
  const g = (k: string, days: number, hour: number, kind: string, filled: number, capacity: number, price: number, note: string | null): OpenGame => ({
    key: k, href: '/player/sessions', venue, startAt: at(days, hour), endAt: at(days, hour + 1), kind, filled, capacity, fillWord: 'players in', price, priceNote: note,
  });
  return [
    g('p1', 0, 22, 'Football match', 7, 20, 450, 'less as more join'),
    g('p2', 1, 18, 'Rugby · Sevens (7s)', 12, 20, 300, 'less as more join'),
    g('p3', 1, 19, 'Padel · Doubles', 3, 4, 1250, null),
    g('p4', 3, 17, 'Basketball match', 2, 20, 900, 'less as more join'),
  ];
}

export default function OpenSessions() {
  const router = useRouter();
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const now = useNow();
  const [open, setOpen] = useState<OpenGame[] | null>(null);
  const [mine, setMine] = useState<{ sessions: MatchSession[]; bookings: Booking[] }>({ sessions: [], bookings: [] });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ sessions }, { bookings }, mySessions, myBookings] = await Promise.all([
        sessionsApi.open(),
        bookingsApi.open(),
        sessionsApi.mine().catch(() => ({ sessions: [] as MatchSession[] })),
        bookingsApi.mine().catch(() => ({ bookings: [] as Booking[] })),
      ]);
      setMine({ sessions: mySessions.sessions, bookings: myBookings.bookings });
      const real = [...sessions.map(fromSession), ...bookings.map(fromSplit)];
      const sample = __DEV__ && preview === '1' ? previewGames(myBookings.bookings[0]?.venue ?? mySessions.sessions[0]?.venue as Venue | undefined) : [];
      setOpen([...real, ...sample].sort((a, b) => a.startAt.localeCompare(b.startAt)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load open games.');
    }
  }, [preview]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const yours = myGames(mine.sessions, mine.bookings, now);
  const today = kenyaToday();
  const visible = (open ?? []).filter((g) => new Date(g.startAt).getTime() > now);
  const days: { label: string; games: OpenGame[] }[] = [];
  for (const g of visible) {
    const label = dayWord(g.startAt);
    const last = days[days.length - 1];
    if (last && last.label === label) last.games.push(g);
    else days.push({ label, games: [g] });
  }

  return (
    <View style={styles.page}>
      <View style={styles.headRow}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.title}>Open Sessions</Text>
          <Text style={styles.subtitle}>Games other players have opened up. Join one, no invite needed.</Text>
        </View>
        <Pressable style={styles.newBtn} onPress={() => router.push('/player/sessions/new')}>
          <Text style={styles.newBtnText}>Start a game</Text>
        </Pressable>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {open === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : (
        <>
          {yours.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.eyebrow}>Your games</Text>
              {yours.map((g) =>
                localDate(new Date(g.startAt)) === today ? (
                  <TodayGameCard
                    key={g.key}
                    now={now}
                    game={{ href: g.href, ref: g.ref, sport: g.venue.sport, photo: g.venue.photos[0] ?? null, venueName: g.venue.name, location: g.venue.location, startAt: g.startAt, endAt: g.endAt, kindLabel: g.kindLabel, status: g.status }}
                  />
                ) : (
                  <MyGameRow key={g.key} game={g} />
                ),
              )}
            </View>
          )}

          <View style={styles.section}>
            {yours.length > 0 && <Text style={styles.eyebrow}>Open games</Text>}
            {open && visible.length === 0 && (
              <View style={styles.empty}>
                <WaveIcon />
                <Text style={styles.emptyTitle}>No open games right now</Text>
                <Text style={styles.emptyBody}>Start one and it shows up here for other players to join. You only pay your share once players are in.</Text>
                <Pressable style={styles.newBtn} onPress={() => router.push('/player/sessions/new')}>
                  <Text style={styles.newBtnText}>Start a game</Text>
                </Pressable>
              </View>
            )}
            {days.map((d) => (
              <View key={d.label} style={styles.day}>
                <Text style={styles.dayLabel}>{d.label}</Text>
                {d.games.map((g) => (
                  <OpenGameCard key={g.key} game={g} />
                ))}
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { maxWidth: 720, width: '100%' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 24 },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, lineHeight: 20 },
  newBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  newBtnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },

  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  section: { marginBottom: 28, gap: 12 },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  day: { gap: 10, marginBottom: 10 },
  dayLabel: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 4 },

  card: { flexDirection: 'row', gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14 },
  thumb: { width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  venue: { flexShrink: 1, fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  when: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },
  status: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.accentSoft, color: colors.text },
  statusWarn: { backgroundColor: colors.surface2 },

  fill: { marginTop: 10, gap: 5 },
  fillTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  fillBar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  fillText: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.text },

  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 10 },
  price: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  priceNote: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  joinBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 22 },
  joinText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },

  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 20, gap: 10, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 4 },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19, marginBottom: 6 },
});
