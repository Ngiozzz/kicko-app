import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminUser, AdminUserActivity } from '../../../src/lib/adminApi';
import { RoleAvatar, ROLE_LABEL, ROLE_STYLE, isPendingAdmin } from '../../../src/components/admin/RoleAvatar';
import { useBreadcrumb } from '../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Users → one person. Who they are, how to reach them, what they
// do on Kicko (player: bookings and spend; owner: venues; manager: who they
// work for), then the actions (approve, suspend, delete) behind a confirm.
// Replaces the slide-in detail drawer.

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const dateOf = (iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, ...opts });

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

function bookingLabel(b: { status: string; payment_status: string }): string {
  if (b.status === 'cancelled') return 'Cancelled';
  if (b.status === 'completed') return 'Played';
  if (b.payment_status === 'paid') return 'Paid';
  return 'Not paid';
}

type Panel = null | 'suspend' | 'delete' | 'approve';

export default function AdminUserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [activity, setActivity] = useState<AdminUserActivity | null>(null);
  const [self, setSelf] = useState<{ id: string; role: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.getUser(id);
      setUser(res.user);
      setActivity(res.activity);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this person.');
    }
  }, [id]);

  useEffect(() => {
    apiFetch<{ user: { id: string; role: string } }>('/api/account/me')
      .then(({ user }) => setSelf(user))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(user ? [{ label: 'Dashboard', href: '/admin-dashboard' }, { label: 'Users', href: '/admin-dashboard/users' }, { label: user.name || 'Person' }] : null);

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!user) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const first = (user.name || 'They').trim().split(/\s+/)[0];
  const isSelf = user.id === self?.id;
  const pending = isPendingAdmin(user);
  const canApprove = self?.role === 'ceo' && pending;
  // Only a CEO can suspend another CEO (the server checks this too).
  const canManage = !isSelf && (user.role !== 'ceo' || self?.role === 'ceo');
  const canDelete = user.role === 'admin' && !isSelf;
  const tone = ROLE_STYLE[user.role];
  // Managers sign in with a placeholder address; don't show or mail it.
  const email = user.email && !user.email.endsWith('.kicko.internal') ? user.email : null;

  function open(p: Panel) {
    setError(null);
    setNotice(null);
    setPanel(panel === p ? null : p);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const toggleSuspend = () =>
    run(async () => {
      const { user: u } = await adminApi.setUserSuspended(user.id, !user.suspended);
      setUser(u);
      setPanel(null);
      setNotice(u.suspended ? `${first} is suspended and can't sign in.` : `${first} can sign in again.`);
    });
  const approve = () =>
    run(async () => {
      const { user: u } = await adminApi.approveAdmin(user.id);
      setUser(u);
      setPanel(null);
      setNotice(`${first} can now use the admin dashboard.`);
    });
  const remove = () =>
    run(async () => {
      await adminApi.deleteAdmin(user.id);
      router.replace('/admin-dashboard/users');
    });

  return (
    <View style={styles.page}>
      <View style={styles.hero}>
        <RoleAvatar user={user} size={64} />
        <View style={styles.heroText}>
          <View style={styles.badges}>
            <Text style={[styles.roleBadge, { backgroundColor: tone.bg, color: tone.color }]}>{ROLE_LABEL[user.role]}</Text>
            {user.suspended && <Text style={[styles.badge, styles.badgeBad]}>Suspended</Text>}
            {pending && <Text style={[styles.badge, styles.badgeWarn]}>Needs sign-off</Text>}
          </View>
          <Text style={styles.name}>
            {user.name || 'Unnamed'}
            {isSelf && <Text style={styles.you}> (you)</Text>}
          </Text>
          <Text style={styles.joined}>Joined {dateOf(user.created_at, { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
        </View>
      </View>

      {notice && <Text style={styles.notice}>{notice}</Text>}

      {(user.phone || email) && (
        <View style={styles.contact}>
          {user.phone && (
            <Pressable onPress={() => Linking.openURL(`tel:${user.phone}`)} style={styles.contactBtn}>
              <Text style={styles.contactText}>Call</Text>
            </Pressable>
          )}
          {user.phone && (
            <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(user.phone!)}`)} style={styles.contactBtn}>
              <Text style={styles.contactText}>WhatsApp</Text>
            </Pressable>
          )}
          {email && (
            <Pressable onPress={() => Linking.openURL(`mailto:${email}`)} style={styles.contactBtn}>
              <Text style={styles.contactText}>Email</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.kv}>
          <Text style={styles.k}>Email</Text>
          <Text style={styles.v} numberOfLines={1}>
            {email ?? 'None'}
          </Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Phone</Text>
          <Text style={styles.v}>{user.phone || 'None'}</Text>
        </View>
        {user.role === 'player' && (user.sport || user.position) && (
          <View style={styles.kv}>
            <Text style={styles.k}>Plays</Text>
            <Text style={[styles.v, styles.cap]}>{[user.sport, user.position].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
        <View style={[styles.kv, styles.kvLast]}>
          <Text style={styles.k}>User ID</Text>
          <Text style={[styles.v, styles.mono]} numberOfLines={1} selectable>
            {user.id}
          </Text>
        </View>
      </View>

      {/* What they do on Kicko */}
      {activity && user.role === 'player' && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Playing</Text>
          <View style={styles.facts}>
            <View style={styles.fact}>
              <Text style={styles.factValue}>{activity.totalBookings ?? 0}</Text>
              <Text style={styles.factLabel}>bookings</Text>
            </View>
            <View style={[styles.fact, styles.factMid]}>
              <Text style={styles.factValue}>{kes(activity.totalSpent ?? 0)}</Text>
              <Text style={styles.factLabel}>spent</Text>
            </View>
            <View style={styles.fact}>
              <Text style={styles.factValue}>{activity.sessionsOrganized ?? 0}</Text>
              <Text style={styles.factLabel}>games organised</Text>
            </View>
          </View>
          {(activity.recentBookings ?? []).length === 0 ? (
            <Text style={styles.empty}>No bookings yet.</Text>
          ) : (
            <View style={styles.list}>
              {(activity.recentBookings ?? []).map((b, i, arr) => (
                <View key={b.id} style={[styles.row, i < arr.length - 1 && styles.rowSep]}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {b.venue?.name ?? 'Venue'}
                    </Text>
                    <Text style={styles.rowSub}>
                      {dateOf(b.start_at, { weekday: 'short', day: 'numeric', month: 'short' })}
                      {b.booking_type === 'session' ? ' · Match session' : b.booking_type === 'split' ? ' · Split' : ''}
                    </Text>
                  </View>
                  <View style={styles.rowSide}>
                    <Text style={styles.amount}>{kes(b.total_amount)}</Text>
                    <Text style={styles.rowSub}>{bookingLabel(b)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {activity && user.role === 'owner' && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Venues ({(activity.venues ?? []).length})</Text>
          {(activity.venues ?? []).length === 0 ? (
            <Text style={styles.empty}>No venues listed yet.</Text>
          ) : (
            <View style={styles.list}>
              {(activity.venues ?? []).map((v, i, arr) => (
                <Link key={v.id} href={`/admin-dashboard/venues/${v.id}` as any} asChild>
                  <Pressable style={StyleSheet.flatten([styles.row, i < arr.length - 1 && styles.rowSep])}>
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {v.name}
                      </Text>
                      <Text style={[styles.rowSub, styles.cap]}>
                        {v.sport} · {v.location}
                      </Text>
                    </View>
                    {v.status !== 'verified' && <Text style={[styles.badge, v.status === 'suspended' ? styles.badgeBad : styles.badgeWarn]}>{v.status === 'suspended' ? 'Suspended' : 'To review'}</Text>}
                    <Text style={styles.chev}>›</Text>
                  </Pressable>
                </Link>
              ))}
            </View>
          )}
        </View>
      )}

      {activity && user.role === 'manager' && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Works for</Text>
          {activity.managedBy ? (
            <Link href={`/admin-dashboard/users/${activity.managedBy.id}` as any} asChild>
              <Pressable style={StyleSheet.flatten([styles.list, styles.row])}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{activity.managedBy.name}</Text>
                  <Text style={styles.rowSub}>Owner · {activity.managedBy.email}</Text>
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            </Link>
          ) : (
            <Text style={styles.empty}>No owner on file.</Text>
          )}
        </View>
      )}

      {/* Actions */}
      {canManage && (
        <View style={styles.section}>
          <Text style={styles.secTitle}>Manage</Text>
          {error && panel === null && <Text style={styles.error}>{error}</Text>}
          <View style={styles.list}>
            {canApprove && (
              <>
                <Pressable onPress={() => open('approve')} style={[styles.action, styles.rowSep]}>
                  <View style={styles.rowMain}>
                    <Text style={styles.actionTitle}>Approve admin</Text>
                    <Text style={styles.rowSub}>Let {first} use the admin dashboard</Text>
                  </View>
                  <Text style={styles.chev}>{panel === 'approve' ? '⌃' : '›'}</Text>
                </Pressable>
                {panel === 'approve' && (
                  <View style={[styles.panel, styles.rowSep]}>
                    <Text style={styles.panelText}>{first} will see every venue, account and payment on Kicko.</Text>
                    {error && <Text style={styles.error}>{error}</Text>}
                    <View style={styles.panelActions}>
                      <Pressable onPress={approve} disabled={busy} style={[styles.primary, busy && styles.disabled]}>
                        <Text style={styles.primaryText}>{busy ? '…' : 'Approve'}</Text>
                      </Pressable>
                      <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                        <Text style={styles.ghostText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </>
            )}

            <Pressable onPress={() => open('suspend')} style={[styles.action, canDelete && styles.rowSep]}>
              <View style={styles.rowMain}>
                <Text style={styles.actionTitle}>{user.suspended ? 'Unsuspend' : 'Suspend'}</Text>
                <Text style={styles.rowSub}>{user.suspended ? `Let ${first} sign in again` : `Stop ${first} signing in. Nothing is deleted.`}</Text>
              </View>
              <Text style={styles.chev}>{panel === 'suspend' ? '⌃' : '›'}</Text>
            </Pressable>
            {panel === 'suspend' && (
              <View style={[styles.panel, canDelete && styles.rowSep]}>
                <Text style={styles.panelText}>
                  {user.suspended
                    ? `${first} will be able to sign in again.`
                    : `${first} won't be able to sign in until you unsuspend them.${user.role === 'owner' ? ' Their venues stay listed.' : ''}`}
                </Text>
                {error && <Text style={styles.error}>{error}</Text>}
                <View style={styles.panelActions}>
                  <Pressable onPress={toggleSuspend} disabled={busy} style={[user.suspended ? styles.primary : styles.danger, busy && styles.disabled]}>
                    <Text style={user.suspended ? styles.primaryText : styles.dangerText}>{busy ? '…' : user.suspended ? 'Unsuspend' : 'Suspend'}</Text>
                  </Pressable>
                  <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                    <Text style={styles.ghostText}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {canDelete && (
              <>
                <Pressable onPress={() => open('delete')} style={styles.action}>
                  <View style={styles.rowMain}>
                    <Text style={[styles.actionTitle, styles.red]}>Delete admin account</Text>
                    <Text style={styles.rowSub}>Removes {first}'s account for good</Text>
                  </View>
                  <Text style={styles.chev}>{panel === 'delete' ? '⌃' : '›'}</Text>
                </Pressable>
                {panel === 'delete' && (
                  <View style={[styles.panel, styles.panelTop]}>
                    <Text style={styles.panelText}>Delete {user.name}'s admin account? This can't be undone. To stop them for a while, suspend them instead.</Text>
                    {error && <Text style={styles.error}>{error}</Text>}
                    <View style={styles.panelActions}>
                      <Pressable onPress={remove} disabled={busy} style={[styles.danger, busy && styles.disabled]}>
                        <Text style={styles.dangerText}>{busy ? 'Deleting…' : 'Yes, delete'}</Text>
                      </Pressable>
                      <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                        <Text style={styles.ghostText}>Keep</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  notice: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, backgroundColor: colors.accentSoft, padding: 12, borderRadius: radius.md, overflow: 'hidden', marginBottom: 14 },
  empty: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  cap: { textTransform: 'capitalize' },
  red: { color: colors.danger },

  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  heroText: { flex: 1, minWidth: 0 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  roleBadge: { fontFamily: fonts.sansBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  badgeBad: { backgroundColor: colors.danger, color: '#fff' },
  badgeWarn: { backgroundColor: colors.accent, color: colors.accentText },
  name: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  you: { fontFamily: fonts.sans, fontSize: 15, color: colors.textSoft },
  joined: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },

  contact: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  contactBtn: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  contactText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  mono: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft },

  section: { marginTop: 26, gap: 10 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  facts: { flexDirection: 'row', paddingVertical: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  fact: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  factMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  factValue: { fontFamily: fonts.sansBold, fontSize: 15.5, color: colors.text },
  factLabel: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft, marginTop: 1, textAlign: 'center' },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  rowSide: { alignItems: 'flex-end' },
  amount: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },

  action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  actionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  panel: { padding: 14, backgroundColor: colors.bg },
  panelTop: { borderTopWidth: 1, borderColor: colors.border },
  panelText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19, marginBottom: 12 },
  panelActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  danger: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  dangerText: { fontFamily: fonts.sansBold, fontSize: 14, color: '#fff' },
  ghost: { paddingVertical: 11, paddingHorizontal: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  disabled: { opacity: 0.6 },
});
