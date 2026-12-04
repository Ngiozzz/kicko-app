import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { Field } from './ui';
import { newPlacesSession, PickedPlace, placesApi, PlaceSuggestion } from '../lib/placesApi';

// A text box that suggests real places from Google as you type (through our
// backend). Waits for 3 letters and a pause in typing before asking, so a
// search is a handful of requests. If place search is unavailable (daily cap
// reached, Google down) it quietly stays a plain text box: onText still
// gets everything typed.

const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;

export function PlaceSearch({
  label,
  placeholder,
  kind = 'venue',
  value,
  onText,
  onPick,
  hint,
  autoFocus,
}: {
  label: string;
  placeholder?: string;
  kind?: 'venue' | 'area';
  value: string;
  onText: (text: string) => void;
  onPick: (place: PickedPlace) => void;
  hint?: string;
  autoFocus?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const session = useRef(newPlacesSession());
  // Set right after a pick, so the picked name filling the box doesn't start a new search.
  const justPicked = useRef(false);

  useEffect(() => {
    if (unavailable) return;
    if (justPicked.current) {
      justPicked.current = false;
      return;
    }
    const q = value.trim();
    if (q.length < MIN_CHARS) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      setSearching(true);
      placesApi
        .autocomplete(q, session.current, kind)
        .then(({ suggestions }) => !cancelled && setSuggestions(suggestions))
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setUnavailable(true);
        })
        .finally(() => !cancelled && setSearching(false));
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [value, kind, unavailable]);

  async function pick(s: PlaceSuggestion) {
    setPicking(true);
    try {
      const { place } = await placesApi.details(s.place_id, session.current);
      justPicked.current = true;
      setSuggestions([]);
      onText(s.name);
      onPick({ ...place, name: s.name });
    } catch {
      setUnavailable(true);
      setSuggestions([]);
    } finally {
      // The search is over: the next one is a new session.
      session.current = newPlacesSession();
      setPicking(false);
    }
  }

  return (
    <View>
      <Field label={label} placeholder={placeholder} value={value} onChangeText={onText} autoFocus={autoFocus} />
      {suggestions.length > 0 && (
        <View style={styles.list} accessibilityRole="list">
          {suggestions.map((s) => (
            <Pressable
              key={s.place_id}
              onPress={() => pick(s)}
              disabled={picking}
              style={({ hovered }: any) => [styles.item, hovered && styles.itemHovered]}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}, ${s.secondary}`}
            >
              <Text style={styles.itemName} numberOfLines={1}>
                {s.name}
              </Text>
              {s.secondary ? (
                <Text style={styles.itemSub} numberOfLines={1}>
                  {s.secondary}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Text style={styles.credit}>Places from Google</Text>
        </View>
      )}
      {(searching || picking) && suggestions.length === 0 ? <Text style={styles.note}>{picking ? 'Finding it on the map…' : 'Searching…'}</Text> : null}
      {unavailable ? <Text style={styles.note}>Place search isn’t available right now. Just type it in.</Text> : hint && suggestions.length === 0 && !searching ? <Text style={styles.note}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: -8, marginBottom: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, overflow: 'hidden' },
  item: { paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: colors.border, cursor: 'pointer' } as any,
  itemHovered: { backgroundColor: colors.surface2 },
  itemName: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  itemSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  credit: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSoft, textAlign: 'right', paddingVertical: 6, paddingHorizontal: 12 },
  note: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: -8, marginBottom: 14 },
});
