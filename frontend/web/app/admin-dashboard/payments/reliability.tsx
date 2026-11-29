import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';

// Admin → Payments → M-Pesa reliability. Nothing is measured yet: live STK
// collections and B2C payouts are waiting on Safaricom (Daraja) approval, so
// this page says so plainly instead of showing a grid of "—". The previous
// version was hard-coded dashes with no data behind them.

const PLANNED = [
  { title: 'How many payment prompts succeed', sub: 'Paid, timed out, cancelled by the player, or no answer from Safaricom' },
  { title: 'How long Safaricom takes to confirm', sub: 'Time from the prompt to the confirmation arriving' },
  { title: 'By venue', sub: 'So a venue with a lot of failed payments stands out' },
];

export default function AdminReliability() {
  return (
    <View style={styles.page}>
      <Text style={styles.title}>M-Pesa reliability</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Not measured yet</Text>
        <Text style={styles.text}>Live M-Pesa payments are waiting on Safaricom's approval, so there's nothing real to measure. Payments today go through the test confirmation instead.</Text>
      </View>

      <Text style={styles.secTitle}>What this page will show</Text>
      <View style={styles.list}>
        {PLANNED.map((p, i) => (
          <View key={p.title} style={[styles.row, i < PLANNED.length - 1 && styles.rowSep]}>
            <Text style={styles.rowTitle}>{p.title}</Text>
            <Text style={styles.rowSub}>{p.sub}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text, marginBottom: 14 },
  card: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  cardTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  text: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 20 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 26, marginBottom: 10 },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },
});
