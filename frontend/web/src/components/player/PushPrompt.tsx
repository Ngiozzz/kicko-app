import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { dismissPrompt, enablePush, getPushState, promptDismissed, PushState } from '../../lib/push';

// "Don't miss your game" card — shown on Home and on a booking when this
// device can get push but hasn't turned it on. On iPhone (not yet added to
// the Home Screen) it shows the Share → Add to Home Screen steps instead,
// since iOS only allows push for installed web apps.

export function BellIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" />
    </Svg>
  );
}

/** The iOS Share glyph (square with an arrow up), so people recognise the button. */
export function ShareIcon({ size = 16, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 3v12M8 7l4-4 4 4" />
      <Path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" />
    </Svg>
  );
}

export function PushPrompt() {
  const [state, setState] = useState<PushState | null>(null);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    setHidden(promptDismissed());
    getPushState().then(setState);
  }, []);

  if (hidden || (state !== 'off' && state !== 'needs-install')) return null;

  function notNow() {
    dismissPrompt();
    setHidden(true);
  }

  async function turnOn() {
    setBusy(true);
    setError(null);
    try {
      const next = await enablePush();
      setState(next);
      if (next === 'off') setError('Notifications weren’t allowed. You can turn them on any time in Settings.');
    } catch (err) {
      setError(err instanceof Error && err.message ? `${err.message}. Please try again.` : 'Couldn’t turn on notifications. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'needs-install') {
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={styles.iconWrap}>
            <BellIcon color={colors.accent} />
          </View>
          <View style={styles.headText}>
            <Text style={styles.title}>Get game reminders on your iPhone</Text>
            <Text style={styles.sub}>Add Kicko to your Home Screen and we’ll remind you an hour before kick-off.</Text>
          </View>
        </View>
        <View style={styles.steps}>
          <View style={styles.step}>
            <Text style={styles.stepNum}>1</Text>
            <Text style={styles.stepText}>Tap </Text>
            <ShareIcon color={colors.text} />
            <Text style={styles.stepText}> Share in your browser</Text>
          </View>
          <View style={styles.step}>
            <Text style={styles.stepNum}>2</Text>
            <Text style={styles.stepText}>Choose “Add to Home Screen”</Text>
          </View>
          <View style={styles.step}>
            <Text style={styles.stepNum}>3</Text>
            <Text style={styles.stepText}>Open Kicko from your Home Screen and turn on reminders</Text>
          </View>
        </View>
        <Pressable onPress={notNow} style={styles.ghostBtn}>
          <Text style={styles.ghostText}>Not now</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.iconWrap}>
          <BellIcon color={colors.accent} />
        </View>
        <View style={styles.headText}>
          <Text style={styles.title}>Don’t miss your game</Text>
          <Text style={styles.sub}>Get a reminder on this device an hour before kick-off, plus booking and payment updates.</Text>
        </View>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.actions}>
        <Pressable onPress={turnOn} disabled={busy} style={({ pressed }) => [styles.solidBtn, (pressed || busy) && { opacity: 0.85 }]}>
          <Text style={styles.solidText}>{busy ? 'Turning on…' : 'Turn on reminders'}</Text>
        </Pressable>
        <Pressable onPress={notNow} style={styles.ghostBtn}>
          <Text style={styles.ghostText}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, padding: 18, marginBottom: 20, gap: 14 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconWrap: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text, marginBottom: 3 },
  sub: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19, color: colors.textSoft },
  steps: { gap: 10, paddingLeft: 4 },
  step: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accentSoft, color: colors.accent, fontFamily: fonts.sansSemiBold, fontSize: 12, textAlign: 'center', lineHeight: 22, marginRight: 10 },
  stepText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  solidBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  solidText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: '#fff' },
  ghostBtn: { paddingVertical: 11, paddingHorizontal: 12, alignSelf: 'flex-start' },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  error: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger },
});
