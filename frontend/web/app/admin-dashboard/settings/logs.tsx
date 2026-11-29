import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, LogLevel, ServerLog } from '../../../src/lib/adminApi';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Settings → Server logs: recent backend activity, refreshed every
// 20 seconds. Each entry is two lines (level + time, then the message and
// what was called), tap to see the stack trace. Filter chips show counts.
// Gone: one cramped line per entry that cut the message off on phones.

const AUTO_REFRESH_MS = 20_000;
type Filter = 'all' | LogLevel;

const LEVEL: Record<LogLevel, { label: string; tone: 'bad' | 'warn' | 'muted' }> = {
  error: { label: 'Error', tone: 'bad' },
  warn: { label: 'Warning', tone: 'warn' },
  info: { label: 'Info', tone: 'muted' },
};

const timeOf = (iso: string) => new Date(iso).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export default function AdminServerLogs() {
  const [logs, setLogs] = useState<ServerLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { logs } = await adminApi.listLogs();
      setLogs(logs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load server logs.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, AUTO_REFRESH_MS);
      return () => clearInterval(t);
    }, [load]),
  );

  const all = logs ?? [];
  const count = (f: Filter) => (f === 'all' ? all.length : all.filter((l) => l.level === f).length);
  const visible = all.filter((l) => filter === 'all' || l.level === filter);
  const FILTERS: [Filter, string][] = [
    ['all', 'All'],
    ['error', 'Errors'],
    ['warn', 'Warnings'],
    ['info', 'Info'],
  ];

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Server logs</Text>
      <Text style={styles.subtitle}>The backend's recent activity. Updates every 20 seconds. Tap an entry with a stack trace to see it.</Text>

      <View style={styles.chips}>
        {FILTERS.map(([key, label]) => {
          const on = filter === key;
          const n = logs ? count(key) : 0;
          return (
            <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {label} <Text style={[styles.chipCount, key === 'error' && n > 0 && styles.red]}>{logs ? n : ''}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {logs === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>{filter === 'error' ? 'No errors. All good.' : 'Nothing logged yet.'}</Text>
      ) : (
        <View style={styles.list}>
          {visible.map((l, i) => {
            const lv = LEVEL[l.level];
            const isOpen = open === l.id;
            const call = [l.method, l.path].filter(Boolean).join(' ');
            return (
              <Pressable key={l.id} onPress={l.detail ? () => setOpen(isOpen ? null : l.id) : undefined} style={[styles.row, i < visible.length - 1 && styles.sep]}>
                <View style={styles.rowTop}>
                  <Text style={[styles.badge, lv.tone === 'bad' ? styles.badgeBad : lv.tone === 'warn' ? styles.badgeWarn : styles.badgeMuted]}>{lv.label}</Text>
                  <Text style={styles.time}>{timeOf(l.timestamp)}</Text>
                </View>
                <Text style={styles.message} numberOfLines={isOpen ? undefined : 3}>
                  {l.message}
                </Text>
                {(call || l.status != null || l.durationMs != null) && (
                  <Text style={styles.meta}>{[call, l.status != null ? `status ${l.status}` : null, l.durationMs != null ? `${l.durationMs} ms` : null].filter(Boolean).join(' · ')}</Text>
                )}
                {l.detail ? <Text style={styles.toggle}>{isOpen ? 'Hide stack trace' : 'Show stack trace'}</Text> : null}
                {isOpen && l.detail ? (
                  <View style={styles.detail}>
                    <Text style={styles.detailText} selectable>
                      {l.detail}
                    </Text>
                  </View>
                ) : null}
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
  red: { color: colors.danger, fontFamily: fonts.sansBold },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, marginBottom: 14, lineHeight: 18 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  chipCount: { fontFamily: fonts.sans, color: colors.textSoft },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { paddingVertical: 11, paddingHorizontal: 14, gap: 4 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11, paddingVertical: 2, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  badgeBad: { backgroundColor: colors.danger, color: '#fff' },
  badgeWarn: { backgroundColor: colors.accent, color: colors.accentText },
  badgeMuted: { backgroundColor: colors.surface2, color: colors.textSoft },
  time: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  message: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, lineHeight: 19 },
  meta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  toggle: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, marginTop: 2 },
  detail: { marginTop: 6, padding: 10, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  detailText: { fontFamily: 'monospace', fontSize: 11.5, color: colors.text, lineHeight: 16 },
});
