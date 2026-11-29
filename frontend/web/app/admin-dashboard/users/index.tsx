import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { apiFetch, colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminUser } from '../../../src/lib/adminApi';
import { makeTempPassword } from '../../../src/lib/managersApi';
import { RoleAvatar, ROLE_LABEL, ROLE_STYLE, isPendingAdmin } from '../../../src/components/admin/RoleAvatar';
import { Drawer } from '../../../src/components/owner/Drawer';
import { Field } from '../../../src/components/ui';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Admin → Users: every account. Search by name, email or phone; filter by
// role (with counts); admins waiting for a CEO's sign-off flagged on top.
// Each row opens the person's profile (users/[id]), where suspend, approve
// and delete live behind a confirm.
// Gone: the seven stat cards, the Grid/Table switch, and Suspend/Delete
// buttons on every card (too easy to hit by accident on a phone).

type Filter = 'all' | 'player' | 'owner' | 'manager' | 'admin';
const PAGE = 30;

function AddAdminDrawer({ visible, onClose, onCreated, canCreateCeo }: { visible: boolean; onClose: () => void; onCreated: (u: AdminUser) => void; canCreateCeo: boolean }) {
  const [role, setRole] = useState<'admin' | 'ceo'>('admin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (visible !== wasOpen) {
    setWasOpen(visible);
    if (visible) setPassword(makeTempPassword());
  }

  function close() {
    setRole('admin');
    setName('');
    setEmail('');
    setPhone('');
    setError(null);
    setCreated(null);
    onClose();
  }

  async function submit() {
    const miss = [!name.trim() && 'their name', !email.trim() && 'their email', password.length < 8 && 'a password of at least 8 characters'].filter(Boolean);
    if (miss.length) return setError(`Add ${miss.join(', ')}.`);
    setSaving(true);
    setError(null);
    try {
      const { user } = await adminApi.createAdmin({ name: name.trim(), email: email.trim(), password, phone: phone.trim() || undefined, role });
      onCreated(user);
      setCreated({ name: user.name, email: user.email, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create this account.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer visible={visible} onClose={close} title={created ? 'Account created' : role === 'ceo' ? 'Add a CEO' : 'Add an admin'}>
      {created ? (
        <View style={styles.created}>
          <Text style={styles.createdText}>
            Send {created.name.split(/\s+/)[0]} these details. They sign in at kicko-app.co.ke/admin and can change the password under Settings → Profile.
            {!canCreateCeo ? ' A CEO has to approve the account before it works.' : ''}
          </Text>
          <View style={styles.kvBox}>
            <View style={styles.kv}>
              <Text style={styles.k}>Email</Text>
              <Text style={styles.v} selectable>
                {created.email}
              </Text>
            </View>
            <View style={[styles.kv, styles.kvLast]}>
              <Text style={styles.k}>Password</Text>
              <Text style={[styles.v, styles.mono]} selectable>
                {created.password}
              </Text>
            </View>
          </View>
          <Pressable onPress={close} style={styles.primary}>
            <Text style={styles.primaryText}>Done</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={styles.intro}>They'll see every venue, account and payment on Kicko. Only add people you'd trust with that.</Text>
          {canCreateCeo && (
            <View style={styles.segment}>
              {(['admin', 'ceo'] as const).map((r) => (
                <Pressable key={r} onPress={() => setRole(r)} style={[styles.segBtn, role === r && styles.segBtnOn]}>
                  <Text style={[styles.segText, role === r && styles.segTextOn]}>{r === 'ceo' ? 'CEO' : 'Admin'}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Field label="Full name" placeholder="Jane Wanjiru" value={name} onChangeText={setName} />
          <Field label="Email" placeholder="jane@kicko-app.co.ke" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
          <Field label="Phone (optional)" placeholder="0712 345 678" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <Field
            label="Temporary password"
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            accessory={
              <Pressable onPress={() => setPassword(makeTempPassword())}>
                <Text style={styles.accessory}>New one</Text>
              </Pressable>
            }
          />
          {!canCreateCeo && <Text style={styles.hint}>A CEO has to approve new admins before they can use the dashboard.</Text>}
          {error && <Text style={styles.error}>{error}</Text>}
          <Pressable onPress={submit} disabled={saving} style={[styles.primary, saving && styles.disabled]}>
            <Text style={styles.primaryText}>{saving ? 'Creating…' : `Create ${role === 'ceo' ? 'CEO' : 'admin'} account`}</Text>
          </Pressable>
        </>
      )}
    </Drawer>
  );
}

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [self, setSelf] = useState<{ id: string; role: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const { users } = await adminApi.listUsers();
      setUsers(users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users.');
    }
  }, []);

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

  const all = users ?? [];
  const count = (f: Filter) => (f === 'all' ? all.length : f === 'admin' ? all.filter((u) => u.role === 'admin' || u.role === 'ceo').length : all.filter((u) => u.role === f).length);
  const pending = all.filter(isPendingAdmin);
  const q = query.trim().toLowerCase();
  const visible = all
    .filter((u) => filter === 'all' || (filter === 'admin' ? u.role === 'admin' || u.role === 'ceo' : u.role === filter))
    .filter((u) => !q || [u.name, u.email, u.phone].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const FILTERS: [Filter, string][] = [
    ['all', 'Everyone'],
    ['player', 'Players'],
    ['owner', 'Owners'],
    ['manager', 'Managers'],
    ['admin', 'Admins'],
  ];

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title}>Users</Text>
          {users && <Text style={styles.subtitle}>{all.length} accounts on Kicko</Text>}
        </View>
        <Pressable onPress={() => setAdding(true)} style={styles.addBtn}>
          <Text style={styles.addBtnText}>+ Add admin</Text>
        </Pressable>
      </View>

      <TextInput
        value={query}
        onChangeText={(v) => {
          setQuery(v);
          setShown(PAGE);
        }}
        placeholder="Search name, email or phone"
        placeholderTextColor={colors.textSoft}
        style={styles.search}
        autoCapitalize="none"
      />

      <View style={styles.chips}>
        {FILTERS.map(([key, label]) => {
          const on = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => {
                setFilter(key);
                setShown(PAGE);
              }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {label} <Text style={styles.chipCount}>{users ? count(key) : ''}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>

      {pending.length > 0 && (
        <View style={styles.pending}>
          <Text style={styles.pendingTitle}>
            {pending.length} {pending.length === 1 ? 'admin is' : 'admins are'} waiting for a CEO's sign-off
          </Text>
          {pending.map((u) => (
            <Link key={u.id} href={`/admin-dashboard/users/${u.id}` as any} style={styles.pendingLink}>
              {u.name} ›
            </Link>
          ))}
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {users === null && !error ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>{q ? `Nobody matches "${query.trim()}".` : 'Nobody here yet.'}</Text>
      ) : (
        <View style={styles.list}>
          {visible.slice(0, shown).map((u, i, arr) => {
            const tone = ROLE_STYLE[u.role];
            return (
              <Link key={u.id} href={`/admin-dashboard/users/${u.id}` as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.row, i < arr.length - 1 && styles.rowSep, u.suspended && styles.rowOff])}>
                  <RoleAvatar user={u} size={40} />
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {u.name || 'Unnamed'}
                      {u.id === self?.id && <Text style={styles.you}> · You</Text>}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      <Text style={{ color: tone.color }}>{ROLE_LABEL[u.role]}</Text> · {u.email || u.phone || 'No contact'}
                    </Text>
                  </View>
                  {u.suspended ? <Text style={[styles.badge, styles.badgeBad]}>Suspended</Text> : isPendingAdmin(u) ? <Text style={[styles.badge, styles.badgeWarn]}>Needs sign-off</Text> : null}
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            );
          })}
        </View>
      )}
      {visible.length > shown && (
        <Pressable onPress={() => setShown((s) => s + PAGE)} style={styles.more}>
          <Text style={styles.moreText}>Show more ({visible.length - shown} left)</Text>
        </Pressable>
      )}

      <AddAdminDrawer visible={adding} onClose={() => setAdding(false)} onCreated={(u) => setUsers((prev) => (prev ? [u, ...prev] : [u]))} canCreateCeo={self?.role === 'ceo'} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  empty: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, paddingVertical: 20 },

  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  addBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16 },
  addBtnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },

  search: { fontFamily: fonts.sans, fontSize: 14, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 16, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  chipCount: { fontFamily: fonts.sans, color: colors.textSoft },

  pending: { padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, gap: 6, marginBottom: 14 },
  pendingTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  pendingLink: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowOff: { opacity: 0.6 },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  you: { fontFamily: fonts.sans, color: colors.textSoft },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 11, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  badgeBad: { backgroundColor: colors.danger, color: '#fff' },
  badgeWarn: { backgroundColor: colors.accent, color: colors.accentText },
  chev: { fontSize: 18, color: colors.textSoft },
  more: { alignSelf: 'center', marginTop: 14, paddingVertical: 10, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  moreText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },

  intro: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19, marginBottom: 16 },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: -6, marginBottom: 12 },
  accessory: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },
  segment: { flexDirection: 'row', padding: 4, marginBottom: 16, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill },
  segBtnOn: { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  segTextOn: { color: colors.accentText },
  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.accentText },
  disabled: { opacity: 0.6 },
  created: { gap: 14 },
  createdText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 20 },
  kvBox: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  v: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  mono: { fontFamily: fonts.sansBold, letterSpacing: 1 },
});
