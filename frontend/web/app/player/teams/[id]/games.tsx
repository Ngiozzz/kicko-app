import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, TeamGame } from '../../../../src/lib/teamsApi';
import { sessionsApi } from '../../../../src/lib/sessionsApi';
import { refreshMyTeams, useMyTeams } from '../../../../src/lib/useMyTeams';
import { SportIcon, Sport } from '../../../../src/components/SportIcon';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { useNow } from '../../../../src/components/TimePicker';
import { formatKenyaDate, kenyaToday, localDate } from '../../../../src/lib/slots';
import { PlanCard, useTeamPlans } from '../../../../src/components/player/TeamPlans';

// Team mode → Games (the team's Bookings): questions out to the team, then
// every game this team is part of. Each card says how
// many of the team are in, out or still to answer, and has the player's own
// In / Out right on it, so a team with many games is still one screen.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
function dayWord(iso: string): string {
  const d = localDate(new Date(iso));
  if (d === kenyaToday()) return 'Today';
  if (d === localDate(new Date(Date.now() + 86400000))) return 'Tomorrow';
  return formatKenyaDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
}

function kindLine(g: TeamGame): string {
  const s = g.session;
  if (s.kind === 'team') return 'Team game';
  const other = g.side === 'home' ? s.away_team?.name : s.home_team?.name;
  return other ? `Versus ${other}` : s.is_open ? 'Versus, open to anyone' : 'Versus';
}

function phaseWord(g: TeamGame): { text: string; warn: boolean } {
  switch (g.session.phase) {
    case 'joining':
      return { text: 'Players joining', warn: false };
    case 'paying':
      return { text: 'Paying now', warn: true };
    case 'awaiting_decision':
      return { text: 'Organiser deciding', warn: true };
    case 'funded':
      return { text: 'Game on', warn: false };
    default:
      return { text: 'Cancelled', warn: false };
  }
}

function GameCard({ game, onAnswer, busy }: { game: TeamGame; onAnswer: (accept: boolean) => void; busy: boolean }) {
  const router = useRouter();
  const s = game.session;
  const c = game.counts;
  const total = c.in + c.out + c.waiting;
  const phase = phaseWord(game);
  const payNow = s.phase === 'paying' && game.my_status === 'accepted' && !game.my_paid;

  return (
    <Pressable style={styles.card} onPress={() => router.push(`/player/sessions/${s.id}` as any)} accessibilityRole="link">
      <View style={styles.cardTop}>
        <View style={styles.thumb}>{s.venue.photos[0] ? <Image source={{ uri: s.venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={s.venue.sport as Sport} size={22} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.when}>
            {dayWord(s.start_at)} · {timeOf(s.start_at)}–{timeOf(s.end_at)}
          </Text>
          <Text style={styles.venue} numberOfLines={1}>
            {s.venue.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {kindLine(game)} · <Text style={phase.warn ? styles.warn : undefined}>{phase.text}</Text>
          </Text>
        </View>
      </View>

      <View style={styles.tally}>
        <View style={styles.tallyBar}>
          {total > 0 && (
            <>
              <View style={[styles.segIn, { flex: c.in }]} />
              <View style={[styles.segWait, { flex: c.waiting }]} />
              <View style={[styles.segOut, { flex: c.out }]} />
            </>
          )}
        </View>
        <Text style={styles.tallyText}>
          <Text style={styles.strong}>{c.in} in</Text> · {c.out} out · {c.waiting} haven't answered
          {s.phase === 'paying' || s.phase === 'funded' ? ` · ${c.paid} paid` : ''}
        </Text>
      </View>

      {game.my_status === 'invited' && s.phase === 'joining' ? (
        <View style={styles.answerRow}>
          <Text style={styles.answerQ}>Are you in?</Text>
          <Pressable
            disabled={busy}
            onPress={(e) => {
              e.stopPropagation();
              onAnswer(true);
            }}
            style={[styles.inBtn, busy && styles.dim]}
          >
            <Text style={styles.inText}>In</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={(e) => {
              e.stopPropagation();
              onAnswer(false);
            }}
            style={[styles.outBtn, busy && styles.dim]}
          >
            <Text style={styles.outText}>Out</Text>
          </Pressable>
        </View>
      ) : payNow ? (
        <View style={styles.answerRow}>
          <Text style={styles.answerQ}>You're in. Pay your share to keep your spot.</Text>
          <Text style={styles.link}>Pay ›</Text>
        </View>
      ) : game.my_status ? (
        <Text style={styles.mine}>
          {game.my_status === 'accepted' ? (game.my_paid ? "You're in and paid" : "You're in") : game.my_status === 'declined' ? "You're out" : 'Removed from this game'}
        </Text>
      ) : (
        <Text style={styles.mine}>You weren't invited to this one</Text>
      )}
    </Pressable>
  );
}

export default function TeamGames() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const now = useNow();
  const teams = useMyTeams();
  const team = teams?.find((t) => t.id === id) ?? null;
  // Not joined yet: the accept card lives on Squad.
  useEffect(() => {
    if (team?.my_status === 'invited') router.replace(`/player/teams/${id}/squad` as any);
  }, [team?.my_status, id]);
  const [games, setGames] = useState<TeamGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const { games } = await teamsApi.games(id);
      setGames(games);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the team's games.");
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function answer(sessionId: string, accept: boolean) {
    setBusy(sessionId);
    try {
      await sessionsApi.respond(sessionId, accept);
      await Promise.all([load(), refreshMyTeams()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your answer.');
    } finally {
      setBusy(null);
    }
  }

  const upcoming = (games ?? []).filter((g) => new Date(g.session.end_at).getTime() > now && g.session.phase !== 'cancelled');
  const past = (games ?? []).filter((g) => !upcoming.includes(g)).reverse();
  const canOrganize = Boolean(team?.my_can_organize);
  const asks = useTeamPlans(id);

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.title}>Games</Text>
          <Text style={styles.subtitle}>{team ? `Everything ${team.name} is playing or planning.` : ' '}</Text>
        </View>
      </View>

      {asks.live.length > 0 && (
        <View style={styles.list}>
          <Text style={styles.sectionLabel}>Asking the team</Text>
          {asks.live.map((p) => (
            <PlanCard key={p.id} plan={p} teamId={id!} canOrganize={asks.canOrganize} onChanged={asks.load} />
          ))}
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {games === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}

      {games && upcoming.length === 0 && asks.live.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No games coming up</Text>
          <Text style={styles.emptyBody}>
            {canOrganize ? 'Find a pitch in Explore and book it for the team, or ask the team first if you are not sure who can play.' : "When the captain or an organiser sets up a game, it shows here and you'll get an invite."}
          </Text>
          {canOrganize && (
            <Pressable style={styles.btn} onPress={() => router.push(`/player/teams/${id}/explore` as any)}>
              <Text style={styles.btnText}>Book a game</Text>
            </Pressable>
          )}
        </View>
      )}
      {upcoming.length > 0 && <Text style={styles.sectionLabel}>Coming up</Text>}

      {upcoming.length > 0 && (
        <View style={styles.list}>
          {upcoming.map((g) => (
            <GameCard key={g.session.id} game={g} busy={busy === g.session.id} onAnswer={(a) => answer(g.session.id, a)} />
          ))}
        </View>
      )}

      {past.length > 0 && (
        <View style={styles.pastWrap}>
          <Text style={styles.sectionLabel}>Recent</Text>
          {past.map((g) => (
            <Pressable key={g.session.id} style={styles.pastRow} onPress={() => router.push(`/player/sessions/${g.session.id}` as any)}>
              <Text style={styles.pastWhen}>{formatKenyaDate(localDate(new Date(g.session.start_at)), { day: 'numeric', month: 'short' })}</Text>
              <Text style={styles.pastName} numberOfLines={1}>
                {g.session.venue.name} · {kindLine(g)}
              </Text>
              <Text style={styles.pastState}>{g.session.phase === 'cancelled' ? 'Cancelled' : `${g.counts.in} played`}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 720, gap: 14 },
  flex1: { flex: 1 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  loading: { paddingVertical: 50, alignItems: 'center' },

  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20, gap: 8, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19 },

  list: { gap: 12 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 12 },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  when: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  venue: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text, marginTop: 1 },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },
  warn: { color: colors.accent, fontFamily: fonts.sansSemiBold },

  tally: { gap: 6 },
  tallyBar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.surface2 },
  segIn: { backgroundColor: colors.accent },
  segWait: { backgroundColor: colors.border },
  segOut: { backgroundColor: colors.danger, opacity: 0.6 },
  tallyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  strong: { fontFamily: fonts.sansBold, color: colors.text },

  answerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  answerQ: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  inBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 22 },
  inText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  outBtn: { borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border },
  outText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  dim: { opacity: 0.5 },
  link: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accent },
  mine: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },

  pastWrap: { marginTop: 8, gap: 2 },
  sectionLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, marginBottom: 6 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pastWhen: { width: 54, fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  pastName: { flex: 1, fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  pastState: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
});
