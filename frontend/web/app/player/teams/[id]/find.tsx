import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { sessionsApi, OpenSessionSummary } from '../../../../src/lib/sessionsApi';
import { refreshMyTeams, useMyTeams } from '../../../../src/lib/useMyTeams';
import { SportIcon, Sport } from '../../../../src/components/SportIcon';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { formatKenyaDate, kenyaToday, localDate } from '../../../../src/lib/slots';

// Team mode → Find a match (the team's Open Sessions): Versus games other
// sides have opened that still need an opponent. "Take them on" makes you
// the away captain and invites your squad to that side, in one tap.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  if (d === kenyaToday()) return 'Today';
  if (d === localDate(new Date(Date.now() + 86400000))) return 'Tomorrow';
  return formatKenyaDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
}

export default function FindAMatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const team = useMyTeams()?.find((t) => t.id === id) ?? null;
  const [games, setGames] = useState<OpenSessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { sessions } = await sessionsApi.open();
      setGames(sessions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load open games.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function takeOn(sessionId: string) {
    if (!id) return;
    setBusy(sessionId);
    setError(null);
    try {
      await sessionsApi.joinOpen(sessionId, 'away');
      await sessionsApi.bringTeam(sessionId, id);
      refreshMyTeams();
      router.push(`/player/sessions/${sessionId}` as any);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not take that game.');
      setBusy(null);
    }
  }

  const canOrganize = Boolean(team?.my_can_organize);
  const list = (games ?? []).filter(
    (g) =>
      g.session.kind !== 'team' &&
      !g.session.away_team_id &&
      g.away_count === 0 &&
      g.session.home_team_id !== id &&
      (!team?.sport || g.session.venue.sport === team.sport),
  );

  return (
    <View style={styles.page}>
      <View>
        <Text style={styles.title}>Find a match</Text>
        <Text style={styles.subtitle}>Open games looking for an opponent. Take one on and your squad gets invited to the away side.</Text>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {games === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}

      {games && list.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No one is looking for an opponent</Text>
          <Text style={styles.emptyBody}>Book a Versus game in Explore and choose "Anyone" for the other side. It shows here for other teams to take on.</Text>
          <Pressable style={styles.btn} onPress={() => router.push(`/player/teams/${id}/explore` as any)}>
            <Text style={styles.btnText}>Go to Explore</Text>
          </Pressable>
        </View>
      )}

      {list.map((g) => {
        const s = g.session;
        const home = s.home_team?.name ?? `${s.organizer.name.split(' ')[0]}'s side`;
        return (
          <View key={s.id} style={styles.card}>
            <Pressable style={styles.top} onPress={() => router.push(`/player/sessions/${s.id}` as any)}>
              <View style={styles.thumb}>{s.venue.photos[0] ? <Image source={{ uri: s.venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={s.venue.sport as Sport} size={22} />}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.when}>
                  {dayWord(s.start_at)} · {timeOf(s.start_at)}–{timeOf(s.end_at)}
                </Text>
                <Text style={styles.venue} numberOfLines={1}>
                  {s.venue.name} · {s.venue.location}
                </Text>
                <Text style={styles.meta}>
                  {home} · {g.home_count} {g.home_count === 1 ? 'player' : 'players'} in · needs an away side
                </Text>
              </View>
            </Pressable>
            {canOrganize ? (
              <Pressable disabled={!!busy} onPress={() => takeOn(s.id)} style={[styles.btn, !!busy && styles.dim]}>
                <Text style={styles.btnText}>{busy === s.id ? 'Taking it on…' : `Take them on with ${team?.name ?? 'your team'}`}</Text>
              </Pressable>
            ) : (
              <Text style={styles.help}>Only the captain and organisers can take on a game for the team.</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 720, gap: 14 },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  loading: { paddingVertical: 50, alignItems: 'center' },
  help: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20, gap: 10, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, textAlign: 'center' },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 12 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  when: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  venue: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text, marginTop: 1 },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  dim: { opacity: 0.5 },
});
