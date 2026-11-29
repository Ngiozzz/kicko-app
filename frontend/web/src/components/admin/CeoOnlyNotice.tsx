import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';

// Shown on Finance pages to a plain admin who guesses the URL. The backend
// is the real boundary (admin.controller.ts getFinance*: CEO only).
export function CeoOnlyNotice() {
  return (
    <View style={styles.notice}>
      <Text style={styles.title}>CEO only</Text>
      <Text style={styles.text}>This page shows what Kicko itself earns. Only a CEO account can see it.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4, maxWidth: 560 },
  title: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  text: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 19 },
});
