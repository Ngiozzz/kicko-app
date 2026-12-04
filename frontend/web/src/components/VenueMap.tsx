import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { LinkButton } from './ui';
import { directionsUrl, venueMapUrl } from '../lib/placesApi';

// "Where it is" on a venue page: a map picture (served and cached by our
// backend, no key in the browser) and a Directions button that opens Google
// Maps. Venues not pinned on the map yet just get the Directions button,
// which searches by name.

type MapVenue = { id: string; name: string; location: string; address?: string | null; lat?: number | null; lng?: number | null; place_id?: string | null };

export function VenueMap({ venue }: { venue: MapVenue }) {
  const [imageFailed, setImageFailed] = useState(false);
  const src = venueMapUrl(venue);
  const open = () => Linking.openURL(directionsUrl(venue));

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Where it is</Text>
      {src && !imageFailed ? (
        <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Open ${venue.name} in Google Maps`} style={styles.mapBox}>
          <Image source={{ uri: src }} style={styles.map} resizeMode="cover" onError={() => setImageFailed(true)} />
        </Pressable>
      ) : null}
      <View style={styles.row}>
        <Text style={styles.address} numberOfLines={2}>
          {venue.address || venue.location}
        </Text>
        <LinkButton label="Directions" onPress={open} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 22, gap: 10 },
  heading: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  mapBox: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, cursor: 'pointer' } as any,
  map: { width: '100%', aspectRatio: 2, backgroundColor: colors.surface2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  address: { flex: 1, fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
});
