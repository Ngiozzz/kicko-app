import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminSession } from '../../../src/lib/adminApi';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Payments → Match sessions: shared games where players join and
// split the cost. One line on how many fill; filter chips; each game shows
// how full it got and where it ended up. Tapping a game shows its details
// and, for cancelled ones, why.
// Gone: the four stat cards, the table and the detail drawer.

const KTZ = 'Africa/Nairobi';
const whenOf = (iso: string) => new Date(iso).toLocaleString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

type Filter = 'all' | 'live' | 'funded' | 'cancelled';
const PHASE: Record<AdminSession['phase'], { label: string; tone: 'good' | 'warn' | 'bad' | 'muted' }> = {
  joining: { label: 'Players joining', tone: 'warn' },
  paying: { label: 'Collecting payments', tone: 'warn' },
  awaiting_decision: { label: 'Host must decide', tone: 'bad' },
  funded: { label: 'On, fully paid', tone: 'good' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};
const isLive = (s: AdminSession) => s.phase === 'joining' || s.phase === 'paying' || s.phase === 'awaiting_decision';

export default function AdminMatchSessions() {
  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { sessions } = await adminApi.listSessions();
      setSessions(sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load match sessions.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const all = [...(sessions ?? [])].sort((a, b) => b.start_at.localeCompare(a.start_at));
  const funded = all.filter((s) => s.phase === 'funded').length;
  const cancelled = all.filter((s) => s.phase === 'cancelled').length;
  const live = all.filter(isLive).length;
  // Only games that have finished deciding count towards the rate.
  const rate = funded + cancelled > 0 ? Math.round((funded / (funded + cancelled)) * 100) : null;
  const visible = all.filter((s) => filter === 'all' || (filter === 'live' ? isLive(s) : s.phase === filter));

  const FILTERS: [Filter, string, number][] = [
    ['all', 'All', all.length],
    ['live', 'In progress', live],
    ['funded', 'Went ahead', funded],
    ['cancelled', 'Cancelled', cancelled],
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Match sessions</Text>
      <Text style={styles.subtitle}>Shared games where players join and split the cost.</Text>

      {sessions && (
        <View style={styles.summary}>
          <Text style={styles.summaryBig}>{rate === null ? '—' : `${rate}%`}</Text>
          <Text style={styles.summaryText}>
            {rate === null ? 'No game has finished yet.' : `of finished games went ahead (${funded} of ${funded + cancelled}).`}
            {live > 0 ? ` ${live} still in progress.` : ''}
          </Text>
        </View>
      )}

      <View style={styles.chips}>
        {FILTERS.map(([key, label, n]) => {
          const on = filter === key;
          return (
            <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {label} <Text style={styles.chipCount}>{sessions ? n : ''}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {sessions === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>No match sessions here.</Text>
      ) : (
        <View style={styles.list}>
          {visible.map((s, i) => {
            const ph = PHASE[s.phase];
            const pct = s.capacity > 0 ? Math.min(100, Math.round((s.filled / s.capacity) * 100)) : 0;
            const isOpen = open === s.id;
            return (
              <Pressable key={s.id} onPress={() => setOpen(isOpen ? null : s.id)} style={[styles.row, i < visible.length - 1 && styles.rowSep]}>
                <View style={styles.rowTop}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {s.venue?.name ?? 'Venue'}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {whenOf(s.start_at)} · hosted by {s.organizer?.name ?? 'someone'}
                    </Text>
                  </View>
                  <Text style={[styles.pill, ph.tone === 'good' ? styles.pillGood : ph.tone === 'warn' ? styles.pillWarn : ph.tone === 'bad' ? styles.pillBad : styles.pillMuted]}>{ph.label}</Text>
                </View>
                <View style={styles.fill}>
                  <View style={styles.track}>
                    <View style={[styles.bar, { width: `${pct}%` }, s.phase === 'cancelled' && styles.barOff]} />
                  </View>
                  <Text style={styles.fillText}>
                    {s.filled} of {s.capacity}
                  </Text>
                </View>
                {isOpen && (
                  <View style={styles.detail}>
                    {s.phase === 'cancelled' && (
                      <Text style={styles.reason}>
                        <Text style={styles.reasonLabel}>Why it was cancelled: </Text>
                        {s.cancellation_reason ?? 'No reason recorded.'}
                      </Text>
                    )}
                    <Text style={styles.rowSub}>Created {whenOf(s.created_at)}</Text>
                    <Text style={[styles.rowSub, styles.mono]} selectable>
                      {s.id}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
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
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2, marginBottom: 14 },

  summary: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 14 },
  summaryBig: { fontFamily: fonts.serif, fontSize: 30, color: colors.text },
  summaryText: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  chipCount: { fontFamily: fonts.sans, color: colors.textSoft },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  mono: { fontSize: 11.5 },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  pillGood: { backgroundColor: colors.accentSoft, color: colors.text },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },
  pillMuted: { backgroundColor: colors.surface2, color: colors.textSoft },
  fill: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  barOff: { backgroundColor: colors.textSoft },
  fillText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft, minWidth: 56, textAlign: 'right' },
  detail: { paddingTop: 8, borderTopWidth: 1, borderColor: colors.border, gap: 4 },
  reason: { fontFamily: fonts.sans, fontSize: 13, color: colors.text, lineHeight: 19 },
  reasonLabel: { fontFamily: fonts.sansSemiBold },
});
