import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { Sport, SportIcon } from './SportIcon';
import { LogoMark } from './Logo';

// "Stadium wave" loader — the pick from the motion ideas
// (design/review-tools/kicko-motion.html): the six sports bounce one after
// another, like a crowd doing the wave. Each ball turns brass at the top of
// its bounce, squashes a little on landing, and casts a shadow that shrinks
// while it's in the air.
//
// Kicko has no loading circles anywhere:
//   <KickoLoader />        a whole page or the app loading — full screen:
//                          logo, the wave on a faint pitch, a slideshow of
//                          lines (one every SLIDE_MS) and a sweeping bar.
//                          Pass `lines` for real steps, e.g. coming back
//                          from Google (app/auth/callback.tsx).
//   <KickoLoader inline /> a section loading inside a page (time slots,
//                          reviews, a list) — the bouncing balls only.

const ORDER: Sport[] = ['football', 'padel', 'tennis', 'basketball', 'rugby', 'volleyball'];
const WAVE_MS = 1800;
const STAGGER_MS = 110;
const SLIDE_MS = 1600;
const ICON = 32;
const ICON_INLINE = 20;
const GAP = 16;
const DEFAULT_LINES = ['Warming up…', 'Marking the pitch lines…', 'Pumping up the ball…', 'Lacing up your boots…'];

const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const delayStyle = (i: number) => (reduceMotion ? null : ({ animationDelay: `${i * STAGGER_MS}ms` } as any));

// One ball: a soft-coloured icon with a brass copy on top that fades in at
// the crest, and an elliptical shadow underneath that shrinks as it rises.
function Ball({ sport, index, size }: { sport: Sport; index: number; size: number }) {
  const lift = Math.round(size * 0.55);
  return (
    <View style={{ width: size, alignItems: 'center' }}>
      <View style={{ height: size + lift, justifyContent: 'flex-end' }}>
        <View style={[{ width: size, height: size }, !reduceMotion && (size === ICON ? anim.bounce : anim.bounceSm), delayStyle(index)]}>
          <SportIcon sport={sport} size={size} color={colors.textSoft} />
          <View style={[styles.overlay, !reduceMotion && anim.glow, delayStyle(index)]}>
            <SportIcon sport={sport} size={size} color={colors.accent} />
          </View>
        </View>
      </View>
      <View style={[styles.shadow, { width: size * 0.72, height: Math.max(3, size * 0.14), borderRadius: size }, !reduceMotion && anim.shadow, delayStyle(index)]} />
    </View>
  );
}

function Wave({ size, gap }: { size: number; gap: number }) {
  return (
    <View style={[styles.wave, { gap }]}>
      {ORDER.map((sport, n) => (
        <Ball key={sport} sport={sport} index={n} size={size} />
      ))}
    </View>
  );
}

/**
 * variant "full" (default): the whole screen, with the logo.
 * variant "page": fills a content area inside the app's shell (moving
 *   between screens, see RouteTransition) — pitch, line and bar, no logo,
 *   since the app's own top bar is already showing.
 * inline: a section inside a page — the bouncing balls only.
 */
export function KickoLoader({ lines = DEFAULT_LINES, inline = false, variant = 'full' }: { lines?: string[]; inline?: boolean; variant?: 'full' | 'page' }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (inline) return;
    const t = setInterval(() => setI((n) => n + 1), SLIDE_MS);
    return () => clearInterval(t);
  }, [inline]);

  if (inline) {
    return (
      <View style={styles.inline} accessibilityRole="progressbar" accessibilityLabel="Loading">
        <Wave size={ICON_INLINE} gap={10} />
      </View>
    );
  }

  const line = lines.length ? lines[i % lines.length] : '';
  return (
    <View style={[styles.root, variant === 'page' && styles.rootPage]} accessibilityRole="progressbar" accessibilityLabel="Loading">
      {variant === 'full' && (
        <View style={styles.brand}>
          <LogoMark size={26} />
          <Text style={styles.word}>
            Kick<Text style={{ color: colors.accent }}>o</Text>
          </Text>
        </View>
      )}

      {/* A faint pitch: outline, halfway line and centre circle, with the balls bouncing along the halfway line. */}
      <View style={styles.pitch}>
        <View style={styles.pitchLine} />
        <View style={styles.pitchCircle} />
        <View style={styles.pitchSpot} />
        <View style={styles.pitchBallRow}>
          <Wave size={ICON} gap={GAP} />
        </View>
      </View>

      <View style={styles.status}>
        {/* key remounts the line so each slide fades in fresh */}
        <Text key={i} style={[styles.line, !reduceMotion && anim.fade]} accessibilityLiveRegion="polite">
          {line}
        </Text>
        <View style={styles.track}>
          <View style={[styles.sweep, !reduceMotion && anim.sweep]} />
        </View>
      </View>
    </View>
  );
}

const bounceFrames = (lift: number) => [
  {
    '0%': { transform: [{ translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
    '12%': { transform: [{ translateY: -lift }, { rotate: '-10deg' }, { scaleX: 1 }, { scaleY: 1 }] },
    '24%': { transform: [{ translateY: 0 }, { rotate: '0deg' }, { scaleX: 1.12 }, { scaleY: 0.88 }] },
    '30%': { transform: [{ translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
    '100%': { transform: [{ translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
  },
];

const LOOP = { animationDuration: `${WAVE_MS}ms`, animationIterationCount: 'infinite' };

// Keyframe animations only compile on web when they go through
// StyleSheet.create (inline styles drop them); per-ball delays stay inline.
const anim = StyleSheet.create({
  bounce: { ...LOOP, animationKeyframes: bounceFrames(Math.round(ICON * 0.55)), animationTimingFunction: 'cubic-bezier(.3,.6,.3,1)', transformOrigin: 'bottom' } as any,
  bounceSm: { ...LOOP, animationKeyframes: bounceFrames(Math.round(ICON_INLINE * 0.55)), animationTimingFunction: 'cubic-bezier(.3,.6,.3,1)', transformOrigin: 'bottom' } as any,
  glow: { ...LOOP, animationKeyframes: [{ '0%': { opacity: 0 }, '12%': { opacity: 1 }, '34%': { opacity: 0 }, '100%': { opacity: 0 } }], animationTimingFunction: 'ease-in-out' } as any,
  shadow: {
    ...LOOP,
    animationKeyframes: [{ '0%': { transform: [{ scaleX: 1 }], opacity: 0.3 }, '12%': { transform: [{ scaleX: 0.45 }], opacity: 0.1 }, '24%': { transform: [{ scaleX: 1.15 }], opacity: 0.38 }, '30%': { transform: [{ scaleX: 1 }], opacity: 0.3 }, '100%': { transform: [{ scaleX: 1 }], opacity: 0.3 } }],
    animationTimingFunction: 'cubic-bezier(.3,.6,.3,1)',
  } as any,
  fade: { animationKeyframes: [{ from: { opacity: 0, transform: [{ translateY: 5 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }], animationDuration: '360ms', animationTimingFunction: 'ease-out' } as any,
  sweep: { animationKeyframes: [{ '0%': { transform: [{ translateX: -56 }] }, '100%': { transform: [{ translateX: 160 }] } }], animationDuration: '1300ms', animationTimingFunction: 'cubic-bezier(.6,0,.4,1)', animationIterationCount: 'infinite' } as any,
});

const PITCH_W = ORDER.length * ICON + (ORDER.length - 1) * GAP + 56;
const PITCH_H = 150;

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: '100%', width: '100%', alignItems: 'center', justifyContent: 'center', gap: 28, padding: 24, backgroundColor: colors.bg },
  rootPage: { minHeight: 0, height: '100%', gap: 24, paddingBottom: 80 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  word: { fontFamily: fonts.serif, fontSize: 30, color: colors.text, letterSpacing: -0.5 },

  pitch: { width: PITCH_W, maxWidth: '100%', height: PITCH_H, borderRadius: 16, borderWidth: 1.5, borderColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pitchLine: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1.5, marginLeft: -0.75, backgroundColor: colors.accentSoft },
  pitchCircle: { position: 'absolute', top: PITCH_H / 2 - 36, left: '50%', marginLeft: -36, width: 72, height: 72, borderRadius: 36, borderWidth: 1.5, borderColor: colors.accentSoft },
  pitchSpot: { position: 'absolute', top: PITCH_H / 2 - 3, left: '50%', marginLeft: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accentSoft },
  pitchBallRow: { paddingTop: 6 },

  wave: { flexDirection: 'row', alignItems: 'flex-end' },
  overlay: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  shadow: { backgroundColor: '#000', opacity: 0.3, marginTop: 4 },

  status: { alignItems: 'center', gap: 12 },
  line: { fontFamily: fonts.sansMedium, fontSize: 14.5, color: colors.textSoft, textAlign: 'center', minHeight: 20, maxWidth: 320 },
  track: { width: 120, height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  sweep: { width: 48, height: 3, borderRadius: 2, backgroundColor: colors.accent },

  inline: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, width: '100%' },
});
