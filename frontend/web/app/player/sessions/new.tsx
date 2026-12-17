import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { exploreApi, PlayerVenue, VenueBookedSlot } from '../../../src/lib/venuesApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { getSportContent } from '../../../src/content/sportContent';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { hhmm } from '../../../src/components/TimePicker';
import { addDays, freeHours, kenyaToday } from '../../../src/lib/slots';
import { teamsApi, Team } from '../../../src/lib/teamsApi';
import { LinkButton } from '../../../src/components/ui';

// "Start a game" (review P7): pick a squad-sport venue and see its next free
// times straight away; tapping a time opens the venue page with that hour
// and the Open toggle already set. Tennis and padel aren't listed because
// their open games are a split booking made from the venue page itself.
// From a team's "Set up a game" (?team=), only that team's sport is listed
// and the venue page opens on "My team" with the team picked.

type Times = { date: string; hours: number[] };

function nextFree(v: PlayerVenue, today: VenueBookedSlot[], tomorrow: VenueBookedSlot[]): Times {
  const t = kenyaToday();
  const h = freeHours(v.opening_time, v.closing_time, t, today.filter((b) => b.venue_id === v.id));
  if (h.length > 0) return { date: t, hours: h.slice(0, 4) };
  const d = addDays(t, 1);
  return { date: d, hours: freeHours(v.opening_time, v.closing_time, d, tomorrow.filter((b) => b.venue_id === v.id)).slice(0, 4) };
}

export default function NewOpenSession() {
  const router = useRouter();
  const { team: teamId } = useLocalSearchParams<{ team?: string }>();
  const [team, setTeam] = useState<Team | null>(null);
  const [rows, setRows] = useState<{ venue: PlayerVenue; times: Times }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const today = kenyaToday();
      const [{ venues }, a, b, t] = await Promise.all([
        exploreApi.list(),
        exploreApi.availabilityForDate(today),
        exploreApi.availabilityForDate(addDays(today, 1)),
        teamId ? teamsApi.get(teamId).then((d) => d.team).catch(() => null) : Promise.resolve(null),
      ]);
      setTeam(t);
      setRows(
        venues
          .filter((v) => getSportContent(v.sport).bookingMode === 'squad')
          .filter((v) => !t?.sport || v.sport === t.sport)
          .map((v) => ({ venue: v, times: nextFree(v, a.booked, b.booked) })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load venues.');
    }
  }, [teamId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const base = (v: PlayerVenue) => (team ? `/player/teams/${team.id}/explore/${v.id}?open=0` : `/player/explore/${v.id}?open=1`);
  const go = (v: PlayerVenue, date?: string, hour?: number) => router.push((hour == null ? base(v) : `${base(v)}&date=${date}&hour=${hour}`) as any);

  return (
    <View style={styles.page}>
      <Text style={styles.title}>{team ? `A game for ${team.name}` : 'Start a game'}</Text>
      <Text style={styles.subtitle}>
        {team
          ? `Pick a venue and a time. Everyone on ${team.name} gets an invite, and the cost is shared between everyone who plays.`
          : 'Pick a venue and a time. Your game is listed under Open Sessions so other players can join, and the cost is shared between everyone who plays.'}
      </Text>

      {rows === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {rows && rows.length === 0 && <Text style={styles.emptyText}>No football, basketball or rugby venues are live yet.</Text>}

      <View style={styles.list}>
        {rows?.map(({ venue: v, times }) => (
          <View key={v.id} style={styles.card}>
            <Pressable style={styles.cardTop} onPress={() => go(v)} accessibilityRole="link">
              <View style={styles.thumb}>
                {v.photos[0] ? <Image source={{ uri: v.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={v.sport as Sport} size={24} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.venue} numberOfLines={1}>
                  {v.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {v.sport.charAt(0).toUpperCase() + v.sport.slice(1)} · {v.location}
                </Text>
                <Text style={styles.price}>KES {v.price_off_peak.toLocaleString()} an hour, shared</Text>
              </View>
            </Pressable>

            {times.hours.length > 0 ? (
              <View>
                <Text style={styles.timesLabel}>{times.date === kenyaToday() ? 'Free today' : 'Free tomorrow'}</Text>
                <View style={styles.chips}>
                  {times.hours.map((h) => (
                    <Pressable key={h} style={styles.chip} onPress={() => go(v, times.date, h)} accessibilityLabel={`Start a game at ${hhmm(h)}`}>
                      <Text style={styles.chipText}>{hhmm(h)}</Text>
                    </Pressable>
                  ))}
                  <Pressable style={styles.chipGhost} onPress={() => go(v)}>
                    <Text style={styles.chipGhostText}>Other times</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable style={styles.chipGhost} onPress={() => go(v)}>
                <Text style={styles.chipGhostText}>Full today and tomorrow · pick another day</Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>

      {!team && (
      <View style={styles.note}>
        <Text style={styles.noteTitle}>Tennis or padel?</Text>
        <Text style={styles.noteBody}>Book a court from Explore and choose Split with friends. Leave a spot open and it shows up here for anyone to fill.</Text>
        <LinkButton onPress={() => router.push('/player/explore')} label="Go to Explore" />
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { maxWidth: 720, width: '100%' },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, lineHeight: 20, marginBottom: 22 },

  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  list: { gap: 12 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  venue: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },
  price: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginTop: 2 },

  timesLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  chipText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text, fontVariant: ['tabular-nums'] },
  chipGhost: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  chipGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },

  note: { marginTop: 24, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface2, gap: 4 },
  noteTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  noteBody: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },
  noteLink: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent, marginTop: 4 },
});
