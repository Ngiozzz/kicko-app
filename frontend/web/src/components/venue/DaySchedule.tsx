import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import type { Booking } from '../../lib/bookingsApi';
import type { Venue } from '../../lib/venuesApi';
import { hourSlots, kenyaToday, localDate, slotRange } from '../../lib/slots';
import { CheckInControl } from '../owner/CheckInControl';

// One venue's day, hour by hour: each game once (time, who, what, status),
// runs of free hours merged, hours already gone greyed. Used by the owner's
// venue page and the manager's Home. With `checkIn`, today's games carry the
// match-code entry, so whoever's at the pitch can check players in from here.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const isPaid = (b: Booking) => b.payment_status === 'paid' || b.payment_status === 'partially_refunded';

type Row = { kind: 'game'; booking: Booking } | { kind: 'free'; from: number; to: number; past: boolean };
type Tone = 'good' | 'warn' | 'bad' | 'muted';

function dayRows(venue: Pick<Venue, 'opening_time' | 'closing_time'>, date: string, games: Booking[], now: number): Row[] {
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

function gameStatus(b: Booking, now: number): { label: string; tone: Tone } {
  if (b.status === 'pending_payment') return { label: 'Not paid yet', tone: 'warn' };
  const st = b.checkin?.state;
  if (st === 'held' || st === 'missed') return { label: 'Payout on hold', tone: 'bad' };
  if (st === 'paid' || st === 'releasing' || st === 'holding') return { label: 'Checked in', tone: 'good' };
  if (now >= new Date(b.end_at).getTime()) return { label: 'Played', tone: 'muted' };
  if (now >= new Date(b.start_at).getTime()) return { label: 'On now', tone: 'good' };
  return { label: 'Paid', tone: 'good' };
}

export const kindLabel = (b: Booking) => (b.is_walk_in ? 'Walk-in' : b.booking_type === 'session' ? 'Match session' : b.booking_type === 'split' ? 'Split with friends' : 'Single booking');

export function DaySchedule({
  venue,
  date,
  bookings,
  now,
  checkIn,
  onChanged,
}: {
  venue: Pick<Venue, 'id' | 'opening_time' | 'closing_time'>;
  date: string;
  /** This venue's bookings (any day); cancelled ones are ignored. */
  bookings: Booking[];
  now: number;
  checkIn?: boolean;
  onChanged?: () => void;
}) {
  const games = bookings
    .filter((b) => b.venue_id === venue.id && b.status !== 'cancelled' && localDate(new Date(b.start_at)) === date)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  const rows = dayRows(venue, date, games, now);
  const openHours = hourSlots(venue.opening_time, venue.closing_time).length;
  const bookedHours = games.reduce((s, b) => s + Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 3600000), 0);
  const takings = games.filter(isPaid).reduce((s, b) => s + b.subtotal, 0);
  const isToday = date === kenyaToday();

  return (
    <View style={styles.card}>
      <Text style={styles.summary}>
        {bookedHours} of {openHours} hours booked{takings > 0 ? ` · ${kes(takings)}` : ''}
      </Text>
      {rows.map((r) => {
        if (r.kind === 'free') {
          return (
            <View key={`f${r.from}`} style={[styles.row, r.past && styles.rowPast]}>
              <View style={styles.time}>
                <Text style={[styles.start, styles.freeTime]}>{hh(r.from)}</Text>
                <Text style={styles.end}>{hh(r.to)}</Text>
              </View>
              <Text style={styles.freeText}>
                {r.past ? 'Not booked' : 'Free'} · {r.to - r.from} {r.to - r.from === 1 ? 'hour' : 'hours'}
              </Text>
            </View>
          );
        }
        const b = r.booking;
        const st = gameStatus(b, now);
        const showCheckIn = checkIn && isToday && !!b.checkin && b.checkin.state !== 'not_required';
        return (
          <View key={b.id} style={styles.row}>
            <View style={styles.gameTop}>
              <View style={styles.time}>
                <Text style={styles.start}>{timeOf(b.start_at)}</Text>
                <Text style={styles.end}>{timeOf(b.end_at)}</Text>
              </View>
              <View style={styles.main}>
                <Text style={styles.title} numberOfLines={1}>
                  {b.is_walk_in ? 'Walk-in' : (b.player?.name ?? 'Player')}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {kindLabel(b)} · {kes(b.subtotal)}
                </Text>
              </View>
              {!showCheckIn && (
                <Text style={[styles.pill, st.tone === 'good' ? styles.pillGood : st.tone === 'warn' ? styles.pillWarn : st.tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{st.label}</Text>
              )}
            </View>
            {showCheckIn && <CheckInControl bookingId={b.id} checkin={b.checkin!} onCheckedIn={() => onChanged?.()} />}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 4 },
  summary: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, paddingVertical: 10 },
  row: { paddingVertical: 10, borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  rowPast: { opacity: 0.45 },
  gameTop: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: '100%' },
  time: { width: 46 },
  start: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  end: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  freeTime: { color: colors.textSoft, fontFamily: fonts.sansSemiBold },
  freeText: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  main: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },
});
