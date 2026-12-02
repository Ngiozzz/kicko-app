import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminStats, AdminVenue, PaymentsOverview } from '../../src/lib/adminApi';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import { formatKenyaDate, kenyaToday } from '../../src/lib/slots';
import { KickoLoader } from '../../src/components/KickoLoader';
import { LinkButton } from '../../src/components/ui';

// Admin Dashboard, built around "does anything need me, and how is Kicko doing?":
//   1. Hi + date
//   2. Needs you: venues to review, admins to approve, stuck payouts/refunds,
//      server errors in the last hour (only what's > 0; "All clear" if none)
//   3. Money: collected from players, paid to owners, refunded
//   4. People & venues at a glance
//   5. Newest venues
//   6. Where people sign in (phone vs desktop)
// Gone: the five stat cards and the three count tables down the side.

const ONE_HOUR_MS = 60 * 60 * 1000;
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

type Todo = { key: string; label: string; sub: string; href: string; tone: 'warn' | 'bad' };

export default function AdminDashboard() {
  const [name, setName] = useState<string | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [money, setMoney] = useState<PaymentsOverview | null>(null);
  const [venues, setVenues] = useState<AdminVenue[]>([]);
  const [errors, setErrors] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStats(await adminApi.stats());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the dashboard.');
    }
    // The rest fill in as they arrive; one failing doesn't blank the page.
    adminApi.paymentsOverview().then(setMoney).catch(() => {});
    adminApi
      .listVenues()
      .then(({ venues }) => setVenues(venues))
      .catch(() => {});
    adminApi
      .listLogs('error')
      .then(({ logs }) => setErrors(logs.filter((l) => new Date(l.timestamp).getTime() >= Date.now() - ONE_HOUR_MS).length))
      .catch(() => {});
    apiFetch<{ user: { name: string | null } }>('/api/account/me')
      .then(({ user }) => setName(user.name))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const first = name?.trim().split(/\s+/)[0];

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!stats) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const todos: Todo[] = [];
  if (stats.venuesByStatus.pending > 0)
    todos.push({ key: 'venues', label: `${stats.venuesByStatus.pending} ${stats.venuesByStatus.pending === 1 ? 'venue' : 'venues'} to review`, sub: "Players can't book them until they're approved", href: '/admin-dashboard/venues?status=pending', tone: 'warn' });
  if (stats.pendingAdminApprovals > 0)
    todos.push({ key: 'admins', label: `${stats.pendingAdminApprovals} ${stats.pendingAdminApprovals === 1 ? 'admin' : 'admins'} waiting for sign-off`, sub: 'A CEO needs to approve new admins', href: '/admin-dashboard/users', tone: 'warn' });
  if (money && money.needsAttention > 0)
    todos.push({ key: 'money', label: `${money.needsAttention} ${money.needsAttention === 1 ? 'payment needs' : 'payments need'} a look`, sub: 'Payouts on hold or failed, or refunds waiting', href: '/admin-dashboard/payments', tone: 'bad' });
  if (errors && errors > 0)
    todos.push({ key: 'errors', label: `${errors} server ${errors === 1 ? 'error' : 'errors'} in the last hour`, sub: 'Something went wrong for a user', href: '/admin-dashboard/settings/logs', tone: 'bad' });

  const roles: { label: string; n: number }[] = [
    { label: 'Players', n: stats.usersByRole.player },
    { label: 'Owners', n: stats.usersByRole.owner },
    { label: 'Managers', n: stats.usersByRole.manager },
    { label: 'Admins', n: stats.usersByRole.admin + stats.usersByRole.ceo },
  ];
  const d = stats.deviceBreakdown;
  const devices = [
    { label: 'Phone', n: d.mobile },
    { label: 'Desktop', n: d.desktop },
    { label: 'Tablet', n: d.tablet },
    { label: 'Other', n: d.other },
  ].filter((x) => x.n > 0);
  const deviceTotal = devices.reduce((s, x) => s + x.n, 0);
  const newest = [...venues].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, 5);

  return (
    <View style={styles.page}>
      <Text style={styles.hello}>{first ? `Hi ${first}` : 'Hi there'}</Text>
      <Text style={styles.date}>{formatKenyaDate(kenyaToday(), { weekday: 'long', day: 'numeric', month: 'long' })}</Text>

      {/* Needs you */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Needs you</Text>
        {todos.length === 0 ? (
          <View style={[styles.card, styles.clear]}>
            <Text style={styles.clearTitle}>All clear</Text>
            <Text style={styles.sub}>No venues to review, nothing stuck in payments{errors === 0 ? ', no server errors in the last hour' : ''}.</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {todos.map((t, i) => (
              <Link key={t.key} href={t.href as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.row, i < todos.length - 1 && styles.rowSep])}>
                  <View style={[styles.dot, t.tone === 'bad' ? styles.dotBad : styles.dotWarn]} />
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle}>{t.label}</Text>
                    <Text style={styles.sub}>{t.sub}</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            ))}
          </View>
        )}
      </View>

      {/* Money */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Money</Text>
          <LinkButton href="/admin-dashboard/payments" label="Payments" style={{ alignSelf: 'center' }} />
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Collected from players, all time</Text>
          <Text style={styles.big}>{money ? kes(money.totalCollected) : '—'}</Text>
          <View style={styles.split}>
            <View style={styles.cell}>
              <Text style={styles.label}>Paid to owners</Text>
              <Text style={styles.mid}>{money ? kes(money.paidOut) : '—'}</Text>
            </View>
            <View style={[styles.cell, styles.cellRight]}>
              <Text style={styles.label}>Refunded</Text>
              <Text style={styles.mid}>{money ? kes(money.refunded) : '—'}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* People & venues */}
      <View style={styles.section}>
        <View style={styles.pair}>
          <Link href="/admin-dashboard/users" asChild>
            <Pressable style={styles.tile}>
              <Text style={styles.label}>People</Text>
              <Text style={styles.tileBig}>{stats.totalUsers}</Text>
              {roles.map((r) => (
                <View key={r.label} style={styles.tileRow}>
                  <Text style={styles.tileK}>{r.label}</Text>
                  <Text style={styles.tileV}>{r.n}</Text>
                </View>
              ))}
            </Pressable>
          </Link>
          <Link href="/admin-dashboard/venues" asChild>
            <Pressable style={styles.tile}>
              <Text style={styles.label}>Venues</Text>
              <Text style={styles.tileBig}>{stats.totalVenues}</Text>
              <View style={styles.tileRow}>
                <Text style={styles.tileK}>Live</Text>
                <Text style={styles.tileV}>{stats.venuesByStatus.verified}</Text>
              </View>
              <View style={styles.tileRow}>
                <Text style={styles.tileK}>To review</Text>
                <Text style={[styles.tileV, stats.venuesByStatus.pending > 0 && styles.accent]}>{stats.venuesByStatus.pending}</Text>
              </View>
              <View style={styles.tileRow}>
                <Text style={styles.tileK}>Suspended</Text>
                <Text style={[styles.tileV, stats.venuesByStatus.suspended > 0 && styles.danger]}>{stats.venuesByStatus.suspended}</Text>
              </View>
            </Pressable>
          </Link>
        </View>
      </View>

      {/* Newest venues */}
      {newest.length > 0 && (
        <View style={styles.section}>
          <View style={styles.secHead}>
            <Text style={styles.secTitle}>Newest venues</Text>
            <LinkButton href="/admin-dashboard/venues" label="All venues" style={{ alignSelf: 'center' }} />
          </View>
          <View style={styles.list}>
            {newest.map((v, i) => (
              <Link key={v.id} href={`/admin-dashboard/venues/${v.id}` as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.row, i < newest.length - 1 && styles.rowSep])}>
                  <View style={styles.thumb}>
                    {v.photos[0] ? <Image source={{ uri: v.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={v.sport as Sport} size={18} />}
                  </View>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {v.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {v.owner?.name ?? 'Unknown owner'} · {v.location}
                    </Text>
                  </View>
                  {v.status !== 'verified' && <Text style={[styles.pill, v.status === 'suspended' ? styles.pillBad : styles.pillWarn]}>{v.status === 'suspended' ? 'Suspended' : 'To review'}</Text>}
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      )}

      {/* Devices */}
      {deviceTotal > 0 && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Where people sign in</Text>
          <Text style={styles.sub}>Sign-ins and sign-ups by device, all time ({deviceTotal}).</Text>
          <View style={[styles.card, styles.devices]}>
            {devices.map((x) => {
              const pct = Math.round((x.n / deviceTotal) * 100);
              return (
                <View key={x.label} style={styles.device}>
                  <View style={styles.deviceHead}>
                    <Text style={styles.tileK}>{x.label}</Text>
                    <Text style={styles.tileV}>
                      {pct}% <Text style={styles.sub}>({x.n})</Text>
                    </Text>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.bar, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.danger },
  hello: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  date: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },

  section: { marginTop: 26, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  seeAll: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  accent: { color: colors.accent },
  danger: { color: colors.danger },

  card: { padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  clear: { borderStyle: 'dashed', gap: 2 },
  clearTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotWarn: { backgroundColor: colors.accent },
  dotBad: { backgroundColor: colors.danger },
  thumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillWarn: { backgroundColor: colors.accent, color: colors.accentText },
  pillBad: { backgroundColor: colors.danger, color: '#fff' },

  big: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.text, marginTop: 2 },
  split: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
  cell: { flex: 1 },
  cellRight: { paddingLeft: 14, borderLeftWidth: 1, borderColor: colors.border },
  mid: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, marginTop: 2 },

  pair: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, minWidth: 0, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tileBig: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text, marginBottom: 6 },
  tileRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  tileK: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  tileV: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },

  devices: { gap: 12 },
  device: { gap: 5 },
  deviceHead: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surface2, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
