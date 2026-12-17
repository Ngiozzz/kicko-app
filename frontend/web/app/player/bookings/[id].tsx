import { useCallback, useState } from 'react';
import { HowToFind } from '../../../src/components/VenueMap';
import { directionsUrl } from '../../../src/lib/placesApi';
import { Image, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { bookingsApi, paymentsApi, Booking, BookingParticipant, BookingReceipt, Payment, isPending } from '../../../src/lib/bookingsApi';
import { usePaymentPolling, isLivePayment, shouldKeepWaiting, PAYMENT_TIMEOUT_MESSAGE } from '../../../src/lib/usePaymentPolling';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { getSportContent } from '../../../src/content/sportContent';
import { useBreadcrumb } from '../../../src/lib/breadcrumbContext';
import { MatchCodeCard } from '../../../src/components/player/MatchCodeCard';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { PushPrompt } from '../../../src/components/player/PushPrompt';
import { LinkButton } from '../../../src/components/ui';
import { MPESA_CODE_FONT } from '../../../src/lib/mpesaCode';
import { useMpesaNumber } from '../../../src/components/MpesaNumber';

const NAIROBI = 'Africa/Nairobi';

function statusBadge(b: Booking): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (b.status === 'cancelled') return { label: `Cancelled${b.refund_pct ? ` · ${b.refund_pct}% refunded` : ''}`, tone: 'bad' };
  if (b.status === 'completed') return { label: 'Played', tone: 'good' };
  if (b.payment_status === 'paid') return { label: 'Confirmed', tone: 'good' };
  return { label: 'Awaiting payment', tone: 'warn' };
}

// Short form of statusBadge's label for the breadcrumb's last segment —
// no refund-percentage suffix, that belongs in the page body, not the trail.
function bookingCrumbLabel(b: Booking): string {
  if (b.status === 'cancelled') return 'Cancelled';
  if (b.status === 'completed') return 'Completed';
  if (b.payment_status === 'paid') return 'Confirmed';
  return 'Awaiting payment';
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: NAIROBI, weekday: 'long', day: 'numeric', month: 'long' });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: NAIROBI, hour: '2-digit', minute: '2-digit', hour12: false });
const paidAtLabel = (iso: string) =>
  new Date(iso).toLocaleString('en-KE', { timeZone: NAIROBI, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

function durationLabel(startIso: string, endIso: string): string {
  const minutes = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} hr${hours === 1 ? '' : 's'}` : `${hours.toFixed(1)} hrs`;
}

// "Today", "Tomorrow", "In 5 days" — the line players actually glance at.
function whenHint(startIso: string): string | null {
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: NAIROBI });
  const start = new Date(startIso);
  const today = new Date();
  const diffDays = Math.round((new Date(day(start)).getTime() - new Date(day(today)).getTime()) / 86400000);
  if (start.getTime() < today.getTime()) return null;
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays < 7) return `In ${diffDays} days`;
  return null;
}

export default function BookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const narrow = width < 760;

  const [booking, setBooking] = useState<Booking | null>(null);
  const [receipts, setReceipts] = useState<BookingReceipt[]>([]);
  const [participants, setParticipants] = useState<BookingParticipant[]>([]);
  const [myParticipant, setMyParticipant] = useState<BookingParticipant | null>(null);
  const [isOrganizer, setIsOrganizer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [responding, setResponding] = useState(false);
  const mpesa = useMpesaNumber();
  const sharePhone = mpesa.phone;
  const [payingShare, setPayingShare] = useState(false);
  const [pendingSharePayment, setPendingSharePayment] = useState<Payment | null>(null);
  const [canClaimOpenSlot, setCanClaimOpenSlot] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await bookingsApi.get(id);
      setBooking(res.booking);
      setReceipts(res.my_payments ?? []);
      setParticipants(res.participants ?? []);
      setMyParticipant(res.my_participant ?? null);
      setIsOrganizer(res.is_organizer ?? false);
      setCanClaimOpenSlot(res.can_claim_open_slot ?? false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this booking.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function handleCancel() {
    if (!booking) return;
    setCancelling(true);
    setError(null);
    try {
      const { booking: updated } = await bookingsApi.cancel(booking.id);
      setBooking(updated);
      setConfirmingCancel(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel this booking.');
    } finally {
      setCancelling(false);
    }
  }

  async function handleRespond(accept: boolean) {
    if (!booking) return;
    setResponding(true);
    setError(null);
    try {
      const { booking: updated } = await bookingsApi.respond(booking.id, accept);
      setBooking(updated);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not respond to this invite.');
    } finally {
      setResponding(false);
    }
  }

  async function handlePayShare() {
    if (!booking || !sharePhone.trim()) {
      setError('Enter the phone number to receive the M-Pesa prompt on.');
      return;
    }
    setPayingShare(true);
    setError(null);
    try {
      const { payment } = await bookingsApi.paySplitShare(booking.id, sharePhone.trim(), mpesa.savePhone);
      setPendingSharePayment(payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start payment.');
    } finally {
      setPayingShare(false);
    }
  }

  async function handleClaimOpenSlot() {
    if (!booking) return;
    setClaiming(true);
    setError(null);
    try {
      await bookingsApi.claimOpenSlot(booking.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim this spot.');
    } finally {
      setClaiming(false);
    }
  }

  async function handleConfirmShare(): Promise<'pending' | void> {
    if (!pendingSharePayment) return;
    setPayingShare(true);
    setError(null);
    try {
      const result = await paymentsApi.confirmSplitShare(pendingSharePayment.id);
      if (isPending(result)) return 'pending';
      setPendingSharePayment(null);
      if (result.booking) setBooking(result.booking);
      await load();
    } catch (err) {
      if (shouldKeepWaiting(pendingSharePayment, err)) return 'pending';
      setError(err instanceof Error ? err.message : 'Could not confirm payment.');
      if (isLivePayment(pendingSharePayment)) setPendingSharePayment(null);
    } finally {
      setPayingShare(false);
    }
  }

  usePaymentPolling(pendingSharePayment, handleConfirmShare, () => setError(PAYMENT_TIMEOUT_MESSAGE));

  useBreadcrumb(
    booking
      ? [
          { label: 'Home', href: '/player' },
          { label: 'Bookings', href: '/player/bookings' },
          { label: booking.venue.name, href: `/player/explore/${booking.venue.id}` },
          { label: bookingCrumbLabel(booking) },
        ]
      : null
  );

  if (error && !booking) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }
  if (!booking) {
    return (
      <View style={styles.center}>
        <KickoLoader inline />
      </View>
    );
  }

  const badge = statusBadge(booking);
  const isSplit = booking.booking_type === 'split';
  const isUpcoming = new Date(booking.start_at).getTime() > Date.now();
  const isLive = booking.status === 'confirmed' || booking.status === 'pending_payment';
  // A group game is managed on its own page; the server refuses to cancel it here.
  const groupGameId = booking.session_id;
  const canCancel = isLive && !groupGameId && (!isSplit || isOrganizer);
  const iCanRespond = isSplit && myParticipant?.status === 'invited';
  const iCanPayShare = isSplit && booking.status === 'pending_payment' && myParticipant?.status === 'accepted' && !myParticipant.paid;
  const showMatchCode = booking.payment_status === 'paid' && booking.status !== 'cancelled';
  const hint = isLive ? whenHint(booking.start_at) : null;
  const photo = booking.venue.photos?.[0];
  const formatLabel = booking.format ? getSportContent(booking.venue.sport).sessionFormats.find((f) => f.key === booking.format)?.label ?? booking.format : null;
  const mapsUrl = directionsUrl(booking.venue);

  // ── Sections ───────────────────────────────────────────────────────────

  const header = (
    <View style={styles.header}>
      <View style={styles.badgeRow}>
        <Text style={[styles.badge, styles[`badge_${badge.tone}`]]}>{badge.label}</Text>
        {hint && <Text style={styles.hint}>{hint}</Text>}
      </View>
      <View style={styles.titleRow}>
        <SportIcon sport={booking.venue.sport as Sport} size={narrow ? 20 : 24} />
        <Text style={[styles.title, narrow && styles.titleNarrow]}>{booking.venue.name}</Text>
        {formatLabel && <Text style={styles.formatTag}>{formatLabel}</Text>}
      </View>
      <Text style={[styles.when, narrow && styles.whenNarrow]}>{dayLabel(booking.start_at)}</Text>
      <Text style={styles.whenTime}>
        {timeLabel(booking.start_at)} – {timeLabel(booking.end_at)} · {durationLabel(booking.start_at, booking.end_at)}
        {booking.is_walk_in ? ' · walk-in' : ''}
      </Text>
    </View>
  );

  const venueSection = (
    <View style={styles.section}>
      {photo ? (
        <Image source={{ uri: photo }} style={[styles.photo, narrow && styles.photoNarrow]} resizeMode="cover" accessibilityLabel={`${booking.venue.name} photo`} />
      ) : null}
      <Text style={styles.sectionLabel}>Getting there</Text>
      <Text style={styles.venueName}>{booking.venue.name}</Text>
      <Text style={styles.venueLocation}>{booking.venue.location}</Text>
      <HowToFind note={booking.venue.directions_note} />
      <View style={styles.linkRow}>
        <Pressable onPress={() => Linking.openURL(mapsUrl)} accessibilityRole="link" style={styles.chip}>
          <Text style={styles.chipText}>Directions</Text>
        </Pressable>
        <Pressable onPress={() => router.push(`/player/explore/${booking.venue.id}` as any)} accessibilityRole="link" style={styles.chip}>
          <Text style={styles.chipText}>Venue page</Text>
        </Pressable>
      </View>
    </View>
  );

  const cancelledSection =
    booking.status === 'cancelled' ? (
      <View style={styles.reasonBox}>
        <Text style={styles.reasonLabel}>Cancelled</Text>
        <Text style={styles.reasonText}>
          {booking.cancelled_at && new Date(booking.cancelled_at).toLocaleString('en-KE', { timeZone: NAIROBI, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          {booking.refund_amount != null && booking.refund_amount > 0
            ? ` — KES ${booking.refund_amount.toLocaleString()} refunded (${booking.refund_pct}% of the venue rate, per the cancellation policy).`
            : ' — no refund was due at the time of cancellation.'}
        </Text>
      </View>
    ) : null;

  const receiptSection = (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{booking.payment_status === 'paid' ? 'Receipt' : 'Price'}</Text>
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Pitch · {durationLabel(booking.start_at, booking.end_at)}</Text>
        <Text style={styles.rowValue}>KES {booking.subtotal.toLocaleString()}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Kicko booking fee</Text>
        <Text style={styles.rowValue}>KES {booking.service_fee.toLocaleString()}</Text>
      </View>
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.totalLabel}>{isSplit ? `Total · split ${participants.length} ways` : booking.payment_status === 'paid' ? 'Total paid' : 'Total due'}</Text>
        <Text style={styles.totalValue}>KES {booking.total_amount.toLocaleString()}</Text>
      </View>

      {receipts.map((r) => (
        <View key={r.id} style={styles.paidBox}>
          <View style={styles.paidTop}>
            <Text style={styles.paidTitle}>
              ✓ Paid with {r.method}
              {isSplit ? ` · KES ${r.amount.toLocaleString()}` : ''}
            </Text>
            {r.paid_at && <Text style={styles.paidMeta}>{paidAtLabel(r.paid_at)}</Text>}
          </View>
          <Text style={styles.paidMeta}>From {r.phone}</Text>
          {r.mpesa_code ? (
            <Text style={styles.paidRef} selectable>
              M-Pesa code <Text style={styles.paidCode}>{r.mpesa_code}</Text>
            </Text>
          ) : (
            r.reference && (
              <Text style={styles.paidRef} selectable>
                Ref {r.reference.replace(/^KCK-/, '').slice(0, 8).toUpperCase()}
              </Text>
            )
          )}
        </View>
      ))}
    </View>
  );

  const participantsSection = isSplit ? (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>
        {participants.length === 2 ? 'Singles' : 'Doubles'} · who's playing{booking.is_open ? ' (open to the public)' : ''}
      </Text>
      {participants.map((p) => (
        <View key={p.id} style={styles.participantRow}>
          <Text style={styles.participantName} numberOfLines={1}>
            {p.status === 'open' ? 'Open spot' : p.user?.name}
            {p.is_organizer ? <Text style={styles.organizerTag}> · Organizer</Text> : null}
          </Text>
          <Text style={[styles.participantStatus, p.paid && styles.participantPaid]}>
            {p.status === 'open'
              ? 'Waiting for a player'
              : p.status === 'invited'
                ? 'Invited'
                : p.status === 'declined'
                  ? 'Declined'
                  : p.paid
                    ? 'Paid'
                    : 'Accepted · not paid'}
          </Text>
        </View>
      ))}
    </View>
  ) : null;

  const actionsSection = (
    <View>
      {error && <Text style={styles.error}>{error}</Text>}

      {canClaimOpenSlot && (
        <Pressable disabled={claiming} onPress={handleClaimOpenSlot} style={[styles.btn, claiming && styles.btnDisabled]}>
          <Text style={styles.btnText}>{claiming ? 'Claiming…' : 'Claim this spot'}</Text>
        </Pressable>
      )}

      {iCanRespond && (
        <View style={styles.inviteRow}>
          <Pressable disabled={responding} onPress={() => handleRespond(true)} style={[styles.btn, styles.btnInline]}>
            <Text style={styles.btnText}>Accept</Text>
          </Pressable>
          <Pressable disabled={responding} onPress={() => handleRespond(false)} style={[styles.btn, styles.btnOutline, styles.btnInline]}>
            <Text style={styles.btnOutlineText}>Decline</Text>
          </Pressable>
        </View>
      )}

      {iCanPayShare &&
        (!pendingSharePayment ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Your share · KES {myParticipant?.share_amount.toLocaleString()}</Text>
            <View style={{ marginBottom: 12 }}>{mpesa.picker}</View>
            <Pressable disabled={payingShare} onPress={handlePayShare} style={[styles.btn, payingShare && styles.btnDisabled]}>
              <Text style={styles.btnText}>{payingShare ? 'Starting…' : 'Pay my share with M-Pesa'}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.section, styles.stkPanel]}>
            <Text style={styles.stkBody}>
              Check <Text style={styles.stkStrong}>{pendingSharePayment.phone_number}</Text> and enter your M-Pesa PIN to pay{' '}
              <Text style={styles.stkStrong}>KES {pendingSharePayment.amount.toLocaleString()}</Text>.
            </Text>
            {isLivePayment(pendingSharePayment) ? (
              <Text style={styles.stkBody}>Waiting for M-Pesa to confirm…</Text>
            ) : (
              <LinkButton onPress={handleConfirmShare} disabled={payingShare} variant="quiet" label={payingShare ? 'Confirming…' : 'Simulate M-Pesa confirmation'} style={{ alignSelf: 'center' }} />
            )}
          </View>
        ))}

      <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => router.push(`/player/explore/${booking.venue.id}` as any)}>
        <Text style={styles.btnOutlineText}>Book {booking.venue.name} again</Text>
      </Pressable>

      {groupGameId && (
        <LinkButton onPress={() => router.push(`/player/sessions/${groupGameId}` as any)} label="Go to the group game" style={{ alignSelf: 'center', marginTop: 14 }} />
      )}

      {canCancel &&
        (!confirmingCancel ? (
          <LinkButton onPress={() => setConfirmingCancel(true)} variant="danger" label="Cancel booking" style={{ alignSelf: 'center', marginTop: 14 }} />
        ) : (
          <View style={styles.cancelConfirm}>
            <Text style={styles.cancelConfirmText}>Cancel this booking? Any refund follows the cancellation policy; the booking fee isn't refunded.</Text>
            <View style={styles.inviteRow}>
              <Pressable disabled={cancelling} onPress={handleCancel} style={[styles.btn, styles.btnDanger, styles.btnInline, cancelling && styles.btnDisabled]}>
                <Text style={styles.btnDangerText}>{cancelling ? 'Cancelling…' : 'Yes, cancel'}</Text>
              </Pressable>
              <Pressable disabled={cancelling} onPress={() => setConfirmingCancel(false)} style={[styles.btn, styles.btnOutline, styles.btnInline]}>
                <Text style={styles.btnOutlineText}>Keep it</Text>
              </Pressable>
            </View>
          </View>
        ))}
    </View>
  );

  const matchCode = showMatchCode ? <MatchCodeCard framed {...(booking.session_id ? { sessionId: booking.session_id } : { bookingId: booking.id })} /> : null;
  const pushPrompt = isLive && isUpcoming ? <PushPrompt /> : null;

  // Phones: one column, in the order a player needs on game day.
  if (narrow) {
    return (
      <View style={styles.stack}>
        {header}
        {cancelledSection}
        {matchCode}
        {receiptSection}
        {participantsSection}
        {venueSection}
        {pushPrompt}
        {actionsSection}
      </View>
    );
  }

  return (
    <View style={styles.layout}>
      <View style={styles.mainCol}>
        {header}
        {cancelledSection}
        {matchCode}
        {venueSection}
        {pushPrompt && <View style={{ marginTop: 20 }}>{pushPrompt}</View>}
      </View>
      <View style={styles.sideCol}>
        <View style={styles.card}>
          {receiptSection}
          {participantsSection}
        </View>
        {actionsSection}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 14 },

  stack: { gap: 16, paddingBottom: 32 },
  layout: { flexDirection: 'row', gap: 40, alignItems: 'flex-start' },
  mainCol: { flex: 1.5, minWidth: 0, gap: 20 },
  sideCol: { flex: 1, minWidth: 300, maxWidth: 400 },

  header: { gap: 4 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  hint: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { fontFamily: fonts.serif, fontSize: 30, color: colors.text, flexShrink: 1 },
  titleNarrow: { fontSize: 24 },
  formatTag: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
  },
  when: { fontFamily: fonts.serifMedium, fontSize: 19, color: colors.text, marginTop: 10 },
  whenNarrow: { fontSize: 17 },
  whenTime: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft },

  badge: { alignSelf: 'flex-start', fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 5, paddingHorizontal: 11, borderRadius: radius.pill, overflow: 'hidden' },
  badge_good: { backgroundColor: colors.accentSoft, color: colors.accent },
  badge_warn: { backgroundColor: colors.surface2, color: colors.textSoft },
  badge_bad: { backgroundColor: colors.surface2, color: colors.danger },

  section: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 18 },
  sectionLabel: { fontFamily: fonts.sansBold, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.textSoft, marginBottom: 10 },
  card: { gap: 16 },

  photo: { width: '100%', height: 200, borderRadius: radius.md, marginBottom: 14, backgroundColor: colors.surface2 },
  photoNarrow: { height: 160 },
  venueName: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  venueLocation: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  linkRow: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 16, backgroundColor: colors.bg },
  chipText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },

  reasonBox: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16 },
  reasonLabel: { fontFamily: fonts.sansBold, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, color: colors.danger, marginBottom: 6 },
  reasonText: { fontFamily: fonts.sans, fontSize: 13, color: colors.text, lineHeight: 19 },

  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, gap: 12 },
  rowLabel: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, flexShrink: 1 },
  rowValue: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 4 },
  totalLabel: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text, flexShrink: 1 },
  totalValue: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },

  paidBox: { marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, gap: 3 },
  paidTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  paidTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.good },
  paidMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  paidCode: { fontFamily: MPESA_CODE_FONT, fontWeight: '600', letterSpacing: 0.3 },
  paidRef: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.text, letterSpacing: 0.5 },

  participantRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: 10 },
  participantName: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, flexShrink: 1 },
  organizerTag: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  participantStatus: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  participantPaid: { color: colors.good, fontFamily: fonts.sansSemiBold },

  btn: { marginTop: 14, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center' },
  btnInline: { flex: 1, marginTop: 0 },
  btnDisabled: { opacity: 0.4 },
  btnDanger: { borderWidth: 1, borderColor: colors.danger, backgroundColor: 'transparent' },
  btnDangerText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.danger },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnOutline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.border },
  btnOutlineText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },

  cancelLink: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 10, marginTop: 4 },
  cancelLinkText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.danger },
  cancelConfirm: { marginTop: 14, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.danger, gap: 12 },
  cancelConfirmText: { fontFamily: fonts.sans, fontSize: 13, color: colors.text, lineHeight: 19 },

  phoneInput: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.text,
  },

  inviteRow: { flexDirection: 'row', gap: 10, marginTop: 14 },

  stkPanel: { alignItems: 'center' },
  stkBody: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, textAlign: 'center', lineHeight: 19, marginBottom: 10 },
  stkStrong: { fontFamily: fonts.sansBold, color: colors.text },
  confirmLink: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, textDecorationLine: 'underline' },
});
