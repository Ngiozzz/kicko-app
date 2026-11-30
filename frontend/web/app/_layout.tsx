import { useEffect } from 'react';
import { View, Platform } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import Head from 'expo-router/head';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { Fraunces_500Medium, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { colors } from '@kicko/shared';
import { injectThemeVars } from '../src/lib/theme';
import { listenForInstallPrompt } from '../src/lib/install';
import { markActivity } from '../src/lib/sessionActivity';
import { initAnalytics, trackRoute } from '../src/lib/analytics';
import { KickoLoader } from '../src/components/KickoLoader';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Web only: defines the --bg/--text/etc CSS variables @kicko/shared's web
// theme (theme.web.ts) references, restores the persisted light/dark
// choice, and fights the two dark-mode rendering bugs documented in
// src/lib/theme.ts (RNW's own prefers-color-scheme rule, and Chrome's
// force-dark pass) — tried app/+html.tsx first but it wasn't taking effect
// even after a clean restart and a static export, so this runtime call is
// what's actually reliable here.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  injectThemeVars();
  initAnalytics();
  // Before anything renders: the browser's "can install" event fires once, early.
  listenForInstallPrompt();
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Fraunces_500Medium,
    Fraunces_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  const pathname = usePathname();
  useEffect(() => {
    trackRoute(pathname);
  }, [pathname]);

  // Feeds useRoleGate's inactivity timeout — discrete interaction events
  // only (not mousemove), so this doesn't fire constantly while idle with
  // the cursor merely resting over the page.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const events: (keyof DocumentEventMap)[] = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((e) => document.addEventListener(e, markActivity, { passive: true }));
    return () => events.forEach((e) => document.removeEventListener(e, markActivity));
  }, []);

  // Site-wide fallback title. Individual pages (e.g. app/venues/[id].tsx)
  // render their own <Head><title> to override this while mounted; this
  // one stays mounted for the whole app, so once that page unmounts —
  // navigating to sign-up, sign-in, etc. — the tab title falls back to
  // this instead of getting stuck on whatever the previous page set.
  // darkreader-lock: Kicko has its own light/dark theme, so tell the Dark
  // Reader extension not to recolour it on top — it was turning the nav's
  // menu icon dark brown on the dark header, making it invisible.
  const defaultHead = (
    <Head>
      <title>Kicko</title>
      <meta name="darkreader-lock" />
    </Head>
  );

  if (!fontsLoaded) {
    return (
      <>
        {defaultHead}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
          <KickoLoader />
        </View>
      </>
    );
  }

  return (
    <>
      {defaultHead}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </>
  );
}
