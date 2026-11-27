import { ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { colors } from '@kicko/shared';
import { KickoLoader } from './KickoLoader';

// Moving between screens inside a signed-in area (Home → Explore, Bookings
// → a booking, …) plays the Stadium-wave loader over the content area for
// at least MIN_MS, while the new screen mounts and loads underneath. The
// top bar and bottom nav stay put, so it reads as the app moving, not a
// reload. Wraps the content area in PlayerShell, OwnerShell, ManagerShell
// and AdminShell. The first screen after sign-in doesn't replay it — the
// area's own gate already showed the full-screen loader.

const MIN_MS = 1000;
const FADE_MS = 220;

/** A line for where the player is heading, matched on the start of the path. */
const LINES: [RegExp, string][] = [
  [/^\/player\/explore\/[^/]+/, 'Opening the venue…'],
  [/^\/player\/explore/, 'Finding open pitches…'],
  [/^\/player\/bookings\/[^/]+/, 'Opening your booking…'],
  [/^\/player\/bookings/, 'Getting your games…'],
  [/^\/player\/sessions\/new/, 'Setting up a new game…'],
  [/^\/player\/sessions\/[^/]+/, 'Opening the match…'],
  [/^\/player\/sessions/, 'Looking for open games…'],
  [/^\/player\/teams/, 'Gathering your squad…'],
  [/^\/player\/settings/, 'Opening your settings…'],
  [/^\/player\/?$/, 'Heading home…'],
  [/^\/owner\/venues/, 'Opening your venues…'],
  [/^\/owner\/bookings/, 'Getting your bookings…'],
  [/^\/owner\/payments/, 'Counting the takings…'],
  [/^\/owner\/managers/, 'Calling your managers…'],
  [/^\/owner\/?$/, 'Heading home…'],
  [/^\/manager\/bookings/, 'Getting today’s games…'],
  [/^\/manager\/?$/, 'Heading home…'],
  [/^\/admin-dashboard/, 'Opening the dashboard…'],
];

function lineFor(path: string): string {
  return LINES.find(([re]) => re.test(path))?.[1] ?? 'Warming up…';
}

export function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const first = useRef(true);
  const [phase, setPhase] = useState<'idle' | 'show' | 'fade'>('idle');
  const [line, setLine] = useState('');

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setLine(lineFor(pathname));
    setPhase('show');
    const fade = setTimeout(() => setPhase('fade'), MIN_MS);
    const done = setTimeout(() => setPhase('idle'), MIN_MS + FADE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, [pathname]);

  return (
    <View style={styles.wrap}>
      {children}
      {phase !== 'idle' && (
        <View style={[styles.overlay, phase === 'fade' && styles.fading]} pointerEvents={phase === 'fade' ? 'none' : 'auto'}>
          <KickoLoader variant="page" lines={[line, 'Warming up…', 'Marking the pitch lines…']} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, position: 'relative' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, zIndex: 20, opacity: 1, transitionProperty: 'opacity', transitionDuration: `${FADE_MS}ms` } as any,
  fading: { opacity: 0 },
});
