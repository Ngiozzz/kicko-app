import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminVenue, isDeletedVenue } from '../../../src/lib/adminApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Venues: every venue on Kicko. Search by venue, area or owner;
// filter chips with counts; venues waiting for review always come first.
// ?status=pending (from the Dashboard) opens "To review".
// Gone: the stat cards, the five-column table, the 📷 emoji badge.

type Filter = 'all' | 'pending' | 'verified' | 'suspended' | 'photos';

export default function AdminVenues() {
  const { status } = useLocalSearchParams<{ status?: string }>();
  const [venues, setVenues] = useState<AdminVenue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (status === 'pending' || status === 'verified' || status === 'suspended') setFilter(status);
  }, [status]);

  const load = useCallback(async () => {
    try {
      const { venues } = await adminApi.listVenues();
      setVenues(venues);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load venues.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = venues ?? [];
  const match = (v: AdminVenue, f: Filter) => (f === 'all' ? true : f === 'photos' ? !!v.photo_assist_requested_at && !isDeletedVenue(v) : v.status === f);
  const count = (f: Filter) => all.filter((v) => match(v, f)).length;
  const q = query.trim().toLowerCase();
  const order = { pending: 0, suspended: 1, verified: 2 } as const;
  const visible = all
    .filter((v) => match(v, filter))
    .filter((v) => !q || [v.name, v.location, v.owner?.name, v.owner?.email].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => Number(isDeletedVenue(a)) - Number(isDeletedVenue(b)) || order[a.status] - order[b.status] || b.created_at.localeCompare(a.created_at));

  const FILTERS: [Filter, string][] = [
    ['all', 'All'],
    ['pending', 'To review'],
    ['verified', 'Live'],
    ['suspended', 'Suspended'],
    ...(count('photos') > 0 ? ([['photos', 'Photo help']] as [Filter, string][]) : []),
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Venues</Text>
      {venues && <Text style={styles.subtitle}>Check each new venue is real and its details are right before players can book it.</Text>}

      <TextInput value={query} onChangeText={setQuery} placeholder="Search venue, area or owner" placeholderTextColor={colors.textSoft} style={styles.search} autoCapitalize="none" />

      <View style={styles.chips}>
        {FILTERS.map(([key, label]) => {
          const on = filter === key;
          const n = venues ? count(key) : 0;
          return (
            <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {label} <Text style={[styles.chipCount, key === 'pending' && n > 0 && styles.accent]}>{venues ? n : ''}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {venues === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>{q ? `No venue matches "${query.trim()}".` : filter === 'pending' ? 'Nothing to review. All caught up.' : 'No venues here.'}</Text>
      ) : (
        <View style={styles.list}>
          {visible.map((v, i) => (
            <Link key={v.id} href={`/admin-dashboard/venues/${v.id}` as any} asChild>
              <Pressable style={StyleSheet.flatten([styles.row, i < visible.length - 1 && styles.rowSep])}>
                <View style={styles.thumb}>
                  {v.photos[0] ? <Image source={{ uri: v.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={v.sport as Sport} size={20} />}
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {v.name}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    <Text style={styles.cap}>{v.sport}</Text> · {v.location}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {v.owner?.name ?? 'Unknown owner'}
                  </Text>
                </View>
                <View style={styles.badges}>
                  {v.status === 'pending' && <Text style={[styles.badge, styles.badgeWarn]}>To review</Text>}
                  {v.status === 'suspended' && <Text style={[styles.badge, styles.badgeBad]}>{isDeletedVenue(v) ? 'Deleted' : 'Suspended'}</Text>}
                  {v.photo_assist_requested_at && <Text style={[styles.badge, styles.badgeInfo]}>Photo help paid</Text>}
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  empty: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, paddingVertical: 20 },
  cap: { textTransform: 'capitalize' },
  accent: { color: colors.accent, fontFamily: fonts.sansBold },

  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, marginBottom: 14, lineHeight: 18 },
  search: { fontFamily: fonts.sans, fontSize: 14, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 16, marginBottom: 12 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  chipCount: { fontFamily: fonts.sans, color: colors.textSoft },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  badges: { alignItems: 'flex-end', gap: 4 },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  badgeWarn: { backgroundColor: colors.accent, color: colors.accentText },
  badgeBad: { backgroundColor: colors.danger, color: '#fff' },
  badgeInfo: { backgroundColor: colors.surface2, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },
});
