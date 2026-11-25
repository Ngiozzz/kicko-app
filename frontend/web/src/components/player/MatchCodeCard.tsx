import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { checkinApi, PlayerCheckIn, timeLabel } from '../../lib/checkinApi';
import { useCountdown } from '../../lib/useCountdown';

// States that change on their own as time passes — refetch while in them.
const LIVE_STATES = new Set(['upcoming', 'open', 'missed', 'holding', 'releasing']);
const POLL_MS = 20_000;

/**
 * The player's side of match-code check-in (see backend
 * services/matchCode.service.ts). The booker/captain gets the code near
 * kick-off and shows it to the venue; once the venue enters it, any paid
 * player can report a problem until the hold runs out.
 */
export function MatchCodeCard({ bookingId, sessionId, framed }: { bookingId?: string; sessionId?: string; framed?: boolean }) {
  const [checkin, setCheckin] = useState<PlayerCheckIn | null>(null);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = sessionId ? await checkinApi.forSession(sessionId) : await checkinApi.forBooking(bookingId!);
      setCheckin(res.checkin);
    } catch {
      // The card is extra information on the page; a failed refresh just keeps the last state.
    }
  }, [bookingId, sessionId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!checkin || !LIVE_STATES.has(checkin.state)) return;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [checkin, load]);

  const hold = useCountdown(checkin?.state === 'holding' ? checkin.release_at : null);
  useEffect(() => {
    if (checkin?.state === 'holding' && hold.expired) load();
  }, [hold.expired, checkin?.state, load]);

  async function handleReport() {
    setSending(true);
    setError(null);
    try {
      await checkinApi.report(sessionId ? { session_id: sessionId } : { booking_id: bookingId! }, note.trim());
      setReporting(false);
      setNote('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your report.');
    } finally {
      setSending(false);
    }
  }

  if (!checkin || checkin.state === 'not_required') return null;

  const opensAt = timeLabel(checkin.shows_at);
  const closesAt = timeLabel(checkin.entry_closes_at);

  return (
    <View style={[styles.card, framed && styles.framed]} accessibilityRole="summary">
      <Text style={styles.label}>Match code</Text>

      {checkin.state === 'upcoming' && (
        <Text style={styles.body}>
          {checkin.is_booker
            ? `Your code appears here at ${opensAt}. Show it to the venue staff when you arrive. The venue is only paid once they enter it.`
            : `The organiser gets the match code at ${opensAt} and shows it to the venue staff. The venue is only paid once they enter it.`}
        </Text>
      )}

      {checkin.state === 'open' && checkin.code && (
        <>
          <Text style={styles.code} accessibilityLabel={`Match code ${checkin.code.split('').join(' ')}`}>
            {checkin.code.slice(0, 3)} {checkin.code.slice(3)}
          </Text>
          <Text style={styles.body}>Show this to the venue staff at the pitch. Don't send it to anyone before you're there.</Text>
          <Text style={styles.meta}>The venue can enter it until {closesAt}.</Text>
        </>
      )}

      {checkin.state === 'open' && !checkin.code && (
        <Text style={styles.body}>Waiting for check-in. The organiser shows the code to the venue staff; they can enter it until {closesAt}.</Text>
      )}

      {checkin.state === 'holding' && (
        <>
          <Text style={styles.headline}>Checked in</Text>
          <Text style={styles.body}>
            The venue is paid at {checkin.release_at ? timeLabel(checkin.release_at) : ''}
            <Text style={styles.timer}> ({hold.label} left)</Text>. If the pitch isn't what you paid for, report it before then and Kicko will hold the payment.
          </Text>
          {checkin.can_report && !reporting && (
            <Pressable onPress={() => setReporting(true)} style={styles.reportBtn} accessibilityRole="button">
              <Text style={styles.reportBtnText}>Report a problem</Text>
            </Pressable>
          )}
          {reporting && (
            <View style={styles.reportForm}>
              <Text style={styles.fieldLabel}>What went wrong?</Text>
              <TextInput
                nativeID="match-report-note"
                value={note}
                onChangeText={setNote}
                placeholder="For example: floodlights out, pitch flooded, given a smaller pitch"
                placeholderTextColor={colors.textSoft}
                multiline
                maxLength={500}
                style={styles.input}
              />
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.row}>
                <Pressable disabled={sending || note.trim().length < 5} onPress={handleReport} style={[styles.btn, (sending || note.trim().length < 5) && styles.btnDisabled]}>
                  <Text style={styles.btnText}>{sending ? 'Sending…' : 'Hold the payment'}</Text>
                </Pressable>
                <Pressable onPress={() => setReporting(false)} style={styles.btnGhost}>
                  <Text style={styles.btnGhostText}>Never mind</Text>
                </Pressable>
              </View>
            </View>
          )}
        </>
      )}

      {(checkin.state === 'releasing' || checkin.state === 'paid' || checkin.state === 'failed') && (
        <>
          <Text style={styles.headline}>Checked in</Text>
          <Text style={styles.body}>{checkin.state === 'paid' ? 'The venue has been paid. Enjoy the game.' : 'The venue is being paid. Enjoy the game.'}</Text>
        </>
      )}

      {(checkin.state === 'missed' || (checkin.state === 'held' && checkin.hold_reason === 'no_code')) && (
        <Text style={styles.body}>The venue didn't enter the match code by {closesAt}. Kicko is holding the payment and will look into it with you and the venue.</Text>
      )}

      {checkin.state === 'held' && checkin.hold_reason === 'reported' && (
        <>
          <Text style={styles.headline}>Problem reported</Text>
          <Text style={styles.body}>Kicko is holding the venue's payment while we look into it. We'll let you know the outcome.</Text>
        </>
      )}

      {checkin.state === 'cancelled' && <Text style={styles.body}>After review, Kicko refunded what was paid for the pitch.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  framed: { marginTop: 20, paddingTop: 20, padding: 20, borderTopWidth: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  headline: { fontFamily: fonts.serif, fontSize: 18, color: colors.text },
  code: {
    fontFamily: fonts.sansBold,
    fontSize: 40,
    letterSpacing: 4,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 14,
    textAlign: 'center',
  },
  body: { fontFamily: fonts.sans, fontSize: 13, color: colors.text, lineHeight: 19 },
  meta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  timer: { fontFamily: fonts.sansSemiBold, fontVariant: ['tabular-nums'], color: colors.accent },
  reportBtn: { alignSelf: 'flex-start', marginTop: 4, paddingVertical: 9, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.danger },
  reportBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.danger },
  reportForm: { gap: 8, marginTop: 4 },
  fieldLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  input: {
    minHeight: 72,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontFamily: fonts.sans,
    fontSize: 13.5,
    color: colors.text,
  },
  error: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  btn: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.bg },
  btnGhost: { paddingVertical: 11, paddingHorizontal: 8 },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
