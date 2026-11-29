import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { KickoLoader } from '../KickoLoader';

// Shared pieces for the admin rule pages (Service fees, Cancellation
// refunds, Match windows). Mobile first: each tier or setting is one row with
// real, bordered number boxes ("Up to KES [999] · Fee KES [20] · Remove"),
// sentence-case labels and a plain "Remove" link, instead of tall tiles with
// big borderless numbers, uppercase titles and a floating red ×.
// Same exports as before, so the pages using them didn't change shape.

export function refundColor(pct: number): string {
  if (pct >= 90) return colors.good;
  if (pct >= 75) return colors.accent;
  return colors.danger;
}

// Callers early-return PanelLoading themselves while settings load (their
// preview maths would otherwise run against empty state).
export function PanelCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

export function PanelLoading({ title }: { title: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <KickoLoader inline />
    </View>
  );
}

export function SaveRow({ error, saved, saving, label, onPress }: { error: string | null; saved: boolean; saving: boolean; label: string; onPress: () => void }) {
  return (
    <View style={styles.saveRow}>
      <Pressable onPress={onPress} disabled={saving} style={[styles.saveBtn, saving && styles.disabled]}>
        <Text style={styles.saveText}>{saving ? 'Saving…' : label}</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : saved ? <Text style={styles.saved}>Saved. It applies everywhere now.</Text> : null}
    </View>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <View style={styles.list}>{children}</View>;
}

/** One tier or setting: its title, its number boxes in a row, an optional Remove and a hint underneath. */
export function StatTile({ title, accentColor, onRemove, hint, children }: { title: string; accentColor?: string; onRemove?: () => void; hint?: string; children: ReactNode }) {
  return (
    <View style={[styles.row, accentColor ? { borderLeftWidth: 3, borderLeftColor: accentColor } : null]}>
      <View style={styles.rowHead}>
        <Text style={styles.rowTitle}>{title}</Text>
        {onRemove ? (
          <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${title}`}>
            <Text style={styles.remove}>Remove</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.fields}>{children}</View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** One editable number: a label, a bordered box and its unit. */
export function TileStat({
  subLabel,
  value,
  onChangeText,
  unit,
  placeholder,
  valueColor,
}: {
  subLabel?: string;
  spaced?: boolean;
  value: string;
  onChangeText: (t: string) => void;
  unit: string;
  placeholder?: string;
  valueColor?: string;
}) {
  const label = subLabel ? subLabel.charAt(0).toUpperCase() + subLabel.slice(1) : null;
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View style={styles.inputWrap}>
        <TextInput
          style={[styles.input, valueColor ? { color: valueColor } : null]}
          value={value}
          placeholder={placeholder}
          placeholderTextColor={colors.textSoft}
          onChangeText={onChangeText}
          keyboardType="numeric"
          inputMode="decimal"
          accessibilityLabel={label ?? unit}
        />
        <Text style={styles.unit}>{unit}</Text>
      </View>
    </View>
  );
}

export function AddTile({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.add}>
      <Text style={styles.addText}>+ Add a tier</Text>
    </Pressable>
  );
}

export function PreviewBox({ children }: { children: ReactNode }) {
  return (
    <View style={styles.preview}>
      <Text style={styles.previewLabel}>What players would see</Text>
      <View style={styles.previewRows}>{children}</View>
    </View>
  );
}

export function PreviewLine({ prefix, strong, strongColor }: { prefix: string; strong: string; strongColor?: string }) {
  return (
    <View style={styles.previewLine}>
      <Text style={styles.previewPrefix}>{prefix}</Text>
      <Text style={[styles.previewStrong, strongColor ? { color: strongColor } : null]}>{strong}</Text>
    </View>
  );
}

export function InlineNumberSentence({ before, value, onChangeText, after }: { before: string; value: string; onChangeText: (t: string) => void; after: string }) {
  return (
    <View style={styles.sentence}>
      <Text style={styles.sentenceText}>{before}</Text>
      <TextInput style={styles.sentenceInput} value={value} onChangeText={onChangeText} keyboardType="numeric" inputMode="decimal" />
      <Text style={styles.sentenceText}>{after}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16, marginBottom: 18, maxWidth: 760 },
  title: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2, lineHeight: 17 },
  body: { marginTop: 14, gap: 14 },

  list: { gap: 10 },
  row: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 10 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  remove: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.danger },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, lineHeight: 17 },

  field: { flexGrow: 1, flexBasis: 120, gap: 4 },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.textSoft },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: 10 },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.text, paddingVertical: 9, outlineStyle: 'none' as any },
  unit: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginLeft: 6 },

  add: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center' },
  addText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },

  preview: { backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6 },
  previewLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  previewRows: { gap: 4 },
  previewLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  previewPrefix: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  previewStrong: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent },

  sentence: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  sentenceText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  sentenceInput: { width: 56, textAlign: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: 6, fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text, backgroundColor: colors.surface },

  saveRow: { gap: 8, alignItems: 'flex-start' },
  saveBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 22 },
  saveText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  disabled: { opacity: 0.6 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  saved: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.good },
});
