import { useLocalSearchParams } from 'expo-router';
import { VenueBrowser } from '../../../../../src/components/VenueBrowser';
import { useMyTeams } from '../../../../../src/lib/useMyTeams';

// Team mode → Explore: the same venue list as solo Explore, for this team.
export default function TeamExplore() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const team = useMyTeams()?.find((t) => t.id === id);
  return <VenueBrowser mode="player" team={{ id, name: team?.name ?? 'your team', sport: team?.sport ?? null }} />;
}
