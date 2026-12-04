import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { Checkbox } from './ui';

// The M-Pesa number on every payment screen (booking, split share, session).
//
// With a number saved:      ◉ 0703 333 636  ✓ Verified
//                           ○ Use another number  [ … ]
// Without one:              [ … ]  ☑ This is my number
//
// `savePhone` goes to the backend with the payment: when it's true and the
// payment succeeds, the number is saved to the account as verified (the
// M-Pesa PIN proved the phone is theirs). "Another number" never replaces
// theirs. See backend/src/services/phone.service.ts.

type Me = { phone: string | null; phone_verified_at: string | null };

/** 0703333636 / +254703333636 -> "0703 333 636". */
export function formatKePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('254') ? `0${digits.slice(3)}` : digits.length === 9 ? `0${digits}` : digits;
  return /^0\d{9}$/.test(local) ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : raw;
}

export function useMpesaNumber() {
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<'mine' | 'other'>('mine');
  const [other, setOther] = useState('');
  const [isMine, setIsMine] = useState(true);

  useEffect(() => {
    apiFetch<{ user: Me }>('/api/account/me')
      .then(({ user }) => setMe({ phone: user.phone ?? null, phone_verified_at: user.phone_verified_at ?? null }))
      .catch(() => setMe({ phone: null, phone_verified_at: null }));
  }, []);

  const saved = me?.phone ?? null;
  const usingSaved = Boolean(saved) && mode === 'mine';
  const phone = usingSaved ? saved! : other.trim();
  const savePhone = usingSaved ? true : !saved && isMine;

  const picker = (
    <View>
      {saved ? (
        <View style={styles.options}>
          <Pressable onPress={() => setMode('mine')} style={[styles.option, mode === 'mine' && styles.optionOn]} accessibilityRole="radio" accessibilityState={{ checked: mode === 'mine' }}>
            <View style={[styles.radio, mode === 'mine' && styles.radioOn]}>{mode === 'mine' && <View style={styles.radioDot} />}</View>
            <Text style={styles.number}>{formatKePhone(saved)}</Text>
            {me?.phone_verified_at ? <Text style={styles.verified}>✓ Verified</Text> : <Text style={styles.yours}>Your number</Text>}
          </Pressable>
          <Pressable onPress={() => setMode('other')} style={[styles.option, mode === 'other' && styles.optionOn]} accessibilityRole="radio" accessibilityState={{ checked: mode === 'other' }}>
            <View style={[styles.radio, mode === 'other' && styles.radioOn]}>{mode === 'other' && <View style={styles.radioDot} />}</View>
            <Text style={styles.otherLabel}>Use another number</Text>
          </Pressable>
          {mode === 'other' && <NumberInput value={other} onChange={setOther} autoFocus />}
        </View>
      ) : (
        <View>
          <NumberInput value={other} onChange={setOther} />
          <View style={styles.checkbox}>
            <Checkbox checked={isMine} onToggle={() => setIsMine((v) => !v)}>
              This is my number. Save it for next time.
            </Checkbox>
          </View>
        </View>
      )}
    </View>
  );

  return { phone, savePhone, picker, ready: me !== null };
}

function NumberInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="0712 345 678"
      placeholderTextColor={colors.textSoft}
      keyboardType="phone-pad"
      inputMode="tel"
      autoComplete="tel"
      autoFocus={autoFocus}
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  options: { gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  optionOn: { borderColor: colors.accent },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  number: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  verified: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  yours: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  otherLabel: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 14, color: colors.text },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text } as any,
  checkbox: { marginTop: 10, marginBottom: -16 },
});
