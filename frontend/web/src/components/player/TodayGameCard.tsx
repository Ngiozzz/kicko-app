import { useEffect, useState } from 'react';
import { directionsUrl } from '../../lib/placesApi';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { SportIcon, Sport } from '../SportIcon';
import { checkinApi, PlayerCheckIn } from '../../lib/checkinApi';

// Game-day ticket for a game happening today (Bookings → Upcoming → Today).
// Bigger than the other cards because it answers what a player needs on
// the day: how long until kick-off, where it is, and the match code (shown
// to the booker 15 min before kick-off, see matchCode.service.ts).

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });

export type TodayGame = {
  href: string;
  ref: { kind: 'booking' | 'session'; id: string };
  sport: string;
  photo: string | null;
  venueName: string;
  location: string;
  // The venue's map point, for exact Directions (null if not pinned).
  lat?: number | null;
  lng?: number | null;
  placeId?: string | null;
  startAt: string;
  endAt: string;
  kindLabel: string;
  status: { label: string; tone: 'good' | 'warn' | 'bad' };
};

function countdown(startIso: string, endIso: string, now: number): { text: string; live: boolean } {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (now >= end) return { text: 'Finished', live: false };
  if (now >= start) return { text: 'On now', live: true };
  const mins = Math.ceil((start - now) / 60000);
  if (mins < 60) return { text: `Starts in ${mins} min`, live: false };
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return { text: `Starts in ${h} h${m ? ` ${m} min` : ''}`, live: false };
}

function PinIcon() {
  return (
    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <Path d="M12 12.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z" />
    </Svg>
  );
}

function MatchCode({ checkin }: { checkin: PlayerCheckIn | null | undefined }) {
  if (!checkin || checkin.state === 'not_required' || checkin.state === 'cancelled') return null;
  if (checkin.state === 'upcoming') {
    return (
      <View style={styles.code}>
        <Text style={styles.codeLabel}>Match code</Text>
        <Text style={styles.codeWait}>Shows at {timeOf(checkin.shows_at)}, 15 min before kick-off</Text>
      </View>
    );
  }
  if (checkin.state === 'open' && checkin.code) {
    return (
      <View style={[styles.code, styles.codeOpen]}>
        <Text style={styles.codeLabel}>Match code · show this at the gate</Text>
        <Text style={styles.codeDigits} accessibilityLabel={`Match code ${checkin.code.split('').join(' ')}`}>
          {checkin.code.split('').join(' ')}
        </Text>
      </View>
    );
  }
  if (checkin.state === 'open') {
    return (
      <View style={styles.code}>
        <Text style={styles.codeLabel}>Match code</Text>
        <Text style={styles.codeWait}>The player who booked has the code</Text>
      </View>
    );
  }
  if (checkin.state === 'holding' || checkin.state === 'releasing' || checkin.state === 'paid') {
    return (
      <View style={styles.code}>
        <Text style={styles.codeLabel}>Match code</Text>
        <Text style={styles.codeWait}>Entered at the gate. Enjoy the game.</Text>
      </View>
    );
  }
  return null;
}

export function TodayGameCard({ game, now }: { game: TodayGame; now: number }) {
  const [checkin, setCheckin] = useState<PlayerCheckIn | null | undefined>(undefined);
  // Refetch as kick-off gets close so the code appears without a reload.
  const nearKickoff = new Date(game.startAt).getTime() - now < 20 * 60000;
  useEffect(() => {
    const req = game.ref.kind === 'booking' ? checkinApi.forBooking(game.ref.id) : checkinApi.forSession(game.ref.id);
    req.then(({ checkin }) => setCheckin(checkin)).catch(() => setCheckin(null));
  }, [game.ref.kind, game.ref.id, nearKickoff]);

  const cd = countdown(game.startAt, game.endAt, now);
  const hours = Math.max(1, Math.round((new Date(game.endAt).getTime() - new Date(game.startAt).getTime()) / 3600000));
  const mapsUrl = directionsUrl({ name: game.venueName, location: game.location, lat: game.lat, lng: game.lng, place_id: game.placeId });

  return (
    <Pressable onPress={() => router.push(game.href as any)} accessibilityRole="link" style={styles.card}>
      <View style={styles.banner}>
        {game.photo ? (
          <Image source={{ uri: game.photo }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={styles.bannerEmpty}>
            <SportIcon sport={game.sport as Sport} size={40} />
          </View>
        )}
        <View style={styles.scrim} />
        <Text style={[styles.countdown, cd.live && styles.countdownLive]}>{cd.text}</Text>
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.venue} numberOfLines={1}>
            {game.venueName}
          </Text>
          <Text style={[styles.status, game.status.tone === 'warn' && styles.statusWarn]}>{game.status.label}</Text>
        </View>
        <Text style={styles.time}>
          {timeOf(game.startAt)}–{timeOf(game.endAt)}
        </Text>
        <Text style={styles.meta}>
          {hours} {hours === 1 ? 'hour' : 'hours'} · {game.location} · {game.kindLabel}
        </Text>

        <MatchCode checkin={checkin} />

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="link"
            onPress={(e) => {
              e.preventDefault();
              e.stopPropagation();
              Linking.openURL(mapsUrl);
            }}
            style={styles.actionGhost}
          >
            <PinIcon />
            <Text style={styles.actionGhostText}>Directions</Text>
          </Pressable>
          <View style={styles.actionMain}>
            <Text style={styles.actionMainText}>Open booking ›</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.surface, overflow: 'hidden' },
  banner: { height: 128, backgroundColor: colors.surface2 },
  bannerEmpty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundImage: `radial-gradient(circle at 50% 50%, ${colors.accentSoft}, transparent 70%)` } as any,
  scrim: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.55), rgba(0,0,0,0) 60%)' } as any,
  countdown: { position: 'absolute', left: 12, bottom: 12, fontFamily: fonts.sansBold, fontSize: 13, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 5, paddingHorizontal: 11, borderRadius: radius.pill, overflow: 'hidden' },
  countdownLive: { backgroundColor: colors.accent, color: colors.accentText },

  body: { padding: 16, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  venue: { flex: 1, fontFamily: fonts.serif, fontSize: 21, color: colors.text },
  status: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.accentSoft, color: colors.text },
  statusWarn: { backgroundColor: colors.accent, color: colors.accentText },
  time: { fontFamily: fonts.sansBold, fontSize: 26, lineHeight: 32, color: colors.text, marginTop: 4, fontVariant: ['tabular-nums'] },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  code: { marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  codeOpen: { borderStyle: 'solid', borderColor: colors.accent, backgroundColor: colors.accentSoft },
  codeLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  codeWait: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, marginTop: 2 },
  codeDigits: { fontFamily: fonts.sansBold, fontSize: 30, letterSpacing: 2, color: colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },

  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  actionGhost: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  actionGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  actionMain: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.accent, paddingVertical: 11 },
  actionMainText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
});
