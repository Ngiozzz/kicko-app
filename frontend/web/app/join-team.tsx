import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { LogoMark } from '../src/components/Logo';
import { SportIcon, Sport } from '../src/components/SportIcon';
import { KickoLoader } from '../src/components/KickoLoader';
import { teamsApi, TeamJoinInfo } from '../src/lib/teamsApi';
import { LinkButton } from '../src/components/ui';

// Where a team invite link lands (/join-team?token=…). Outside /player/* so
// it can be opened before signing in: it shows which team and who invited
// you, and only asks for an account when you press Join.

export default function JoinTeam() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [info, setInfo] = useState<TeamJoinInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('This invite link is incomplete. Ask for it again.');
      return;
    }
    teamsApi
      .joinInfo(token)
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : 'This invite link has stopped working.'));
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, [token]);

  const here = `/join-team?token=${token ?? ''}`;

  async function join() {
    if (!token) return;
    if (!signedIn) {
      router.push(`/sign-up?role=player&next=${encodeURIComponent(here)}` as any);
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const { team_id } = await teamsApi.join(token);
      router.replace(`/player/teams/${team_id}` as any);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join the team.');
      setJoining(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Link href="/" asChild>
        <Pressable style={styles.logo} accessibilityLabel="Kicko home">
          <LogoMark size={30} />
        </Pressable>
      </Link>

      <View style={styles.card}>
        {!info && !error && <KickoLoader inline />}

        {error && !info && (
          <>
            <Text style={styles.title}>Link not working</Text>
            <Text style={styles.body}>{error}</Text>
          </>
        )}

        {info && (
          <>
            <View style={styles.icon}>{info.sport ? <SportIcon sport={info.sport as Sport} size={30} /> : null}</View>
            <Text style={styles.eyebrow}>{info.captain_name} invited you to join</Text>
            <Text style={styles.title}>{info.name}</Text>
            <Text style={styles.body}>
              {info.sport ? `${info.sport.charAt(0).toUpperCase()}${info.sport.slice(1)} · ` : ''}
              {info.member_count} {info.member_count === 1 ? 'player' : 'players'} so far
            </Text>
            <Text style={styles.explain}>On a team you get invited to the games it sets up. Say if you're in, pay your share with M-Pesa, and turn up.</Text>

            {error && <Text style={styles.error}>{error}</Text>}

            <Pressable disabled={joining || signedIn === null} onPress={join} style={[styles.btn, (joining || signedIn === null) && styles.btnDisabled]}>
              <Text style={styles.btnText}>{joining ? 'Joining…' : signedIn === false ? 'Create an account to join' : `Join ${info.name}`}</Text>
            </Pressable>
            {signedIn === false && (
              <LinkButton href={`/sign-in?role=player&next=${encodeURIComponent(here)}` as any} label="I already have an account" />
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: '100%' as any, backgroundColor: colors.bg, alignItems: 'center', paddingHorizontal: 20, paddingTop: 32, paddingBottom: 40 },
  logo: { marginBottom: 28 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 24, alignItems: 'center' },
  icon: { width: 60, height: 60, borderRadius: 16, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  eyebrow: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.textSoft, textAlign: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 28, color: colors.text, textAlign: 'center', marginTop: 4 },
  body: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, textAlign: 'center', marginTop: 4 },
  explain: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, textAlign: 'center', lineHeight: 19, marginTop: 16 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 12, textAlign: 'center' },
  btn: { alignSelf: 'stretch', marginTop: 20, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center' },
  btnDisabled: { opacity: 0.5 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.accentText },
  altLink: { marginTop: 14, fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },
});
