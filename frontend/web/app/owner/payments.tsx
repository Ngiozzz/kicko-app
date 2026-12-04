import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { bookingsApi, Booking } from '../../src/lib/bookingsApi';
import { venuesApi, Venue } from '../../src/lib/venuesApi';
import { timeLabel } from '../../src/lib/checkinApi';
import { KickoLoader } from '../../src/components/KickoLoader';
import { formatKenyaDate, kenyaToday, localDate } from '../../src/lib/slots';
import { MPESA_CODE_FONT } from '../../src/lib/mpesaCode';

// Owner → Payments, built around "how much is mine, where is it, when do I
// get it":
//   1. Money: on the way, paid this month, paid all time
//   2. Needs attention: payouts on hold or failed, with the reason
//   3. Where your money goes: each venue's payout destination
//   4. Activity by month, one line per paid game, filterable
// Gone: the 7-column table / label-value card stack, the "Service fee"
// column (that's the player's fee to Kicko, not the owner's money), the
// four wrapping filter tabs.
// Each game reads "Saturday booking · 2–3 PM", then sport · venue · date,
// then the player's M-Pesa code. Never the player's name: the slot says
// which booking it was and the M-Pesa code proves the payment.

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short' });
const PAGE = 25;

// "2 PM" / "2:30 PM", Kenya time.
const hourOf = (iso: string) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: KTZ, hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso));
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const period = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toUpperCase();
  return { label: minute === '00' ? hour : `${hour}:${minute}`, period };
};
/** "2–3 PM", or "11 AM–1 PM" when the slot crosses noon. */
function slotRange(startIso: string, endIso: string): string {
  const a = hourOf(startIso);
  const b = hourOf(endIso);
  return a.period === b.period ? `${a.label}–${b.label} ${b.period}` : `${a.label} ${a.period}–${b.label} ${b.period}`;
}
const weekdayOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, weekday: 'long' });
const dayMonthOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, day: 'numeric', month: 'short' });
const sportOf = (s: string | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');

type Filter = 'all' | 'way' | 'paid' | 'refund';
type Tone = 'good' | 'warn' | 'bad' | 'muted';
type Money = { label: string; detail: string | null; tone: Tone; group: 'way' | 'paid' | 'hold' | 'refund' | 'none'; amount: number };

/** What this game means for the owner's money, in plain words. */
function moneyFor(b: Booking): Money {
  const payout = b.payouts?.[0];
  const refunded = (b.refunds ?? []).filter((r) => r.status !== 'denied').reduce((s, r) => s + r.amount, 0);
  const st = b.checkin?.state;

  if (b.status === 'cancelled' || st === 'cancelled' || payout?.status === 'cancelled') {
    return { label: 'Cancelled', detail: refunded > 0 ? `${kes(refunded)} refunded to the player` : 'Refunded to the player', tone: 'muted', group: 'refund', amount: 0 };
  }
  const amount = payout?.amount ?? b.subtotal;
  if (payout?.status === 'paid' || st === 'paid') return { label: 'Paid to you', detail: refunded > 0 ? `After a ${kes(refunded)} partial refund` : null, tone: 'good', group: 'paid', amount };
  if (payout?.status === 'failed' || st === 'failed') return { label: 'Payout failed', detail: 'Check the payout number on this venue', tone: 'bad', group: 'hold', amount };
  if (st === 'held' || st === 'missed' || payout?.status === 'held') {
    return { label: 'On hold', detail: b.checkin?.hold_reason === 'reported' ? 'A player reported a problem. Kicko is looking into it.' : 'No match code was entered for this game', tone: 'bad', group: 'hold', amount };
  }
  if (st === 'holding' || st === 'releasing') return { label: 'On the way', detail: b.checkin?.release_at ? `Arrives about ${timeLabel(b.checkin.release_at)} ${dateOf(b.checkin.release_at) === dateOf(new Date().toISOString()) ? 'today' : dateOf(b.checkin.release_at)}` : 'Sending now', tone: 'warn', group: 'way', amount };
  if (new Date(b.end_at).getTime() > Date.now()) return { label: 'After the game', detail: 'Paid once the match code is in', tone: 'muted', group: 'way', amount };
  return { label: 'On the way', detail: null, tone: 'warn', group: 'way', amount };
}

function payoutLine(v: Venue): string | null {
  if (!v.payout_type || !v.payout_number) return null;
  const n = v.payout_number.replace(/\s+/g, '');
  const masked = n.length > 5 ? `${n.slice(0, 4)} ••• ${n.slice(-3)}` : n;
  if (v.payout_type === 'phone') return `M-Pesa ${masked}`;
  if (v.payout_type === 'paybill') return `Paybill ${v.payout_number}${v.payout_account_ref ? ` · ${v.payout_account_ref}` : ''}`;
  return `Till ${v.payout_number}`;
}

function Pill({ label, tone }: { label: string; tone: Tone }) {
  return <Text style={[styles.pill, tone === 'good' ? styles.pillGood : tone === 'warn' ? styles.pillWarn : tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{label}</Text>;
}

function Row({ b, last }: { b: Booking; last: boolean }) {
  const m = moneyFor(b);
  return (
    <View style={[styles.row, !last && styles.rowSep]}>
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {weekdayOf(b.start_at)} {b.is_walk_in ? 'walk-in' : 'booking'} · {slotRange(b.start_at, b.end_at)}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {[sportOf(b.venue.sport), b.venue.name, dayMonthOf(b.start_at)].filter(Boolean).join(' · ')}
        </Text>
        {(b.mpesa_codes?.length ?? 0) > 0 && (
          <Text style={styles.rowCode} selectable>
            M-Pesa <Text style={styles.rowCodeValue}>{b.mpesa_codes!.join(', ')}</Text>
          </Text>
        )}
        {m.detail && <Text style={[styles.rowDetail, m.tone === 'bad' && styles.rowDetailBad]}>{m.detail}</Text>}
      </View>
      <View style={styles.rowSide}>
        <Text style={[styles.rowAmount, m.group === 'refund' && styles.rowAmountMuted]}>{m.group === 'refund' ? '—' : kes(m.amount)}</Text>
        <Pill label={m.label} tone={m.tone} />
      </View>
    </View>
  );
}

export default function OwnerPayments() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(async () => {
    try {
      const { bookings } = await bookingsApi.venue();
      setBookings(bookings.filter((b) => b.payment_status !== 'unpaid'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payments.');
    }
    venuesApi
      .list()
      .then(({ venues }) => setVenues(venues))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = [...(bookings ?? [])].sort((a, b) => b.start_at.localeCompare(a.start_at));
  const withMoney = all.map((b) => ({ b, m: moneyFor(b) }));
  const month = kenyaToday().slice(0, 7);
  const onTheWay = withMoney.filter((x) => x.m.group === 'way').reduce((s, x) => s + x.m.amount, 0);
  const paidMonth = withMoney.filter((x) => x.m.group === 'paid' && localDate(new Date(x.b.start_at)).startsWith(month)).reduce((s, x) => s + x.m.amount, 0);
  const paidAll = withMoney.filter((x) => x.m.group === 'paid').reduce((s, x) => s + x.m.amount, 0);
  const attention = withMoney.filter((x) => x.m.group === 'hold');
  const missingPayout = venues.filter((v) => !payoutLine(v));

  const filtered = withMoney.filter((x) => filter === 'all' || (filter === 'way' ? x.m.group === 'way' || x.m.group === 'hold' : x.m.group === filter));
  const page = filtered.slice(0, shown);
  const months: { key: string; items: Booking[] }[] = [];
  for (const { b } of page) {
    const key = localDate(new Date(b.start_at)).slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.key === key) last.items.push(b);
    else months.push({ key, items: [b] });
  }

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Payments</Text>
      <Text style={styles.subtitle}>You keep the full slot price. Kicko's fee is paid by the player on top.</Text>

      {error && <Text style={styles.error}>{error}</Text>}
      {bookings === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : (
        <>
          {/* Money */}
          <View style={styles.money}>
            <Text style={styles.moneyLabel}>On the way to you</Text>
            <Text style={styles.moneyBig}>{kes(onTheWay)}</Text>
            <View style={styles.moneySplit}>
              <View style={styles.moneyCell}>
                <Text style={styles.moneyLabel}>Paid in {formatKenyaDate(kenyaToday(), { month: 'long' })}</Text>
                <Text style={styles.moneyMid}>{kes(paidMonth)}</Text>
              </View>
              <View style={[styles.moneyCell, styles.moneyCellRight]}>
                <Text style={styles.moneyLabel}>Paid all time</Text>
                <Text style={styles.moneyMid}>{kes(paidAll)}</Text>
              </View>
            </View>
          </View>

          {/* Needs attention */}
          {attention.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.secTitle}>Needs attention</Text>
              <View style={styles.list}>
                {attention.map((x, i) => (
                  <Row key={x.b.id} b={x.b} last={i === attention.length - 1} />
                ))}
              </View>
            </View>
          )}

          {/* Where it goes */}
          {venues.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.secTitle}>Where your money goes</Text>
              {missingPayout.length > 0 && (
                <Text style={styles.warn}>
                  {missingPayout.length === venues.length ? 'None of your venues has' : `${missingPayout.length} of your venues ${missingPayout.length === 1 ? 'has' : 'have'}`} payout details yet. We can't pay you for games there until you add them.
                </Text>
              )}
              <View style={styles.list}>
                {venues.map((v, i) => {
                  const line = payoutLine(v);
                  return (
                    <Link key={v.id} href={`/owner/venues/${v.id}/edit` as any} asChild>
                      <Pressable style={StyleSheet.flatten([styles.row, i < venues.length - 1 && styles.rowSep])}>
                        <View style={styles.rowMain}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {v.name}
                          </Text>
                          <Text style={[styles.rowSub, !line && styles.rowDetailBad]}>{line ?? 'Not set up'}</Text>
                        </View>
                        <Text style={[styles.rowLink, !line && styles.rowLinkBad]}>{line ? 'Change ›' : 'Add ›'}</Text>
                      </Pressable>
                    </Link>
                  );
                })}
              </View>
            </View>
          )}

          {/* Activity */}
          <View style={styles.section}>
            <Text style={styles.secTitle}>Activity</Text>
            <View style={styles.filters}>
              {(
                [
                  ['all', 'All'],
                  ['way', 'On the way'],
                  ['paid', 'Paid'],
                  ['refund', 'Refunds'],
                ] as [Filter, string][]
              ).map(([key, label]) => {
                const on = filter === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      setFilter(key);
                      setShown(PAGE);
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {filtered.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>{all.length === 0 ? 'No payments yet' : 'Nothing here'}</Text>
                <Text style={styles.emptySub}>
                  {all.length === 0 ? 'When players pay for games at your venues, each one shows up here with when your money arrives.' : 'No games match this filter.'}
                </Text>
              </View>
            ) : (
              months.map((g) => (
                <View key={g.key} style={styles.month}>
                  <Text style={styles.monthTitle}>{formatKenyaDate(`${g.key}-15`, { month: 'long', year: 'numeric' })}</Text>
                  <View style={styles.list}>
                    {g.items.map((b, i) => (
                      <Row key={b.id} b={b} last={i === g.items.length - 1} />
                    ))}
                  </View>
                </View>
              ))
            )}
            {filtered.length > shown && (
              <Pressable onPress={() => setShown((s) => s + PAGE)} style={styles.more}>
                <Text style={styles.moreText}>Show more ({filtered.length - shown} left)</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, marginBottom: 16 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  money: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface },
  moneyLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  moneyBig: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.text, marginTop: 2 },
  moneySplit: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
  moneyCell: { flex: 1 },
  moneyCellRight: { paddingLeft: 14, borderLeftWidth: 1, borderColor: colors.border },
  moneyMid: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, marginTop: 2 },

  section: { marginTop: 28, gap: 10 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  warn: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger, lineHeight: 18 },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  rowCode: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 3 },
  rowCodeValue: { fontFamily: MPESA_CODE_FONT, fontWeight: '600', color: colors.text, letterSpacing: 0.3 },
  rowDetail: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 3, lineHeight: 17 },
  rowDetailBad: { color: colors.danger },
  rowSide: { alignItems: 'flex-end', gap: 5 },
  rowAmount: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  rowAmountMuted: { color: colors.textSoft },
  rowLink: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  rowLinkBad: { color: colors.danger },

  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },

  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },

  month: { marginTop: 8, gap: 8 },
  monthTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },

  empty: { padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },

  more: { alignSelf: 'center', marginTop: 12, paddingVertical: 10, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  moreText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
});
