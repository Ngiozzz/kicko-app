import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { Sport, SportIcon } from './SportIcon';

// Full-screen "Stadium wave" loader — the pick from the motion ideas
// (design/review-tools/kicko-motion.html): the six sports rise and turn
// brass one after another, like a crowd doing the wave. Under it, a
// slideshow of lines (what's happening + a few sporty ones), one every
// SLIDE_MS. Used where a wait is unavoidable, e.g. coming back from
// Google's consent screen (app/auth/callback.tsx).

const ORDER: Sport[] = ['football', 'padel', 'tennis', 'basketball', 'rugby', 'volleyball'];
const WAVE_MS = 1800;
const STAGGER_MS = 120;
const SLIDE_MS = 1400;
const ICON = 34;

const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// One icon of the wave: a soft-coloured icon with a brass copy on top whose
// opacity rises with the jump, so it "turns brass" at the crest.
function WaveIcon({ sport, index }: { sport: Sport; index: number }) {
  const delay = `${index * STAGGER_MS}ms`;
  return (
    <View style={[styles.icon, !reduceMotion && anim.jump, !reduceMotion && ({ animationDelay: delay } as any)]}>
      <SportIcon sport={sport} size={ICON} color={colors.textSoft} />
      <View style={[styles.overlay, !reduceMotion && anim.glow, !reduceMotion && ({ animationDelay: delay } as any)]}>
        <SportIcon sport={sport} size={ICON} color={colors.accent} />
      </View>
    </View>
  );
}

export function KickoLoader({ lines }: { lines: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), SLIDE_MS);
    return () => clearInterval(t);
  }, []);
  const line = lines.length ? lines[i % lines.length] : '';

  return (
    <View style={styles.root} accessibilityRole="progressbar" accessibilityLabel="Loading">
      <Text style={styles.word}>
        Kick<Text style={{ color: colors.accent }}>o</Text>
      </Text>
      <View style={styles.wave}>
        {ORDER.map((sport, n) => (
          <WaveIcon key={sport} sport={sport} index={n} />
        ))}
      </View>
      {/* key remounts the line so each slide fades in fresh */}
      <Text key={i} style={[styles.line, !reduceMotion && anim.fade]} accessibilityLiveRegion="polite">
        {line}
      </Text>
    </View>
  );
}

const JUMP = {
  animationKeyframes: [
    {
      '0%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
      '18%': { transform: [{ translateY: -14 }, { rotate: '-8deg' }] },
      '30%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
      '100%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
    },
  ],
  animationDuration: `${WAVE_MS}ms`,
  animationTimingFunction: 'cubic-bezier(.2,.7,.2,1)',
  animationIterationCount: 'infinite',
};

const GLOW = {
  animationKeyframes: [{ '0%': { opacity: 0 }, '18%': { opacity: 1 }, '45%': { opacity: 0 }, '100%': { opacity: 0 } }],
  animationDuration: `${WAVE_MS}ms`,
  animationTimingFunction: 'ease-in-out',
  animationIterationCount: 'infinite',
};

const FADE = {
  animationKeyframes: [{ from: { opacity: 0, transform: [{ translateY: 4 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }],
  animationDuration: '320ms',
  animationTimingFunction: 'ease-out',
};

// Keyframe animations only compile on web when they go through
// StyleSheet.create (inline styles drop them); per-icon delays stay inline.
const anim = StyleSheet.create({ jump: JUMP as any, glow: GLOW as any, fade: FADE as any });

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: '100%', alignItems: 'center', justifyContent: 'center', gap: 22, padding: 24, backgroundColor: colors.bg },
  word: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, letterSpacing: -0.5 },
  wave: { flexDirection: 'row', gap: 14, height: ICON + 18, alignItems: 'flex-end' },
  icon: { width: ICON, height: ICON },
  overlay: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  line: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.textSoft, textAlign: 'center', minHeight: 20, maxWidth: 320 },
});
