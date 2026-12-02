import { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { Link, type Href } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';

export function Field({
  label,
  error,
  accessory,
  ...inputProps
}: { label: string; error?: string; accessory?: ReactNode } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={colors.textSoft}
          style={[styles.input, accessory ? styles.inputWithAccessory : null, error ? styles.inputError : null]}
          {...inputProps}
        />
        {/* Optional control inside the input's right edge (e.g. Show/Hide on a password). */}
        {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'solid',
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'solid' | 'outline';
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        variant === 'outline' && styles.btnOutline,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressed,
      ]}
    >
      <Text style={[styles.btnText, variant === 'outline' && styles.btnTextOutline]}>{title}</Text>
    </Pressable>
  );
}

/**
 * A compact pill button for anything that goes to another page or does a
 * small action ("See all", "Back to sign in", "Edit venue"). Kicko uses
 * these instead of underlined text links. With `href` it's still a real
 * link underneath (open-in-new-tab works on the web); with only `onPress`
 * it's a plain button.
 *
 *   secondary (default) — outlined, for most links
 *   primary             — solid accent, for the one main next step
 *   danger              — red outline, for remove/cancel/withdraw
 *   quiet               — borderless tint, for low-key actions inside cards
 */
export function LinkButton({
  label,
  href,
  onPress,
  variant = 'secondary',
  size = 'sm',
  disabled,
  style,
  accessibilityLabel,
}: {
  label: string;
  href?: Href;
  onPress?: () => void;
  variant?: 'secondary' | 'primary' | 'danger' | 'quiet';
  size?: 'sm' | 'md';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  // A flat object, not an array: Pressable inside <Link asChild> crashes on
  // style arrays on web.
  const boxStyle = StyleSheet.flatten([
    styles.lb,
    size === 'md' && styles.lbMd,
    variant === 'primary' && styles.lbPrimary,
    variant === 'danger' && styles.lbDanger,
    variant === 'quiet' && styles.lbQuiet,
    disabled && styles.btnDisabled,
    style,
  ]);
  const text = (
    <Text
      style={StyleSheet.flatten([
        styles.lbText,
        size === 'md' && styles.lbTextMd,
        variant === 'primary' && styles.lbTextPrimary,
        variant === 'danger' && styles.lbTextDanger,
      ])}
      numberOfLines={1}
    >
      {label}
    </Text>
  );
  if (href && !disabled) {
    return (
      <Link href={href} onPress={onPress} asChild>
        <Pressable style={boxStyle} accessibilityRole="link" accessibilityLabel={accessibilityLabel ?? label}>
          {text}
        </Pressable>
      </Link>
    );
  }
  return (
    <Pressable onPress={onPress} disabled={disabled} style={boxStyle} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}>
      {text}
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Checkbox({
  checked,
  onToggle,
  children,
  error,
}: {
  checked: boolean;
  onToggle: () => void;
  children: ReactNode;
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Pressable onPress={onToggle} style={styles.checkboxRow}>
        <View style={[styles.checkboxBox, checked && styles.checkboxBoxChecked]}>
          {checked && <Text style={styles.checkboxMark}>✓</Text>}
        </View>
        <Text style={styles.checkboxLabel}>{children}</Text>
      </Pressable>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 24,
  },
  field: { marginBottom: 16 },
  // Sentence-case labels (review 4.4 / P9.7): small capitals with wide
  // tracking were hard to read on a phone.
  fieldLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.text,
    marginBottom: 6,
  },
  inputWithAccessory: { paddingRight: 72 },
  accessory: { position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  fieldError: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.danger,
    marginTop: 6,
  },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxBoxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxMark: { fontSize: 13, lineHeight: 13, color: colors.accentText, fontFamily: fonts.sansBold },
  checkboxLabel: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },
  btn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  btnOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.5 },
  btnText: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.accentText,
  },
  btnTextOutline: { color: colors.text },

  lb: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: 'transparent',
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 36,
  },
  lbMd: { paddingVertical: 11, paddingHorizontal: 18, minHeight: 44 },
  lbPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  lbDanger: { borderColor: colors.danger },
  lbQuiet: { borderColor: 'transparent', backgroundColor: colors.surface2 },
  lbText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  lbTextMd: { fontSize: 14 },
  lbTextPrimary: { color: colors.accentText, fontFamily: fonts.sansBold },
  lbTextDanger: { color: colors.danger },
});
