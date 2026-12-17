import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, Team, MAX_TEAMS } from '../../../src/lib/teamsApi';
import { refreshMyTeams } from '../../../src/lib/useMyTeams';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { ManagersIcon } from '../../../src/components/owner/icons';

// Team picker: where sliding to Team lands when no team is chosen yet
// (several teams and none used before), and where new teams are made.
// Picking a team opens Team mode for it.

const SPORTS: { sport: Sport; label: string }[] = [
  { sport: 'football', label: 'Football' },
  { sport: 'basketball', label: 'Basketball' },
  { sport: 'rugby', label: 'Rugby' },
  { sport: 'tennis', label: 'Tennis' },
  { sport: 'padel', label: 'Padel' },
  { sport: 'volleyball', label: 'Volleyball' },
];

function roleWord(t: Team): string {
  if (t.my_status === 'invited') return 'Invited';
  if (t.my_role === 'captain') return 'Captain';
  if (t.my_can_organize) return 'Organiser';
  return 'Member';
}

export default function PlayerTeams() {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [sport, setSport] = useState<Sport | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { teams } = await teamsApi.mine();
      setTeams(teams);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your teams.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function handleCreate() {
    if (!name.trim()) {
      setFormError('Give your team a name.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { team } = await teamsApi.create({ name: name.trim(), sport });
      refreshMyTeams();
      // Straight to the new team, where the invite link is waiting.
      router.push(`/player/teams/${team.id}`);
      setName('');
      setSport(null);
      setCreating(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create this team.');
    } finally {
      setSubmitting(false);
    }
  }

  const joined = (teams ?? []).filter((t) => t.my_status === 'accepted').length;
  const atLimit = joined >= MAX_TEAMS;

  const form = (
    <View style={styles.form}>
      <Text style={styles.fieldLabel}>Team name</Text>
      <TextInput maxLength={60} value={name} onChangeText={setName} placeholder="e.g. Nyali Sevens" placeholderTextColor={colors.textSoft} style={styles.input} autoFocus onSubmitEditing={handleCreate} />

      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Sport</Text>
      <View style={styles.sportRow}>
        {SPORTS.map((s) => {
          const active = sport === s.sport;
          return (
            <Pressable key={s.sport} onPress={() => setSport(active ? null : s.sport)} style={[styles.sportChip, active && styles.sportChipActive]}>
              <SportIcon sport={s.sport} size={16} />
              <Text style={[styles.sportChipText, active && styles.sportChipTextActive]}>{s.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {formError && <Text style={styles.error}>{formError}</Text>}

      <View style={styles.formActions}>
        <Pressable disabled={submitting} onPress={handleCreate} style={[styles.btn, submitting && styles.btnDisabled]}>
          <Text style={styles.btnText}>{submitting ? 'Creating…' : 'Create team'}</Text>
        </Pressable>
        <Pressable onPress={() => setCreating(false)} style={styles.btnGhost}>
          <Text style={styles.btnGhostText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.page}>
      <View style={styles.headRow}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.title}>{teams && teams.length > 0 ? 'Which team?' : 'Play as a team'}</Text>
          <Text style={styles.subtitle}>
            {teams && teams.length > 0
              ? 'Pick the team you are playing for. Everything you book in Team mode is for that team. Slide back to Solo any time.'
              : 'Make a team for the people you play with. You book, plan and play as the team, the same way you do on your own.'}
          </Text>
        </View>
        {!creating && teams && teams.length > 0 && !atLimit && (
          <Pressable style={styles.newBtn} onPress={() => setCreating(true)}>
            <Text style={styles.newBtnText}>New team</Text>
          </Pressable>
        )}
      </View>

      {teams && teams.length > 0 && (
        <Text style={styles.limit}>
          {atLimit ? `You're on ${MAX_TEAMS} teams, the most you can be on. Leave one to make or join another.` : `You're on ${joined} of ${MAX_TEAMS} teams.`}
        </Text>
      )}

      {creating && form}

      {teams === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}

      {teams && teams.length === 0 && !creating && (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <ManagersIcon size={26} color={colors.accent} />
          </View>
          <Text style={styles.emptyTitle}>No teams yet</Text>
          <Text style={styles.emptyBody}>Make a team for the people you play with. You'll get a link to send them on WhatsApp, even if they're not on Kicko yet.</Text>
          <Pressable style={styles.newBtn} onPress={() => setCreating(true)}>
            <Text style={styles.newBtnText}>Make a team</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.list}>
        {teams?.map((t) => {
          const role = roleWord(t);
          const n = t.member_count ?? 0;
          return (
            <Pressable key={t.id} style={styles.row} onPress={() => router.push(`/player/teams/${t.id}`)} accessibilityRole="link">
              <View style={styles.thumb}>{t.sport ? <SportIcon sport={t.sport as Sport} size={22} /> : <ManagersIcon size={20} color={colors.textSoft} />}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {t.name}
                </Text>
                <Text style={styles.rowMeta}>
                  {t.sport ? `${t.sport.charAt(0).toUpperCase()}${t.sport.slice(1)} · ` : ''}
                  {n} {n === 1 ? 'player' : 'players'}
                </Text>
              </View>
              {(t.pending_games ?? 0) + (t.pending_plans ?? 0) > 0 && <Text style={styles.count}>{(t.pending_games ?? 0) + (t.pending_plans ?? 0)}</Text>}
              <Text style={[styles.pill, role === 'Invited' && styles.pillInvited]}>{role}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { maxWidth: 720, width: '100%' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, gap: 16 },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, lineHeight: 20 },
  newBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 18 },
  newBtnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },

  form: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 18, marginBottom: 20 },
  fieldLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, marginBottom: 8 },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 15, color: colors.text },
  sportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sportChip: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 13 },
  sportChipActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  sportChipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  sportChipTextActive: { color: colors.text },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },

  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 10, marginBottom: 4 },

  empty: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 20, gap: 10, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 4 },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19, marginBottom: 6 },

  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14 },
  thumb: { width: 46, height: 46, borderRadius: 12, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  rowMeta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.surface2, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  count: { minWidth: 22, textAlign: 'center', fontFamily: fonts.sansBold, fontSize: 11.5, color: '#fff', backgroundColor: colors.danger, borderRadius: 11, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden' },
  limit: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: -12, marginBottom: 14 },
  pillInvited: { backgroundColor: colors.accent, color: colors.accentText },
});
