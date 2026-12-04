import { useEffect, useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { Field, LinkButton } from '../ui';
import { directionsUrl, pinPreviewUrl, placesApi, VenuePin } from '../../lib/placesApi';

// "Where exactly is it?" on the owner's venue form. Built for venues Google
// doesn't know (the reason this exists: a game nobody could find because
// Google Maps had no idea where the pitch was). The point is what matters,
// not a Google listing:
//   1. Use my location: the owner stands at the entrance and taps. Most accurate.
//   2. Paste a location: coordinates or a Google Maps link.
//   (3. The Google search on "Venue name" above also pins it, when Google knows it.)
// Then a map preview to check it, and "How to find it" for the last stretch.

// Phones report how sure they are; beyond this we warn the owner.
const ROUGH_METRES = 80;

export type PinValue = { lat: number | null; lng: number | null; address: string | null };

export function VenuePinEditor({
  value,
  name,
  onPin,
  onClear,
  note,
  onNote,
}: {
  value: PinValue;
  name: string;
  /** area: the area name for the pin, to offer for "Area shown to players". */
  onPin: (pin: VenuePin) => void;
  onClear: () => void;
  note: string;
  onNote: (note: string) => void;
}) {
  const [busy, setBusy] = useState<null | 'locating' | 'pasting'>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const pinned = value.lat != null && value.lng != null;

  // The map picture for the current pin (fetched with the owner's sign-in).
  useEffect(() => {
    if (value.lat == null || value.lng == null) {
      setPreview(null);
      return;
    }
    let url: string | null = null;
    let cancelled = false;
    pinPreviewUrl(value.lat, value.lng).then((u) => {
      url = u;
      if (!cancelled) setPreview(u);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [value.lat, value.lng]);

  async function pin(input: { lat: number; lng: number } | { text: string }) {
    const { pin } = await placesApi.pin(input);
    onPin(pin);
  }

  function useMyLocation() {
    setError(null);
    setWarning(null);
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      setError('This browser can’t share its location. Paste a location instead.');
      return;
    }
    setBusy('locating');
    geo.getCurrentPosition(
      async (pos) => {
        try {
          await pin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          const acc = Math.round(pos.coords.accuracy);
          if (acc > ROUGH_METRES) {
            setWarning(`Your phone is only sure to within about ${acc} m. For a closer pin, step outside, turn on GPS (Location) and tap again.`);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not pin that location.');
        } finally {
          setBusy(null);
        }
      },
      (err) => {
        setBusy(null);
        setError(
          err.code === 1
            ? 'Location is blocked for Kicko. Allow it in your browser’s settings, or paste a location instead.'
            : 'Couldn’t get your location. Step outside or turn on GPS, then try again.'
        );
      },
      // Fresh and precise: this is the venue's permanent pin, not a rough "near me".
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }

  async function usePasted() {
    if (!pasted.trim()) return;
    setError(null);
    setWarning(null);
    setBusy('pasting');
    try {
      await pin({ text: pasted });
      setPasteOpen(false);
      setPasted('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that location.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <View>
      {pinned ? (
        <View style={styles.pinnedBox}>
          {preview ? <Image source={{ uri: preview }} style={styles.map} resizeMode="cover" /> : <View style={[styles.map, styles.mapEmpty]} />}
          <View style={styles.pinnedRow}>
            <Text style={styles.pinnedText} numberOfLines={2}>
              {value.address || `${value.lat!.toFixed(5)}, ${value.lng!.toFixed(5)}`}
            </Text>
          </View>
          <View style={styles.actions}>
            <LinkButton
              label="Check in Google Maps"
              onPress={() => Linking.openURL(directionsUrl({ name, location: '', lat: value.lat, lng: value.lng }))}
            />
            <LinkButton variant="quiet" label="Remove pin" onPress={onClear} />
          </View>
        </View>
      ) : (
        <Text style={styles.lead}>Not pinned yet. Pin it so players’ Directions go to the exact spot, even if Google Maps doesn’t know your venue.</Text>
      )}

      <View style={styles.actions}>
        <LinkButton
          variant={pinned ? 'secondary' : 'primary'}
          size="md"
          label={busy === 'locating' ? 'Finding you…' : pinned ? 'Re-pin with my location' : 'Use my location'}
          onPress={useMyLocation}
          disabled={busy !== null}
        />
        <LinkButton size="md" label="Paste a location" onPress={() => setPasteOpen((o) => !o)} disabled={busy !== null} />
      </View>
      <Text style={styles.hint}>“Use my location” works best on your phone, standing at the venue’s entrance.</Text>

      {pasteOpen && (
        <View style={styles.pasteBox}>
          <Field
            label="Coordinates or a Google Maps link"
            placeholder="-1.2921, 36.7856  or  https://maps.app.goo.gl/…"
            value={pasted}
            onChangeText={setPasted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <LinkButton variant="primary" label={busy === 'pasting' ? 'Reading…' : 'Use this'} onPress={usePasted} disabled={busy !== null || !pasted.trim()} />
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {warning && <Text style={styles.warning}>{warning}</Text>}

      <View style={styles.noteBox}>
        <Field
          label="How to find it (optional)"
          placeholder="e.g. Behind Shell, Ngong Rd. Blue gate on the left, ask for Ali."
          value={note}
          onChangeText={(v) => onNote(v.slice(0, 300))}
          multiline
          numberOfLines={3}
        />
        <Text style={styles.counter}>{note.length}/300 · Players see this next to Directions.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20, color: colors.textSoft, marginBottom: 12 },
  pinnedBox: { gap: 8, marginBottom: 12 },
  map: { width: '100%', aspectRatio: 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  mapEmpty: {},
  pinnedRow: { flexDirection: 'row', alignItems: 'center' },
  pinnedText: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  hint: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 8 },
  pasteBox: { marginTop: 14, gap: 4, alignItems: 'flex-start' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 10 },
  warning: { fontFamily: fonts.sans, fontSize: 13, color: colors.accent, marginTop: 10 },
  noteBox: { marginTop: 20 },
  counter: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: -10 },
});
