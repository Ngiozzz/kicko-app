import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts } from '@kicko/shared';
import { NewPlanForm, useTeamPlans } from '../../../../src/components/player/TeamPlans';
import { refreshMyTeams, useMyTeams } from '../../../../src/lib/useMyTeams';

// Team mode → a venue → "Ask the team first". Not a tab: it's one step of
// the normal booking journey, for when the organiser isn't sure who can
// play. The venue and time they picked arrive as option 1; they can offer
// up to two more, then the answers show at the top of Games.
export default function AskTheTeam() {
  const params = useLocalSearchParams<{ id: string; venue?: string; date?: string; hour?: string; hours?: string; kind?: string }>();
  const id = params.id;
  const router = useRouter();
  const team = useMyTeams()?.find((t) => t.id === id) ?? null;
  const { memberCount } = useTeamPlans(id);

  return (
    <View style={styles.page}>
      <View>
        <Text style={styles.title}>Ask the team</Text>
        <Text style={styles.subtitle}>{team ? `Everyone on ${team.name} says In or Out. Book the option most people can make.` : ' '}</Text>
      </View>
      <NewPlanForm
        teamId={id}
        sport={team?.sport ?? null}
        memberCount={memberCount}
        prefill={{
          venueId: params.venue,
          date: params.date,
          hour: params.hour != null ? Number(params.hour) : undefined,
          hours: params.hours != null ? Number(params.hours) : undefined,
          kind: params.kind === 'versus' ? 'versus' : params.kind === 'team' ? 'team' : undefined,
        }}
        onCancel={() => router.back()}
        onDone={() => {
          refreshMyTeams();
          router.replace(`/player/teams/${id}/games` as any);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 720, gap: 14 },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
});
