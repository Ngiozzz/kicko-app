import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminSessionDetail, TxUser } from '../../../../src/lib/adminApi';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { LinkButton } from '../../../../src/components/ui';

// Admin → Payments → Match sessions → one session: the whole story of a
// shared game, including the ones that never became a booking (cancelled
// before they were funded have no transaction at all).
//   1. What it was: venue, when, versus/team, where it ended up
//   2. Money: cost of the slot, collected from players, refunded, Kicko fees
//   3. What happened: cancellation / host decision, every refund with its reason
//   4. Timeline: started, each join, every M-Pesa prompt and result, refunds,
//      deadline, the booking it became, the payout
//   5. Sides: everyone who joined (removed players too), captain, what each paid
//      and got back
//   6. The booking it became (links to the transaction), references

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(Number(n)).toLocaleString()}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

const PHASE: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' | 'muted' }> = {
  joining: { label: 'Players joining', tone: 'warn' },
  paying: { label: 'Collecting payments', tone: 'warn' },
  awaiting_decision: { label: 'Host must decide', tone: 'bad' },
  funded: { label: 'Went ahead, fully paid', tone: 'good' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};
const PURPOSE: Record<string, string> = { booking: 'booking', session_share: 'share', session_topup: 'top-up', session_remainder: 'remainder' };
const PAYOUT_STATUS: Record<string, string> = { pending: 'waiting to pay out', holding: 'checked in, paying soon', releasing: 'sending now', held: 'on hold', paid: 'paid out', failed: 'failed', cancelled: 'cancelled' };

type Event = { at: string; title: string; detail?: string | null; tone?: 'good' | 'bad' | 'warn' };

export default function AdminSessionDetailPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<AdminSessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await adminApi.getSession(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this session.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(
    d
      ? [
          { label: 'Dashboard', href: '/admin-dashboard' },
          { label: 'Payments', href: '/admin-dashboard/payments' },
          { label: 'Match sessions', href: '/admin-dashboard/payments/sessions' },
          { label: d.session.venue?.name ?? 'Session' },
        ]
      : null,
  );

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!d) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const { session: s, participants, payments, refunds, bookings, payouts, teams, capacity, users } = d;
  const name = (uid: string | null | undefined) => (uid && users[uid]?.name) || 'someone';
  const byId = new Map(participants.map((p) => [p.id, p]));
  // 'cancelled' is money that came in too late and was sent back whole, so it counts as paid here to balance its refund.
  const cameIn = (status: string) => status === 'success' || status === 'cancelled';
  const paidBy = (pid: string) => payments.filter((p) => p.session_participant_id === pid && cameIn(p.status)).reduce((a, p) => a + Number(p.amount), 0);
  const refundedTo = (pid: string) => refunds.filter((r) => r.session_participant_id === pid && r.status !== 'denied').reduce((a, r) => a + Number(r.amount), 0);
  const collected = payments.filter((p) => cameIn(p.status)).reduce((a, p) => a + Number(p.amount), 0);
  const refunded = refunds.filter((r) => r.status !== 'denied').reduce((a, r) => a + Number(r.amount), 0);
  const booking = bookings[0] ?? null;
  const payout = payouts[0] ?? null;
  const ph = PHASE[s.phase] ?? { label: s.phase, tone: 'muted' as const };
  const isTeam = s.kind === 'team';

  // Older sessions have no cancellation_reason saved; their refunds still carry it.
  const refundReasons = [...new Set(refunds.map((r) => r.reason?.trim()).filter(Boolean))] as string[];
  const cancelReason = s.cancellation_reason ?? (s.phase === 'cancelled' ? (refundReasons.find((r) => /cancel/i.test(r)) ?? null) : null);

  // Things worth a second look.
  const warnings: string[] = [];
  for (const p of participants) {
    const paid = paidBy(p.id);
    const back = refundedTo(p.id);
    if (back > paid + 0.01) warnings.push(`${name(p.user_id)} got back ${kes(back)} but only paid ${kes(paid)}.`);
  }
  if (s.phase === 'cancelled' && collected > 0 && refunded === 0) warnings.push(`Cancelled with ${kes(collected)} collected and nothing refunded.`);
  if (['joining', 'paying', 'awaiting_decision'].includes(s.phase) && new Date(s.end_at).getTime() < Date.now()) warnings.push('The game time has passed but the session never finished.');
  if (s.phase === 'funded' && !booking) warnings.push('Fully paid but no booking was created, so the venue may not know about this game.');

  // Timeline.
  const events: Event[] = [];
  events.push({ at: s.created_at, title: `${name(s.organizer_id)} started the session`, detail: `${isTeam ? 'Team game' : 'Versus game'} · slot costs ${kes(s.total_cost)}` });
  for (const p of participants) events.push({ at: p.joined_at, title: `${name(p.user_id)} joined ${isTeam ? 'the team' : `the ${p.side} side`}`, detail: [p.is_captain ? 'Captain' : null, p.status === 'removed' ? 'Later removed or left' : null].filter(Boolean).join(' · ') || null });
  for (const p of payments) {
    events.push({ at: p.initiated_at, title: `M-Pesa prompt to ${p.phone_number}`, detail: `${kes(p.amount)} ${PURPOSE[p.purpose] ?? p.purpose} for ${name(p.payer_id)}` });
    if ((p.status === 'success' || p.status === 'cancelled') && p.completed_at) events.push({ at: p.completed_at, title: `${name(p.payer_id)} paid ${kes(p.amount)}${p.status === 'cancelled' ? ' too late, so it was sent back' : ''}`, detail: p.mpesa_receipt ? `M-Pesa ${p.mpesa_receipt}` : p.provider_reference ? `Ref ${p.provider_reference}` : null, tone: 'good' });
    if (p.status === 'failed' || p.status === 'cancelled') events.push({ at: p.completed_at ?? p.initiated_at, title: `Payment ${p.status} for ${name(p.payer_id)}`, detail: p.result_desc, tone: 'bad' });
  }
  for (const r of refunds) {
    const who = name(byId.get(r.session_participant_id ?? '')?.user_id);
    events.push({ at: r.created_at, title: `${kes(r.amount)} refund for ${who}`, detail: `${r.reason?.trim() || 'No reason recorded'} (${Number(r.pct)}%)${r.requested_by ? ` · asked by ${name(r.requested_by)}` : ''}`, tone: 'warn' });
  }
  if (booking) events.push({ at: booking.created_at, title: 'Fully paid: booked with the venue', detail: kes(booking.total_amount), tone: 'good' });
  for (const p of payouts) {
    if (p.code_entered_at) events.push({ at: p.code_entered_at, title: `Match code entered by ${name(p.code_entered_by)}`, tone: 'good' });
    if (p.held_at) events.push({ at: p.held_at, title: 'Payout put on hold', detail: p.hold_reason === 'reported' ? `${name(p.reported_by)}: "${p.report_note ?? ''}"` : 'No match code entered', tone: 'bad' });
    if (p.resolved_at) events.push({ at: p.resolved_at, title: `Owner payout ${PAYOUT_STATUS[p.status] ?? p.status}`, detail: p.failure_reason, tone: p.status === 'paid' ? 'good' : p.status === 'failed' ? 'bad' : undefined });
  }
  if (s.phase === 'cancelled') {
    const lastAt = [...refunds.map((r) => r.created_at), s.phase_deadline].sort().pop()!;
    events.push({ at: lastAt, title: 'Session cancelled', detail: cancelReason, tone: 'bad' });
  }
  events.sort((a, b) => a.at.localeCompare(b.at));

  const sides: ('home' | 'away')[] = isTeam ? ['home'] : ['home', 'away'];
  const sideName = (side: 'home' | 'away') => {
    const teamId = side === 'home' ? s.home_team_id : s.away_team_id;
    const team = teamId ? teams[teamId] : null;
    return isTeam ? (team ?? 'Team') : `${side === 'home' ? 'Home' : 'Away'}${team ? ` · ${team}` : ''}`;
  };

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.badges}>
          <Text style={[styles.badge, ph.tone === 'good' ? styles.badgeGood : ph.tone === 'warn' ? styles.badgeWarn : ph.tone === 'bad' ? styles.badgeBad : styles.badgeMuted]}>{ph.label}</Text>
          <Text style={[styles.badge, styles.badgeMuted]}>{isTeam ? 'Team game' : 'Versus'}</Text>
        </View>
        <Text style={styles.title}>{s.venue?.name ?? 'Venue'}</Text>
        <LinkButton href={`/admin-dashboard/venues/${s.venue?.id}` as any} label="Venue page" />
        <Text style={styles.meta}>
          {when(s.start_at)}–{timeOf(s.end_at)} · {s.venue?.location}
        </Text>
        <Text style={styles.meta}>Hosted by {name(s.organizer_id)}</Text>
      </View>

      {/* Money */}
      <View style={styles.card}>
        <View style={styles.kv}>
          <Text style={styles.k}>Slot price</Text>
          <Text style={styles.v}>{kes(s.total_cost)}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Collected from players</Text>
          <Text style={styles.vBig}>{kes(collected)}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Refunded</Text>
          <Text style={[styles.v, refunded > 0 && styles.red]}>{kes(refunded)}</Text>
        </View>
        <View style={[styles.kv, styles.kvLast]}>
          <Text style={styles.k}>Kept (fees{booking ? ' + slot' : ''})</Text>
          <Text style={styles.v}>{kes(collected - refunded)}</Text>
        </View>
      </View>

      {warnings.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Needs a look</Text>
          <View style={styles.warnBox}>
            {warnings.map((w, i) => (
              <Text key={i} style={styles.warnText}>
                {w}
              </Text>
            ))}
          </View>
        </View>
      )}

      {/* What happened */}
      {(cancelReason || s.decision_reason || refunds.length > 0) && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>What happened</Text>
          <View style={styles.happened}>
            {cancelReason && <Text style={styles.happenedText}>Cancelled: {cancelReason}</Text>}
            {s.decision_reason && <Text style={styles.happenedText}>Why the host had to decide: {s.decision_reason}</Text>}
            {refunds.map((r) => (
              <Text key={r.id} style={styles.happenedText}>
                {name(byId.get(r.session_participant_id ?? '')?.user_id)} got {kes(r.amount)} back ({Number(r.pct)}%): {r.reason?.trim() || 'no reason recorded'}.
              </Text>
            ))}
          </View>
        </View>
      )}

      {/* Sides */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Players</Text>
        {sides.map((side) => {
          const people = participants.filter((p) => p.side === side);
          const inNow = people.filter((p) => p.status === 'accepted').length;
          return (
            <View key={side} style={styles.side}>
              <Text style={styles.sideTitle}>
                {sideName(side)} · {inNow} of {capacity[side]}
              </Text>
              {people.length === 0 ? (
                <Text style={styles.sub}>Nobody joined this side.</Text>
              ) : (
                <View style={styles.list}>
                  {people.map((p, i) => {
                    const u: TxUser | undefined = users[p.user_id];
                    const paid = paidBy(p.id);
                    const back = refundedTo(p.id);
                    return (
                      <View key={p.id} style={[styles.person, i < people.length - 1 && styles.sep, p.status === 'removed' && styles.removed]}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{(u?.name?.trim()[0] ?? '?').toUpperCase()}</Text>
                        </View>
                        <View style={styles.flex}>
                          {u ? (
                            <LinkButton href={`/admin-dashboard/users/${u.id}` as any} label={u.name} variant="quiet" />
                          ) : (
                            <Text style={styles.personName}>Unknown</Text>
                          )}
                          <Text style={styles.sub} numberOfLines={1}>
                            {[p.is_captain ? 'Captain' : null, p.status === 'removed' ? 'Removed or left' : null, u?.phone].filter(Boolean).join(' · ') || ' '}
                          </Text>
                          <Text style={styles.sub}>
                            Paid {kes(paid)}
                            {back > 0 ? ` · got back ${kes(back)}` : ''}
                          </Text>
                        </View>
                        {u?.phone && (
                          <View style={styles.contact}>
                            <Pressable onPress={() => Linking.openURL(`tel:${u.phone}`)} style={styles.contactBtn}>
                              <Text style={styles.contactText}>Call</Text>
                            </Pressable>
                            <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(u.phone!)}`)} style={styles.contactBtn}>
                              <Text style={styles.contactText}>WhatsApp</Text>
                            </Pressable>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Timeline */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Timeline</Text>
        <View>
          {events.map((e, i) => (
            <View key={i} style={styles.event}>
              <View style={styles.rail}>
                <View style={[styles.dot, e.tone === 'good' ? styles.dotGood : e.tone === 'bad' ? styles.dotBad : e.tone === 'warn' ? styles.dotWarn : null]} />
                {i < events.length - 1 && <View style={styles.line} />}
              </View>
              <View style={styles.eventBody}>
                <Text style={styles.eventTitle}>{e.title}</Text>
                {e.detail ? <Text style={styles.sub}>{e.detail}</Text> : null}
                <Text style={styles.eventWhen}>{when(e.at)}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Booking + references */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Booking and references</Text>
        <View style={styles.card}>
          {booking ? (
            <Link href={`/admin-dashboard/payments/transactions/${booking.id}` as any} asChild>
              <Pressable style={StyleSheet.flatten([styles.kv, styles.linkRow])}>
                <Text style={styles.k}>Booking it became</Text>
                <Text style={styles.link}>See transaction ›</Text>
              </Pressable>
            </Link>
          ) : (
            <View style={styles.kv}>
              <Text style={styles.k}>Booking</Text>
              <Text style={styles.v}>{s.phase === 'cancelled' ? 'None: cancelled before it was paid in full' : 'Not yet: not fully paid'}</Text>
            </View>
          )}
          {payout && (
            <View style={styles.kv}>
              <Text style={styles.k}>Owner payout</Text>
              <Text style={styles.v}>
                {kes(payout.amount)} · {PAYOUT_STATUS[payout.status] ?? payout.status}
              </Text>
            </View>
          )}
          <View style={styles.kv}>
            <Text style={styles.k}>Deadline for this stage</Text>
            <Text style={styles.v}>{when(s.phase_deadline)}</Text>
          </View>
          <View style={[styles.kv, styles.kvLast]}>
            <Text style={styles.k}>Session ID</Text>
            <Text style={styles.mono} selectable>
              {s.id}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 760 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  flex: { flex: 1, minWidth: 0 },
  red: { color: colors.danger },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },

  head: { marginBottom: 14, gap: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  badgeGood: { backgroundColor: colors.accentSoft, color: colors.text },
  badgeWarn: { backgroundColor: colors.accent, color: colors.accentText },
  badgeBad: { backgroundColor: colors.danger, color: '#fff' },
  badgeMuted: { backgroundColor: colors.surface2, color: colors.textSoft },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  vBig: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.text },
  mono: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft },
  linkRow: {},
  link: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },

  section: { marginTop: 26, gap: 10 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  warnBox: { padding: 14, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.danger, backgroundColor: colors.surface, gap: 6 },
  warnText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.danger, lineHeight: 19 },
  happened: { padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 8 },
  happenedText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, lineHeight: 20 },

  side: { gap: 6 },
  sideTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, flexWrap: 'wrap' },
  removed: { opacity: 0.6 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  personName: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  contact: { flexDirection: 'row', gap: 6 },
  contactBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  contactText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text },

  event: { flexDirection: 'row', gap: 12 },
  rail: { width: 14, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.surface2, borderWidth: 2, borderColor: colors.border, marginTop: 3 },
  dotGood: { backgroundColor: colors.accent, borderColor: colors.accent },
  dotBad: { backgroundColor: colors.danger, borderColor: colors.danger },
  dotWarn: { backgroundColor: colors.bg, borderColor: colors.accent },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  eventBody: { flex: 1, minWidth: 0, paddingBottom: 14 },
  eventTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  eventWhen: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft, marginTop: 2 },
});
