import { ReactNode, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { isIOS } from '../lib/push';
import { getInstallState, InstallState, onInstallChange, promptInstall } from '../lib/install';
import { ShareIcon } from './player/PushPrompt';
import type { HelpRole } from '../content/helpContent';
import type { Role } from '../content/roleContent';

// "Get the Kicko app" block on the Help Center: why it matters (per role),
// an Android button and an iPhone button, each with its own step-by-step
// guide. On Android/desktop Chrome that can install, the Android button
// opens the real install dialog instead (src/lib/install.ts). The guide
// for the device you're on opens by itself.

type Guide = 'android' | 'iphone' | null;

function AndroidIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 11a7 7 0 0 1 14 0v6a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" />
      <Path d="M8 4.5 9.5 7M16 4.5 14.5 7" />
      <Path d="M9.5 11.5h.01M14.5 11.5h.01" />
    </Svg>
  );
}

function IPhoneIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5z" />
      <Path d="M11 18.5h2" />
    </Svg>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <View style={styles.steps}>
      {items.map((item, i) => (
        <View key={i} style={styles.step}>
          <Text style={styles.stepNum}>{i + 1}</Text>
          <View style={styles.stepBody}>{typeof item === 'string' ? <Text style={styles.stepText}>{item}</Text> : item}</View>
        </View>
      ))}
    </View>
  );
}

export function InstallGuide({ role, content }: { role: Role; content: HelpRole }) {
  const [install, setInstall] = useState<InstallState>('unavailable');
  const [open, setOpen] = useState<Guide>(null);
  const [busy, setBusy] = useState(false);
  const [onAndroid, setOnAndroid] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    setInstall(getInstallState());
    const android = /Android/i.test(navigator.userAgent);
    setOnAndroid(android);
    setOpen(isIOS() ? 'iphone' : android ? 'android' : null);
    return onInstallChange(() => setInstall(getInstallState()));
  }, []);

  async function installHere() {
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
      setInstall(getInstallState());
    }
  }

  async function android() {
    if (install === 'can-prompt' && onAndroid) {
      setBusy(true);
      try {
        await promptInstall();
      } finally {
        setBusy(false);
        setInstall(getInstallState());
      }
      return;
    }
    setOpen(open === 'android' ? null : 'android');
  }

  const lastStep =
    role === 'player' ? 'Open Kicko from the new icon, then go to Settings → Notifications and turn on game reminders.' : 'Open Kicko from the new icon and sign in. Your dashboard is now one tap away.';

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Get the Kicko app</Text>
      <Text style={styles.title}>Install Kicko on your phone</Text>
      <Text style={styles.lede}>It takes a few seconds, there’s no app store, and it’s free.</Text>

      <View style={styles.whyGrid}>
        {content.installWhy.map((w) => (
          <View key={w.title} style={styles.why}>
            <Text style={styles.whyTitle}>{w.title}</Text>
            <Text style={styles.whyBody}>{w.body}</Text>
          </View>
        ))}
      </View>

      {install === 'installed' ? (
        <View style={styles.done}>
          <Text style={styles.doneText}>✓ You’re using the Kicko app on this device.</Text>
        </View>
      ) : (
        <>
          <View style={styles.buttons}>
            <Pressable onPress={android} disabled={busy} style={({ pressed }) => [styles.btn, open === 'android' && styles.btnOn, (pressed || busy) && { opacity: 0.85 }]} accessibilityRole="button">
              <AndroidIcon color={open === 'android' ? '#fff' : colors.text} />
              <Text style={[styles.btnText, open === 'android' && styles.btnTextOn]}>{busy && onAndroid ? 'Opening…' : install === 'can-prompt' && onAndroid ? 'Install on Android' : 'Android'}</Text>
            </Pressable>
            <Pressable onPress={() => setOpen(open === 'iphone' ? null : 'iphone')} style={({ pressed }) => [styles.btn, open === 'iphone' && styles.btnOn, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <IPhoneIcon color={open === 'iphone' ? '#fff' : colors.text} />
              <Text style={[styles.btnText, open === 'iphone' && styles.btnTextOn]}>iPhone / iPad</Text>
            </Pressable>
            {/* Laptop Chrome/Edge can install Kicko too — its own button, so "Android" never installs on a computer. */}
            {install === 'can-prompt' && !onAndroid && (
              <Pressable onPress={installHere} disabled={busy} style={({ pressed }) => [styles.btn, (pressed || busy) && { opacity: 0.85 }]} accessibilityRole="button">
                <Text style={styles.btnText}>{busy ? 'Opening…' : 'Install on this computer'}</Text>
              </Pressable>
            )}
          </View>

          {open === 'android' && (
            <View style={styles.guide}>
              <Text style={styles.guideTitle}>On Android (Chrome)</Text>
              <Steps
                items={[
                  'Open kicko-app.co.ke in Chrome.',
                  'Tap the ⋮ menu, top right.',
                  'Tap “Add to Home screen” (or “Install app”), then Install.',
                  lastStep,
                ]}
              />
              <Text style={styles.note}>Samsung Internet: tap ≡ at the bottom, then “Add page to” → Home screen.</Text>
            </View>
          )}

          {open === 'iphone' && (
            <View style={styles.guide}>
              <Text style={styles.guideTitle}>On iPhone or iPad (Safari)</Text>
              <Steps
                items={[
                  'Open kicko-app.co.ke in Safari.',
                  <Text style={styles.stepText}>
                    Tap the Share button <ShareIcon size={15} color={colors.text} /> at the bottom of the screen (top right on iPad).
                  </Text>,
                  'Scroll down and tap “Add to Home Screen”. Not there? Tap “Edit Actions” at the bottom of the list and add it.',
                  'Keep the name “Kicko” and tap Add.',
                  role === 'player'
                    ? 'Open Kicko from the new icon and sign in again: on iPhone, the app keeps its own sign-in, separate from Safari. Then go to Settings → Notifications and turn on game reminders.'
                    : 'Open Kicko from the new icon and sign in again: on iPhone, the app keeps its own sign-in, separate from Safari.',
                ]}
              />
              <Text style={styles.note}>
                Chrome on iPhone works too: tap the Share button in the address bar, then “Add to Home Screen”. Notifications need iOS 16.4 or newer (Settings → General → About).
              </Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, padding: 22, gap: 14 },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },
  title: { fontFamily: fonts.serif, fontSize: 24, color: colors.text, letterSpacing: -0.3 },
  lede: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: -6 },
  whyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  why: { flexGrow: 1, flexBasis: 220, backgroundColor: colors.bg, borderRadius: radius.md, padding: 14, gap: 4 },
  whyTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  whyBody: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19, color: colors.textSoft },
  buttons: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  btnOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  btnTextOn: { color: '#fff' },
  guide: { backgroundColor: colors.bg, borderRadius: radius.md, padding: 16, gap: 12 },
  guideTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  steps: { gap: 10 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accentSoft, color: colors.accent, fontFamily: fonts.sansSemiBold, fontSize: 12, textAlign: 'center', lineHeight: 22 },
  stepBody: { flex: 1, paddingTop: 2 },
  stepText: { fontFamily: fonts.sans, fontSize: 13.5, lineHeight: 20, color: colors.text },
  note: { fontFamily: fonts.sans, fontSize: 12.5, lineHeight: 18, color: colors.textSoft },
  done: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: 14 },
  doneText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
});
