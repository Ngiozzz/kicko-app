import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';

// The Solo | Team slider at the top of the player app. Sliding switches the
// whole app between playing for yourself and playing for a team: same
// screens, same journey, team-based. The shell does the switching (with a
// stadium-wave screen in between); this is just the control.

export type PlayMode = 'solo' | 'team';

export function ModeSlider({ mode, onChange, compact = false, teamDot = false }: { mode: PlayMode; onChange: (m: PlayMode) => void; compact?: boolean; teamDot?: boolean }) {
  return (
    <View style={[styles.track, compact && styles.trackCompact]} accessibilityRole="tablist">
      {/* The thumb slides under whichever side is on. */}
      <View style={[styles.thumb, mode === 'team' && styles.thumbTeam]} />
      {(['solo', 'team'] as PlayMode[]).map((m) => (
        <Pressable
          key={m}
          onPress={() => m !== mode && onChange(m)}
          style={styles.side}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === m }}
          accessibilityLabel={m === 'solo' ? 'Solo: play for yourself' : 'Team: play for a team'}
        >
          <Text style={[styles.label, compact && styles.labelCompact, mode === m && styles.labelOn]}>{m === 'solo' ? 'Solo' : 'Team'}</Text>
          {m === 'team' && teamDot && mode === 'solo' && <View style={styles.dot} />}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', position: 'relative', backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, padding: 3, width: 168 },
  trackCompact: { width: 124, padding: 2 },
  thumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    width: '48.5%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    transitionProperty: 'transform',
    transitionDuration: '220ms',
    transitionTimingFunction: 'cubic-bezier(.4,0,.2,1)',
  } as any,
  thumbTeam: { transform: [{ translateX: '100%' as any }] },
  side: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 7, zIndex: 1, flexDirection: 'row', gap: 5 },
  label: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.textSoft },
  labelCompact: { fontSize: 12.5 },
  labelOn: { color: colors.accentText },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.danger },
});
