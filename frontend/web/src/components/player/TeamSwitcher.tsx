import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { SportIcon, Sport } from '../SportIcon';
import { useMyTeams } from '../../lib/useMyTeams';
import type { Team } from '../../lib/teamsApi';

// Top of the team space: the team you're in, and a menu to jump to another
// of your teams (a dot marks ones with something waiting on you).

const waiting = (t: Team) => (t.pending_games ?? 0) + (t.pending_plans ?? 0);

export function TeamSwitcher({ teamId, compact = false }: { teamId: string; compact?: boolean }) {
  const teams = useMyTeams();
  const [open, setOpen] = useState(false);
  const current = teams?.find((t) => t.id === teamId) ?? null;
  const others = (teams ?? []).filter((t) => t.id !== teamId && t.my_status === 'accepted');
  const othersWaiting = others.some((t) => waiting(t) > 0);

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setOpen((v) => !v)} style={[styles.button, compact && styles.buttonCompact]} accessibilityRole="button" accessibilityLabel={`Team ${current?.name ?? ''}. Switch team`}>
        <View style={styles.icon}>{current?.sport ? <SportIcon sport={current.sport as Sport} size={14} /> : null}</View>
        <Text style={styles.name} numberOfLines={1}>
          {current?.name ?? 'Team'}
        </Text>
        <Text style={styles.chev}>{open ? '⌃' : '⌄'}</Text>
        {othersWaiting && !open && <View style={styles.dot} />}
      </Pressable>

      {open && (
        <View style={[styles.menu, compact && styles.menuCompact]}>
          <Text style={styles.menuLabel}>Your teams</Text>
          {(teams ?? [])
            .filter((t) => t.my_status === 'accepted')
            .map((t) => (
              <Pressable
                key={t.id}
                onPress={() => {
                  setOpen(false);
                  if (t.id !== teamId) router.push(`/player/teams/${t.id}` as any);
                }}
                style={[styles.item, t.id === teamId && styles.itemActive]}
              >
                <View style={styles.icon}>{t.sport ? <SportIcon sport={t.sport as Sport} size={14} /> : null}</View>
                <Text style={styles.itemName} numberOfLines={1}>
                  {t.name}
                </Text>
                {waiting(t) > 0 && <Text style={styles.count}>{waiting(t)}</Text>}
              </Pressable>
            ))}
          <Pressable
            onPress={() => {
              setOpen(false);
              router.push('/player/teams');
            }}
            style={styles.item}
          >
            <Text style={styles.allTeams}>All teams</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', zIndex: 50, minWidth: 0, flexShrink: 1 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  buttonCompact: { paddingVertical: 6, paddingHorizontal: 9 },
  icon: { width: 22, height: 22, borderRadius: 6, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  name: { flexShrink: 1, fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  chev: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.textSoft },
  dot: { position: 'absolute', top: -3, right: -3, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.danger },

  menu: { position: 'absolute', top: 44, left: 0, width: 240, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 6, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  menuCompact: { top: 40 },
  menuLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: radius.md },
  itemActive: { backgroundColor: colors.accentSoft },
  itemName: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  count: { minWidth: 20, textAlign: 'center', fontFamily: fonts.sansBold, fontSize: 11, color: '#fff', backgroundColor: colors.danger, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden' },
  allTeams: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },
});
