import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { bookingsApi, Booking } from '../../../src/lib/bookingsApi';
import { sessionsApi, MatchSession, sessionKindLabel } from '../../../src/lib/sessionsApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { getSportContent } from '../../../src/content/sportContent';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { formatKenyaDate, kenyaToday, localDate } from '../../../src/lib/slots';
import { useNow } from '../../../src/components/TimePicker';
import { TodayGameCard } from '../../../src/components/player/TodayGameCard';

// Bookings (review P4): two tabs, Upcoming and Past, with games grouped
// under day headings. Each card says what kind of booking it is in plain
// words, the time range, and its status. Cancel lives on the booking page
// itself, not as a one-tap link on the list.

function RowThumb({ photo, sport }: { photo: string | null; sport: string }) {
  return (
    <View style={styles.thumb}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={sport as Sport} size={24} />}
    </View>
  );
}

type Tab = 'upcoming' | 'past';
const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const hoursOf = (r: { startAt: string; endAt: string }) => Math.max(1, Math.round((new Date(r.endAt).getTime() - new Date(r.startAt).getTime()) / 3600000));
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  if (d === kenyaToday()) return 'Today';
  if (d === localDate(new Date(Date.now() + 86400000))) return 'Tomorrow';
  if (d === localDate(new Date(Date.now() - 86400000))) return 'Yesterday';
  const sameYear = d.slice(0, 4) === kenyaToday().slice(0, 4);
  return formatKenyaDate(d, sameYear ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
/** Plain words for the booking type, instead of "MATCH SESSION" on everything (P4.7). */
function kindLabel(r: { kind: 'solo' | 'session' | 'split'; label?: string }): string {
  if (r.label) return r.label;
  return r.kind === 'session' ? 'Match session' : r.kind === 'split' ? 'Split with friends' : 'Just you';
}

type Row = {
  key: string;
  href: string;
  sport: string;
  photo: string | null;
  venueName: string;
  location: string;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  startAt: string;
  endAt: string;
  venueId: string;
  ref: { kind: 'booking' | 'session'; id: string };
  amount: number;
  kind: 'solo' | 'session' | 'split';
  // Overrides the generic kind wording, e.g. "Team game · Nyali Sevens".
  label?: string;
  detailNote?: string;
  badge: { label: string; tone: 'good' | 'warn' | 'bad' };
  filterBucket: 'upcoming' | 'completed' | 'cancelled';
};

function bookingBadge(b: Booking): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (b.status === 'cancelled') return { label: `Cancelled${b.refund_pct ? ` · ${b.refund_pct}% refunded` : ''}`, tone: 'bad' };
  if (b.status === 'completed') return { label: 'Completed', tone: 'good' };
  if (b.payment_status === 'paid') return { label: 'Confirmed', tone: 'good' };
  if (b.payment_deadline) return { label: `Pay by ${timeOf(b.payment_deadline)}`, tone: 'warn' };
  return { label: 'Awaiting payment', tone: 'warn' };
}

function bookingBucket(b: Booking): Row['filterBucket'] {
  if (b.status === 'cancelled') return 'cancelled';
  if (b.status === 'completed') return 'completed';
  return 'upcoming';
}

function sessionBadge(s: MatchSession): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (s.phase === 'joining') return { label: 'Players joining', tone: 'warn' };
  if (s.phase === 'paying') return { label: 'Collecting payments', tone: 'warn' };
  if (s.phase === 'awaiting_decision') return { label: 'Needs a decision', tone: 'bad' };
  return { label: 'Cancelled', tone: 'bad' };
}

export default function PlayerBookings() {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [sessions, setSessions] = useState<MatchSession[] | null>(null);
  const [awaitingDecision, setAwaitingDecision] = useState<MatchSession[]>([]);
  const [awaitingCompletion, setAwaitingCompletion] = useState<MatchSession[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('upcoming');
  const now = useNow();
  const [userId, setUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ bookings }, { sessions }, decision, completion, {
        data: { session: authSession },
      }] = await Promise.all([
        bookingsApi.mine(),
        sessionsApi.mine(),
        sessionsApi.awaitingDecision(),
        sessionsApi.awaitingCompletion(),
        supabase.auth.getSession(),
      ]);
      setBookings(bookings);
      setSessions(sessions);
      setAwaitingDecision(decision.sessions);
      setAwaitingCompletion(completion.sessions);
      setUserId(authSession?.user.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your bookings.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  let rows: Row[] | null = null;
  if (bookings && sessions) {
    // A session materializes into a real bookings row the instant it's
    // funded — so that row is authoritative for a funded session, and any
    // still-live (non-funded) session row takes precedence over a stale
    // booking row left behind by a since-reopened session. Neither side is
    // ever shown twice.
    const activeSessionIds = new Set(sessions.filter((s) => s.phase !== 'funded').map((s) => s.id));

    const bookingRows: Row[] = bookings
      .filter((b) => !(b.session_id && activeSessionIds.has(b.session_id)))
      .map((b) => ({
        key: `booking-${b.id}`,
        href: b.booking_type === 'session' && b.session_id ? `/player/sessions/${b.session_id}` : `/player/bookings/${b.id}`,
        sport: b.venue.sport,
        photo: b.venue.photos[0] ?? null,
        venueName: b.venue.name,
        location: b.venue.location,
        lat: b.venue.lat ?? null,
        lng: b.venue.lng ?? null,
        placeId: b.venue.place_id ?? null,
        startAt: b.start_at,
        endAt: b.end_at,
        venueId: b.venue.id,
        ref: b.booking_type === 'session' && b.session_id ? { kind: 'session' as const, id: b.session_id } : { kind: 'booking' as const, id: b.id },
        amount: b.total_amount,
        kind: b.booking_type === 'session' ? 'session' : b.booking_type === 'split' ? 'split' : 'solo',
        detailNote:
          b.booking_type === 'session'
            ? b.player_id === userId
              ? 'Organized by you'
              : undefined
            : b.booking_type === 'split'
              ? b.player_id === userId
                ? 'Organized by you'
                : 'Invited to split this booking'
              : b.format
                ? getSportContent(b.venue.sport).sessionFormats.find((f) => f.key === b.format)?.label ?? b.format
                : undefined,
        badge: bookingBadge(b),
        filterBucket: bookingBucket(b),
      }));

    const sessionRows: Row[] = sessions
      .filter((s) => s.phase !== 'funded')
      .map((s) => ({
        key: `session-${s.id}`,
        href: `/player/sessions/${s.id}`,
        sport: s.venue.sport,
        photo: s.venue.photos[0] ?? null,
        venueName: s.venue.name,
        location: s.venue.location,
        lat: s.venue.lat ?? null,
        lng: s.venue.lng ?? null,
        placeId: s.venue.place_id ?? null,
        startAt: s.start_at,
        endAt: s.end_at,
        venueId: s.venue.id,
        ref: { kind: 'session' as const, id: s.id },
        amount: s.total_cost,
        kind: 'session',
        label: sessionKindLabel(s),
        detailNote: `${s.format ? `${getSportContent(s.venue.sport).sessionFormats.find((f) => f.key === s.format)?.label ?? s.format} · ` : ''}${s.accepted_count ?? 0} player${s.accepted_count === 1 ? '' : 's'} accepted · ${s.organizer_id === userId ? 'Organized by you' : "Joined a friend's session"}`,
        badge: sessionBadge(s),
        filterBucket: s.phase === 'cancelled' ? 'cancelled' : 'upcoming',
      }));

    rows = [...bookingRows, ...sessionRows].sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime());
  }

  // Upcoming vs past by the clock, not the stored status: a confirmed game
  // from August is past even if nothing marked it completed (review P4.4).
  const isPast = (r: Row) => r.filterBucket !== 'upcoming' || new Date(r.endAt).getTime() <= now;
  const upcoming = (rows ?? []).filter((r) => !isPast(r)).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const past = (rows ?? []).filter(isPast).sort((a, b) => b.startAt.localeCompare(a.startAt));
  const list = tab === 'upcoming' ? upcoming : past;

  // Group the list under day headings ("Tomorrow", "Sat, 6 Dec").
  const groups: { day: string; rows: Row[] }[] = [];
  list.forEach((r) => {
    const day = dayWord(r.startAt);
    const g = groups[groups.length - 1];
    if (g && g.day === day) g.rows.push(r);
    else groups.push({ day, rows: [r] });
  });

  return (
    <View style={styles.page}>
      {/* Two tabs instead of four chips + stat cards (P4.2, P4.3); counts sit on the tabs. */}
      <View style={styles.tabs} accessibilityRole="tablist">
        {(['upcoming', 'past'] as Tab[]).map((t) => {
          const n = t === 'upcoming' ? upcoming.length : past.length;
          const active = tab === t;
          return (
            <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t === 'upcoming' ? 'Upcoming' : 'Past'}
                {rows ? <Text style={[styles.tabCount, active && styles.tabTextActive]}> {n}</Text> : null}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {awaitingDecision.length > 0 && (
        <View style={styles.callout}>
          <Text style={styles.calloutTitle}>Needs your decision</Text>
          {awaitingDecision.map((s) => (
            <Link key={s.id} href={`/player/sessions/${s.id}`} asChild>
              <Pressable style={styles.calloutRow}>
                <Text style={styles.calloutRowText}>{s.venue.name}: not everyone paid. Re-split, cover the gap or cancel ›</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      )}

      {awaitingCompletion.length > 0 && (
        <View style={styles.callout}>
          <Text style={styles.calloutTitle}>Finish your side</Text>
          {awaitingCompletion.map((s) => (
            <Link key={s.id} href={`/player/sessions/${s.id}`} asChild>
              <Pressable style={styles.calloutRow}>
                <Text style={styles.calloutRowText}>{s.venue.name}: the other side is ready, yours is not ›</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      )}

      {/* While loading: the wave, never "0 bookings" (P4.5). */}
      {rows === null && !error && <KickoLoader inline />}
      {error && <Text style={styles.error}>{error}</Text>}

      {rows && list.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{tab === 'upcoming' ? 'No games coming up' : 'No past games yet'}</Text>
          <Text style={styles.emptyBody}>{tab === 'upcoming' ? 'Find a pitch with free hours and book your next game.' : 'Games you play will show up here.'}</Text>
          {tab === 'upcoming' && (
            <Pressable style={styles.btn} onPress={() => router.push('/player/explore')}>
              <Text style={styles.btnText}>Book a game</Text>
            </Pressable>
          )}
        </View>
      )}

      {groups.map((g) => (
        <View key={g.day} style={styles.group}>
          <Text style={styles.dayHead}>{g.day}</Text>
          {/* Games happening today get the bigger game-day card. */}
          {tab === 'upcoming' && g.day === 'Today' ? g.rows.map((r) => (
            <TodayGameCard
              key={r.key}
              now={now}
              game={{ href: r.href, ref: r.ref, sport: r.sport, photo: r.photo, venueName: r.venueName, location: r.location, lat: r.lat, lng: r.lng, placeId: r.placeId, startAt: r.startAt, endAt: r.endAt, kindLabel: kindLabel(r), status: r.badge }}
            />
          )) : g.rows.map((r) => (
            <Link key={r.key} href={r.href as any} asChild>
              <Pressable style={styles.card}>
                <RowThumb photo={r.photo} sport={r.sport} />
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {r.venueName}
                  </Text>
                  <Text style={styles.cardWhen}>
                    {timeOf(r.startAt)}–{timeOf(r.endAt)} · {hoursOf(r)} {hoursOf(r) === 1 ? 'hour' : 'hours'}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {kindLabel(r)} · KES {r.amount.toLocaleString()}
                  </Text>
                  {r.detailNote && (
                    <Text style={styles.cardNote} numberOfLines={1}>
                      {r.detailNote}
                    </Text>
                  )}
                </View>
                <View style={styles.cardSide}>
                  <Text style={[styles.badge, styles[`badge_${r.badge.tone}`]]}>{tab === 'past' && r.badge.label === 'Confirmed' ? 'Played' : r.badge.label}</Text>
                  {/* A button, not a nested link — the whole card is already a link. */}
                  {tab === 'past' && r.badge.tone !== 'bad' && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        router.push(`/player/explore/${r.venueId}` as any);
                      }}
                    >
                      <Text style={styles.again}>Book again</Text>
                    </Pressable>
                  )}
                </View>
              </Pressable>
            </Link>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 760 },
  tabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginBottom: 18 },
  tab: { paddingVertical: 9, paddingHorizontal: 20, borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.accent },
  tabText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  tabCount: { fontFamily: fonts.sans, color: colors.textSoft },
  tabTextActive: { color: colors.accentText },

  callout: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, padding: 14, marginBottom: 16 },
  calloutTitle: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accent, marginBottom: 6 },
  calloutRow: { paddingVertical: 4 },
  calloutRowText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 16 },
  empty: { alignItems: 'flex-start', gap: 6, padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 20 },
  btn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },

  group: { marginBottom: 18, gap: 10 },
  dayHead: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardBody: { flex: 1, minWidth: 0, gap: 1 },
  cardTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  cardWhen: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  cardMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  cardNote: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.accent, marginTop: 2 },
  cardSide: { alignItems: 'flex-end', gap: 8 },
  again: { fontFamily: fonts.sansBold, fontSize: 12.5, color: colors.accent },

  thumb: { width: 60, height: 60, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  badge_good: { backgroundColor: colors.accentSoft, color: colors.text },
  badge_warn: { backgroundColor: colors.accent, color: colors.accentText },
  badge_bad: { backgroundColor: colors.surface2, color: colors.textSoft },
});
