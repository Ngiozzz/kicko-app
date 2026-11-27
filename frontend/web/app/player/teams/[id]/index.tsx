import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, TeamGame } from '../../../../src/lib/teamsApi';
import { useMyTeams } from '../../../../src/lib/useMyTeams';
import { useTeamPlans } from '../../../../src/components/player/TeamPlans';
import { TodayGameCard } from '../../../../src/components/player/TodayGameCard';
import { SportIcon, Sport } from '../../../../src/components/SportIcon';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { useNow } from '../../../../src/components/TimePicker';
import { formatKenyaDate, kenyaToday, localDate } from '../../../../src/lib/slots';

// Team mode → Home, the team's version of the player Home:
//   1. the team's next game (game-day card when it's today)
//   2. what's waiting on you: game invites and questions to answer
//   3. book a game (into the team's Explore) or find a match

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  if (d === kenyaToday()) return 'Today';
  if (d === localDate(new Date(Date.now() + 86400000))) return 'Tomorrow';
  return formatKenyaDate(d, { weekday: 'long', day: 'numeric', month: 'short' });
}
const kindLabel = (g: TeamGame) => (g.session.kind === 'team' ? 'Team game' : `Versus${(g.side === 'home' ? g.session.away_team : g.session.home_team) ? ` ${(g.side === 'home' ? g.session.away_team : g.session.home_team)!.name}` : ''}`);

export default function TeamHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const now = useNow();
  const team = useMyTeams()?.find((t) => t.id === id) ?? null;
  // Not joined yet: the accept card lives on Squad.
  useEffect(() => {
    if (team?.my_status === 'invited') router.replace(`/player/teams/${id}/squad` as any);
  }, [team?.my_status, id]);

  const [games, setGames] = useState<TeamGame[] | null>(null);
  const asks = useTeamPlans(id);

  const load = useCallback(async () => {
    if (!id) return;
    teamsApi
      .games(id)
      .then(({ games }) => setGames(games))
      .catch(() => setGames([]));
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const upcoming = (games ?? []).filter((g) => g.session.phase !== 'cancelled' && new Date(g.session.end_at).getTime() > now);
  const next = upcoming[0] ?? null;
  const invites = upcoming.filter((g) => g.my_status === 'invited' && g.session.phase === 'joining');
  const toPay = upcoming.filter((g) => g.session.phase === 'paying' && g.my_status === 'accepted' && !g.my_paid);
  const questions = asks.live.filter((p) => p.options.every((o) => o.my_answer === null));
  const waiting = invites.length + toPay.length + questions.length;
  const canOrganize = Boolean(team?.my_can_organize);

  if (!team || games === null) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.hello}>
        <View style={styles.badge}>{team.sport ? <SportIcon sport={team.sport as Sport} size={26} /> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>
            {team.name}
          </Text>
          <Text style={styles.subtitle}>
            {team.member_count ?? 0} {team.member_count === 1 ? 'player' : 'players'} · {team.my_role === 'captain' ? "you're captain" : canOrganize ? "you're an organiser" : "you're a member"}
          </Text>
        </View>
      </View>

      {/* 1. Next game */}
      {next ? (
        localDate(new Date(next.session.start_at)) === kenyaToday() ? (
          <View style={styles.block}>
            <Text style={styles.eyebrow}>The team's next game</Text>
            <TodayGameCard
              now={now}
              game={{
                href: `/player/sessions/${next.session.id}`,
                ref: { kind: 'session', id: next.session.id },
                sport: next.session.venue.sport,
                photo: next.session.venue.photos[0] ?? null,
                venueName: next.session.venue.name,
                location: next.session.venue.location,
                startAt: next.session.start_at,
                endAt: next.session.end_at,
                kindLabel: kindLabel(next),
                status: { label: `${next.counts.in} in`, tone: 'good' },
              }}
            />
          </View>
        ) : (
          <Pressable style={styles.next} onPress={() => router.push(`/player/sessions/${next.session.id}` as any)} accessibilityRole="link">
            <Text style={styles.eyebrow}>The team's next game</Text>
            <View style={styles.nextRow}>
              <View style={styles.thumb}>{next.session.venue.photos[0] ? <Image source={{ uri: next.session.venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={next.session.venue.sport as Sport} size={24} />}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.nextWhen}>
                  {dayWord(next.session.start_at)} · {timeOf(next.session.start_at)}
                </Text>
                <Text style={styles.nextVenue} numberOfLines={1}>
                  {next.session.venue.name} · {kindLabel(next)}
                </Text>
                <Text style={styles.meta}>
                  {next.counts.in} in · {next.counts.waiting} haven't answered
                </Text>
              </View>
            </View>
          </Pressable>
        )
      ) : (
        <View style={styles.none}>
          <Text style={styles.noneTitle}>Nothing booked for the team</Text>
          <Text style={styles.noneBody}>{canOrganize ? 'Find a pitch and book it for the team, the same way you book for yourself.' : 'When the captain or an organiser books a game, you will get an invite.'}</Text>
        </View>
      )}

      {/* 2. Waiting on you */}
      {waiting > 0 && (
        <Pressable style={styles.waiting} onPress={() => router.push(`/player/teams/${id}/games` as any)} accessibilityRole="link">
          <View style={{ flex: 1 }}>
            <Text style={styles.waitingTitle}>
              {waiting} {waiting === 1 ? 'thing needs' : 'things need'} your answer
            </Text>
            <Text style={styles.meta}>
              {[
                invites.length ? `${invites.length} game ${invites.length === 1 ? 'invite' : 'invites'}` : null,
                questions.length ? `${questions.length} ${questions.length === 1 ? 'question' : 'questions'} about when to play` : null,
                toPay.length ? `${toPay.length} to pay` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <Text style={styles.link}>Answer ›</Text>
        </Pressable>
      )}

      {/* 3. Book or find a match */}
      {canOrganize && (
        <View style={styles.actions}>
          <Pressable style={[styles.btn, styles.flex1]} onPress={() => router.push(`/player/teams/${id}/explore` as any)}>
            <Text style={styles.btnText}>Book a game</Text>
          </Pressable>
          <Pressable style={[styles.btnGhost, styles.flex1]} onPress={() => router.push(`/player/teams/${id}/find` as any)}>
            <Text style={styles.btnGhostText}>Find a match</Text>
          </Pressable>
        </View>
      )}
      {upcoming.length > 1 && (
        <Pressable onPress={() => router.push(`/player/teams/${id}/games` as any)}>
          <Text style={styles.link}>
            {upcoming.length - 1} more {upcoming.length - 1 === 1 ? 'game' : 'games'} coming up ›
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 720, gap: 16 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  flex1: { flex: 1 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badge: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: 2 },
  block: { gap: 8 },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  next: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.accent, borderRadius: 18, padding: 14, gap: 10 },
  nextRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  nextWhen: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.text, fontVariant: ['tabular-nums'] },
  nextVenue: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text, marginTop: 1 },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },
  none: { padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  noneTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  noneBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 19 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  waitingTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  link: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accent },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center' },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
});
