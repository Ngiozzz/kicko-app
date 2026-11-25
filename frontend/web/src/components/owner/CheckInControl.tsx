import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { checkinApi, timeLabel, venueCheckInLabel, VenueCheckIn } from '../../lib/checkinApi';

/**
 * Owner/manager side of match-code check-in, shown under a booking row.
 * The players show their 6-digit code at the pitch; entering it here starts
 * the payout hold. The venue never sees the code itself.
 */
export function CheckInControl({ bookingId, checkin, onCheckedIn }: { bookingId: string; checkin: VenueCheckIn; onCheckedIn: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (checkin.state === 'not_required') return null;

  const tone =
    checkin.state === 'held' || checkin.state === 'missed' || checkin.state === 'failed'
      ? styles.chipBad
      : checkin.state === 'paid' || checkin.state === 'holding' || checkin.state === 'releasing'
        ? styles.chipGood
        : styles.chipNeutral;

  async function handleSubmit() {
    setBusy(true);
    setError(null);
    try {
      const res = await checkinApi.enter(bookingId, code);
      setDone(`Checked in. You're paid at ${timeLabel(res.release_at)} unless a player reports a problem.`);
      setCode('');
      onCheckedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check this game in.');
    } finally {
      setBusy(false);
    }
  }

  const locked = checkin.attempts_left <= 0;
  const digits = code.replace(/\D/g, '');

  return (
    <View style={styles.wrap}>
      <View style={styles.statusRow}>
        <Text style={[styles.chip, tone]}>{venueCheckInLabel(checkin)}</Text>
        {checkin.state === 'upcoming' && <Text style={styles.meta}>Opens {timeLabel(checkin.shows_at)}</Text>}
        {checkin.state === 'holding' && checkin.release_at && <Text style={styles.meta}>Paid at {timeLabel(checkin.release_at)}</Text>}
      </View>

      {checkin.state === 'open' && !done && (
        <View style={styles.entry}>
          <TextInput
            nativeID={`match-code-${bookingId}`}
            accessibilityLabel="Match code from the players"
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit code"
            placeholderTextColor={colors.textSoft}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            editable={!locked && !busy}
            onSubmitEditing={() => digits.length === 6 && handleSubmit()}
            style={styles.input}
          />
          <Pressable
            disabled={busy || locked || digits.length !== 6}
            onPress={handleSubmit}
            style={[styles.btn, (busy || locked || digits.length !== 6) && styles.btnDisabled]}
            accessibilityRole="button"
          >
            <Text style={styles.btnText}>{busy ? 'Checking…' : 'Check in'}</Text>
          </Pressable>
          <Text style={styles.meta}>Until {timeLabel(checkin.entry_closes_at)}</Text>
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {done && <Text style={styles.done}>{done}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 8, paddingTop: 12, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  chip: { fontFamily: fonts.sansSemiBold, fontSize: 12, paddingVertical: 5, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  chipNeutral: { backgroundColor: colors.surface2, color: colors.textSoft },
  chipGood: { backgroundColor: colors.accentSoft, color: colors.accent },
  chipBad: { backgroundColor: colors.surface2, color: colors.danger },
  meta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, fontVariant: ['tabular-nums'] },
  entry: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  input: {
    width: 150,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontFamily: fonts.sansBold,
    fontSize: 18,
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accentText },
  error: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger },
  done: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.good },
});
