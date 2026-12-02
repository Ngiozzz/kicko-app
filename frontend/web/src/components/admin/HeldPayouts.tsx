import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { checkinApi, HeldPayout } from '../../lib/checkinApi';

function when(iso: string): string {
  return new Date(iso).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * Venue payouts frozen by match-code check-in: a player reported a problem,
 * or the venue never entered the code. The admin either pays the owner or
 * refunds the players (pitch money only; the booking fee is kept).
 */
export function HeldPayouts() {
  const [payouts, setPayouts] = useState<HeldPayout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Two-step confirm built into the page: the viewer can't show confirm() dialogs.
  const [confirming, setConfirming] = useState<{ id: string; action: 'release' | 'refund' } | null>(null);

  const load = useCallback(async () => {
    try {
      const { payouts } = await checkinApi.held();
      setPayouts(payouts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load held payouts.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(id: string, action: 'release' | 'refund') {
    setBusyId(id);
    setError(null);
    try {
      if (action === 'release') await checkinApi.release(id);
      else await checkinApi.refund(id);
      setConfirming(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that decision.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View>
      <Text style={styles.secTitle}>Payouts needing a decision</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {payouts && payouts.length === 0 && <Text style={styles.empty}>Nothing on hold right now.</Text>}

      {payouts?.map((p) => {
        const game = p.session ?? p.booking;
        const booker = p.session?.organizer ?? p.booking?.player ?? null;
        const isConfirming = confirming?.id === p.id;
        return (
          <View key={p.id} style={styles.card}>
            <View style={styles.head}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={styles.venue}>{p.venue?.name ?? 'Venue'}</Text>
                <Text style={styles.meta}>
                  {game ? when(game.start_at) : ''} · {p.session ? 'Match session' : p.booking?.booking_type === 'split' ? 'Split booking' : 'Booking'}
                </Text>
              </View>
              <Text style={styles.amount}>KES {Number(p.amount).toLocaleString()}</Text>
            </View>

            <Text style={[styles.reason, p.hold_reason === 'reported' && styles.reasonReported]}>
              {p.hold_reason === 'reported'
                ? `Reported by ${p.reporter?.name ?? 'a player'}${p.reporter?.phone ? ` (${p.reporter.phone})` : ''}: "${p.report_note ?? ''}"`
                : p.match_code_attempts > 0
                  ? `No valid code entered (${p.match_code_attempts} wrong ${p.match_code_attempts === 1 ? 'try' : 'tries'}).`
                  : 'The venue never entered a match code.'}
            </Text>

            <View style={styles.people}>
              <Text style={styles.person}>
                Owner: {p.owner?.name ?? '—'}
                {p.owner?.phone ? ` · ${p.owner.phone}` : ''}
              </Text>
              <Text style={styles.person}>
                Booker: {booker?.name ?? '—'}
                {booker?.phone ? ` · ${booker.phone}` : ''}
              </Text>
              {p.code_entered_at && <Text style={styles.person}>Checked in at {when(p.code_entered_at)}</Text>}
            </View>

            {!isConfirming ? (
              // Two equal choices, each saying exactly where the money goes.
              <View style={styles.choices}>
                <Pressable onPress={() => setConfirming({ id: p.id, action: 'release' })} style={styles.choice} accessibilityRole="button">
                  <Text style={styles.choiceTitle}>Pay the owner</Text>
                  <Text style={styles.choiceBody}>
                    KES {Number(p.amount).toLocaleString()} goes to {p.owner?.name ?? 'the owner'}'s M-Pesa. Players are not refunded.
                  </Text>
                  <Text style={styles.choiceCta}>Choose →</Text>
                </Pressable>
                <Pressable onPress={() => setConfirming({ id: p.id, action: 'refund' })} style={styles.choice} accessibilityRole="button">
                  <Text style={styles.choiceTitle}>Refund the players</Text>
                  <Text style={styles.choiceBody}>
                    The pitch money (KES {Number(p.amount).toLocaleString()}) goes back to the players who paid. The owner is not paid; Kicko keeps its booking fee.
                  </Text>
                  <Text style={styles.choiceCta}>Choose →</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.confirm}>
                <Text style={styles.confirmText}>
                  {confirming!.action === 'release'
                    ? `Send KES ${Number(p.amount).toLocaleString()} to ${p.owner?.name ?? 'the owner'} now?`
                    : 'Refund every paid player the pitch money and cancel this payout? This cannot be undone.'}
                </Text>
                <View style={styles.actions}>
                  <Pressable disabled={busyId === p.id} onPress={() => decide(p.id, confirming!.action)} style={[confirming!.action === 'refund' ? styles.btnDanger : styles.btn, busyId === p.id && styles.btnDisabled]}>
                    <Text style={confirming!.action === 'refund' ? styles.btnDangerText : styles.btnText}>{busyId === p.id ? 'Saving…' : confirming!.action === 'release' ? 'Yes, pay the owner' : 'Yes, refund'}</Text>
                  </Pressable>
                  <Pressable onPress={() => setConfirming(null)} style={styles.btnGhost}>
                    <Text style={styles.btnGhostText}>Back</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 36, marginBottom: 16 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },
  empty: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.danger, borderRadius: radius.lg, padding: 20, marginBottom: 14, gap: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  venue: { fontFamily: fonts.serifMedium, fontSize: 16, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  amount: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  reason: { fontFamily: fonts.sans, fontSize: 13, color: colors.text, lineHeight: 19 },
  reasonReported: { fontFamily: fonts.sansMedium },
  people: { gap: 2 },
  person: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { flexGrow: 1, flexBasis: 240, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, padding: 14, gap: 6, backgroundColor: colors.bg },
  choiceTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  choiceBody: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, lineHeight: 18 },
  choiceCta: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, marginTop: 2 },
  confirm: { gap: 10 },
  confirmText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accentText },
  btnOutline: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  btnOutlineText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.text },
  btnDanger: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  btnDangerText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.bg },
  btnDisabled: { opacity: 0.4 },
  btnGhost: { paddingVertical: 11, paddingHorizontal: 8 },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
