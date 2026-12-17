import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminTransaction, TxUser } from '../../../../src/lib/adminApi';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { LinkButton } from '../../../../src/components/ui';
import { MPESA_CODE_FONT } from '../../../../src/lib/mpesaCode';
import { copyToClipboard } from '../../../../src/lib/copyToClipboard';

/** "KCK-8bc517c1-9662-…-fa0e2b5b48f2" → "KCK-8bc517c1…48f2", so it fits one line on a phone. */
const shortRef = (ref: string) => (ref.length > 20 ? `${ref.slice(0, 12)}…${ref.slice(-4)}` : ref);

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copy ${text}`}
      hitSlop={8}
      onPress={async () => {
        if (await copyToClipboard(text)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }
      }}
      style={styles.copyBtn}
    >
      <Text style={styles.copyText}>{copied ? 'Copied' : 'Copy'}</Text>
    </Pressable>
  );
}

/**
 * One payment's references, one short line each so nothing wraps on a
 * phone: the M-Pesa code (the one people quote), who paid, and Paystack's
 * own reference shortened (Copy gives the full one, for Paystack search).
 */
function PaymentCodeBlock({ code, payer, paystackRef }: { code: string | null; payer: string; paystackRef: string | null }) {
  return (
    <View style={styles.codeBlock}>
      <View style={styles.codeLine}>
        <Text style={styles.k}>M-Pesa code</Text>
        <View style={styles.codeValue}>
          <Text style={[styles.code, !code && styles.codeMissing]} selectable numberOfLines={1}>
            {code ?? 'Not given'}
          </Text>
          {code && <CopyButton text={code} />}
        </View>
      </View>
      <View style={styles.codeLine}>
        <Text style={styles.codeLabel}>Paid by</Text>
        <Text style={styles.codeSub} numberOfLines={1}>
          {payer}
        </Text>
      </View>
      {paystackRef && (
        <View style={styles.codeLine}>
          <Text style={styles.codeLabel}>Paystack ref</Text>
          <View style={styles.codeValue}>
            <Text style={styles.codeSub} numberOfLines={1}>
              {shortRef(paystackRef)}
            </Text>
            <CopyButton text={paystackRef} />
          </View>
        </View>
      )}
    </View>
  );
}

// Admin → Payments → Transactions → one transaction: the whole story.
//   1. What it was: venue, when, type, booking status
//   2. Money: player paid = slot price + Kicko fee; refunded; owner payout
//   3. What went wrong (if anything): refund reasons, payout hold / report
//      note / failure, session cancellation reason
//   4. Timeline: booked, every M-Pesa prompt and result, match code, payout,
//      refunds, cancellation, in order
//   5. People: who booked, split participants, everyone in the match session
//      by side with what they paid
//   6. Venue and owner, reference numbers

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(Number(n)).toLocaleString()}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

const TYPE: Record<string, string> = { individual: 'Single booking', split: 'Split with friends', session: 'Match session' };
const BOOKING_STATUS: Record<string, string> = { pending_payment: 'Not paid yet', confirmed: 'Confirmed', completed: 'Played', cancelled: 'Cancelled' };
const PAYOUT_STATUS: Record<string, string> = { pending: 'Waiting to pay out', holding: 'Checked in, paying soon', releasing: 'Sending now', held: 'On hold', paid: 'Paid out', failed: 'Failed', cancelled: 'Cancelled (refunded instead)' };
const REFUND_STATUS: Record<string, string> = { pending: 'Waiting for a decision', approved: 'Approved', denied: 'Denied', completed: 'Refunded' };
const PHASE: Record<string, string> = { joining: 'Players joining', paying: 'Collecting payments', awaiting_decision: 'Host must decide', funded: 'Went ahead, fully paid', cancelled: 'Cancelled' };
const PURPOSE: Record<string, string> = { booking: 'booking', session_share: 'share', session_topup: 'top-up', session_remainder: 'remainder' };

type Event = { at: string; title: string; detail?: string | null; tone?: 'good' | 'bad' | 'warn' };

function Person({ u, extra, right }: { u: TxUser | undefined; extra?: string | null; right?: React.ReactNode }) {
  return (
    <View style={styles.person}>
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
          {[extra, u?.phone, u?.email && !u.email.endsWith('.kicko.internal') ? u.email : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {right}
    </View>
  );
}

export default function AdminTransactionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tx, setTx] = useState<AdminTransaction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTx(await adminApi.getTransaction(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this transaction.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(
    tx
      ? [
          { label: 'Dashboard', href: '/admin-dashboard' },
          { label: 'Payments', href: '/admin-dashboard/payments' },
          { label: 'Transactions', href: '/admin-dashboard/payments/transactions' },
          { label: tx.booking.venue?.name ?? 'Transaction' },
        ]
      : null,
  );

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!tx) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const { booking: b, payments, payouts, refunds, split, session, sessionParticipants, users } = tx;
  const name = (uid: string | null | undefined) => (uid && users[uid]?.name) || 'someone';
  const payout = payouts[0] ?? null;
  const refundedTotal = refunds.filter((r) => r.status === 'completed' || r.status === 'approved').reduce((s, r) => s + Number(r.amount), 0);
  const owner = users[b.venue?.owner_id];
  const sessionPeopleByUser = new Map(sessionParticipants.map((p) => [p.id, p]));

  // What went wrong, in plain words.
  const problems: string[] = [];
  for (const r of refunds) {
    const who = r.session_participant_id ? name(sessionPeopleByUser.get(r.session_participant_id)?.user_id) : name(r.requested_by);
    problems.push(`Refund of ${kes(r.amount)} (${Number(r.pct)}%) for ${who}: ${r.reason?.trim() || 'no reason recorded'}. ${REFUND_STATUS[r.status] ?? r.status}.`);
  }
  if (payout?.hold_reason === 'reported') problems.push(`${name(payout.reported_by)} reported a problem: "${payout.report_note ?? ''}"`);
  if (payout?.hold_reason === 'no_code') problems.push(`No match code was entered${payout.match_code_attempts ? ` (${payout.match_code_attempts} wrong ${payout.match_code_attempts === 1 ? 'try' : 'tries'})` : ''}, so the payout was held.`);
  if (payout?.failure_reason) problems.push(`Payout failed: ${payout.failure_reason}`);
  if (session?.cancellation_reason) problems.push(`Session cancelled: ${session.cancellation_reason}`);
  if (session?.decision_reason) problems.push(`Host's decision: ${session.decision_reason}`);
  if (b.status === 'cancelled' && problems.length === 0) problems.push('Booking cancelled. No reason was recorded.');

  // Timeline.
  const events: Event[] = [];
  events.push({ at: b.created_at, title: `Booked by ${name(b.player_id)}`, detail: `${TYPE[b.booking_type] ?? b.booking_type} · ${kes(b.total_amount)}` });
  if (session) events.push({ at: session.created_at, title: `Match session started by ${name(session.organizer_id)}`, detail: `Total ${kes(session.total_cost)}` });
  for (const p of payments) {
    events.push({ at: p.initiated_at, title: `M-Pesa prompt sent to ${p.phone_number}`, detail: `${kes(p.amount)} ${PURPOSE[p.purpose] ?? p.purpose} for ${name(p.payer_id)}` });
    if ((p.status === 'success' || p.status === 'cancelled') && p.completed_at) events.push({ at: p.completed_at, title: `${name(p.payer_id)} paid ${kes(p.amount)}${p.status === 'cancelled' ? ' too late, so it was sent back' : ''}`, detail: p.mpesa_receipt ? `M-Pesa ${p.mpesa_receipt}` : p.provider_reference ? `Ref ${p.provider_reference}` : null, tone: 'good' });
    if ((p.status === 'failed' || p.status === 'cancelled') && (p.completed_at ?? p.initiated_at))
      events.push({ at: p.completed_at ?? p.initiated_at, title: `Payment ${p.status === 'cancelled' ? 'cancelled' : 'failed'} for ${name(p.payer_id)}`, detail: p.result_desc, tone: 'bad' });
  }
  if (b.payment_deadline && b.status === 'pending_payment') events.push({ at: b.payment_deadline, title: 'Payment deadline', tone: 'warn' });
  for (const s of sessionParticipants) events.push({ at: s.joined_at, title: `${name(s.user_id)} joined the ${s.side} side`, detail: s.is_captain ? 'Captain' : null });
  for (const p of payouts) {
    events.push({ at: p.created_at, title: `Owner payout of ${kes(p.amount)} queued` });
    if (p.code_entered_at) events.push({ at: p.code_entered_at, title: `Match code entered by ${name(p.code_entered_by)}`, detail: p.release_at ? `Payout due ${when(p.release_at)}` : null, tone: 'good' });
    if (p.held_at) events.push({ at: p.held_at, title: 'Payout put on hold', detail: p.hold_reason === 'reported' ? `Reported by ${name(p.reported_by)}: "${p.report_note ?? ''}"` : 'No match code entered', tone: 'bad' });
    if (p.resolved_at) events.push({ at: p.resolved_at, title: `Payout ${PAYOUT_STATUS[p.status]?.toLowerCase() ?? p.status}`, detail: p.failure_reason, tone: p.status === 'paid' ? 'good' : p.status === 'failed' ? 'bad' : undefined });
  }
  for (const r of refunds) {
    events.push({ at: r.created_at, title: `Refund of ${kes(r.amount)} asked for`, detail: `${r.reason?.trim() || 'No reason recorded'}${r.requested_by ? ` · by ${name(r.requested_by)}` : ''}`, tone: 'warn' });
    if (r.resolved_at) {
      const who = r.session_participant_id ? name(sessionPeopleByUser.get(r.session_participant_id)?.user_id) : name(b.player_id);
      const title = r.status === 'completed' ? `${kes(r.amount)} paid back to ${who}` : r.status === 'approved' ? 'Refund approved' : r.status === 'denied' ? 'Refund denied' : 'Refund updated';
      // Never show the outcome above the request, even if they were saved in the same instant.
      const at = r.resolved_at < r.created_at ? r.created_at : r.resolved_at;
      events.push({ at, title, detail: r.resolved_by ? `By ${name(r.resolved_by)}` : null, tone: r.status === 'denied' ? 'bad' : 'good' });
    }
  }
  if (b.cancelled_at) events.push({ at: b.cancelled_at, title: 'Booking cancelled', tone: 'bad' });
  events.sort((x, y) => x.at.localeCompare(y.at));

  const sides: ('home' | 'away')[] = ['home', 'away'];

  return (
    <View style={styles.page}>
      {/* What it was */}
      <View style={styles.head}>
        <View style={styles.badges}>
          <Text style={[styles.badge, b.status === 'cancelled' ? styles.badgeBad : b.status === 'pending_payment' ? styles.badgeWarn : styles.badgeGood]}>{BOOKING_STATUS[b.status] ?? b.status}</Text>
          <Text style={[styles.badge, styles.badgeMuted]}>{b.is_walk_in ? 'Walk-in' : (TYPE[b.booking_type] ?? b.booking_type)}</Text>
        </View>
        <Text style={styles.title}>{b.venue?.name ?? 'Venue'}</Text>
        <LinkButton href={`/admin-dashboard/venues/${b.venue_id}` as any} label="Venue page" />
        <Text style={styles.meta}>
          {when(b.start_at)}–{timeOf(b.end_at)} · {b.venue?.location}
        </Text>
      </View>

      {/* Money */}
      <View style={styles.card}>
        <View style={styles.kv}>
          <Text style={styles.k}>Player paid</Text>
          <Text style={styles.vBig}>{kes(b.total_amount)}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Slot price (owner)</Text>
          <Text style={styles.v}>{kes(b.subtotal)}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Kicko fee</Text>
          <Text style={styles.v}>{kes(b.service_fee)}</Text>
        </View>
        {refunds.length > 0 && (
          <View style={styles.kv}>
            <Text style={styles.k}>Refunded</Text>
            <Text style={[styles.v, styles.red]}>{kes(refundedTotal)}</Text>
          </View>
        )}
        <View style={[styles.kv, styles.kvLast]}>
          <Text style={styles.k}>Owner payout</Text>
          <Text style={styles.v}>{payout ? `${kes(payout.amount)} · ${PAYOUT_STATUS[payout.status] ?? payout.status}` : 'None'}</Text>
        </View>
      </View>

      {/* What went wrong */}
      {problems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>What happened</Text>
          <View style={styles.problems}>
            {problems.map((p, i) => (
              <Text key={i} style={styles.problem}>
                {p}
              </Text>
            ))}
          </View>
        </View>
      )}

      {/* Timeline */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Timeline</Text>
        <View style={styles.timeline}>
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

      {/* People */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>People</Text>
        <View style={styles.list}>
          <Person u={users[b.player_id]} extra="Booked it" right={users[b.player_id]?.phone ? <ContactButtons phone={users[b.player_id].phone!} /> : null} />
        </View>

        {split.length > 0 && (
          <>
            <Text style={styles.subTitle}>Split between</Text>
            <View style={styles.list}>
              {split.map((s, i) => (
                <View key={s.id} style={i < split.length - 1 ? styles.sep : null}>
                  <Person
                    u={s.user_id ? users[s.user_id] : undefined}
                    extra={`${s.is_organizer ? 'Organiser · ' : ''}${s.status === 'accepted' ? '' : `${s.status} · `}share ${kes(s.share_amount)}`}
                    right={<Text style={[styles.paid, s.paid ? styles.paidYes : styles.paidNo]}>{s.paid ? `Paid ${kes(s.paid_amount)}` : 'Not paid'}</Text>}
                  />
                </View>
              ))}
            </View>
          </>
        )}

        {session && (
          <>
            <Text style={styles.subTitle}>
              Match session · {PHASE[session.phase] ?? session.phase}
            </Text>
            {sides.map((side) => {
              const people = sessionParticipants.filter((p) => p.side === side);
              if (people.length === 0) return null;
              return (
                <View key={side} style={styles.sideBlock}>
                  <Text style={styles.sideTitle}>
                    {side === 'home' ? 'Home side' : 'Away side'} · {people.filter((p) => p.status === 'accepted').length} in
                  </Text>
                  <View style={styles.list}>
                    {people.map((p, i) => (
                      <View key={p.id} style={i < people.length - 1 ? styles.sep : null}>
                        <Person
                          u={users[p.user_id]}
                          extra={[p.is_captain ? 'Captain' : null, p.status === 'removed' ? 'Removed' : null].filter(Boolean).join(' · ') || null}
                          right={<Text style={[styles.paid, p.paid ? styles.paidYes : styles.paidNo]}>{p.paid ? `Paid ${kes(p.paid_amount)}` : 'Not paid'}</Text>}
                        />
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}
          </>
        )}

        {owner && (
          <>
            <Text style={styles.subTitle}>Venue owner</Text>
            <View style={styles.list}>
              <Person u={owner} right={owner.phone ? <ContactButtons phone={owner.phone} /> : null} />
            </View>
          </>
        )}
      </View>

      {/* References */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>References</Text>
        <View style={styles.card}>
          <View style={styles.kv}>
            <Text style={styles.k}>Booking</Text>
            <Text style={styles.mono} selectable>
              {b.id}
            </Text>
          </View>
          {session && (
            <View style={styles.kv}>
              <Text style={styles.k}>Session</Text>
              <Text style={styles.mono} selectable>
                {session.id}
              </Text>
            </View>
          )}
          {payments
            .filter((p) => p.mpesa_receipt || p.provider_reference)
            .map((p) => (
              <PaymentCodeBlock key={p.id} code={p.mpesa_receipt} payer={name(p.payer_id)} paystackRef={p.provider_reference} />
            ))}
          {payout?.provider_reference && (
            <View style={styles.kv}>
              <Text style={styles.k}>Payout</Text>
              <Text style={styles.mono} selectable>
                {payout.provider_reference}
              </Text>
            </View>
          )}
          <View style={[styles.kv, styles.kvLast]}>
            <Text style={styles.k}>Created</Text>
            <Text style={styles.v}>{when(b.created_at)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function ContactButtons({ phone }: { phone: string }) {
  return (
    <View style={styles.contact}>
      <Pressable onPress={() => Linking.openURL(`tel:${phone}`)} style={styles.contactBtn}>
        <Text style={styles.contactText}>Call</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(phone)}`)} style={styles.contactBtn}>
        <Text style={styles.contactText}>WhatsApp</Text>
      </Pressable>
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
  codeBlock: { paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border, gap: 6 },
  codeLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 22 },
  codeValue: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  codeLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  codeSub: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sans, fontSize: 12.5, color: colors.text },
  copyBtn: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  copyText: { fontFamily: fonts.sansMedium, fontSize: 11.5, color: colors.textSoft },
  code: { fontFamily: MPESA_CODE_FONT, fontSize: 15, fontWeight: '600', color: colors.text, letterSpacing: 0.5 },
  codeMissing: { fontFamily: fonts.sans, fontSize: 13.5, fontWeight: '400', color: colors.textSoft },
  mono: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft },

  section: { marginTop: 26, gap: 10 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  subTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft, marginTop: 8 },
  problems: { padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface, gap: 8 },
  problem: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, lineHeight: 20 },

  timeline: { paddingVertical: 4 },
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

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, flexWrap: 'wrap' },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  personName: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  paid: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  paidYes: { backgroundColor: colors.accentSoft, color: colors.text },
  paidNo: { backgroundColor: colors.surface2, color: colors.textSoft },
  sideBlock: { gap: 6 },
  sideTitle: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text, marginTop: 4 },

  contact: { flexDirection: 'row', gap: 6 },
  contactBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  contactText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text },
});
