import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { managersApi, ManagerProfile, makeTempPassword } from '../../../src/lib/managersApi';
import { venuesApi, Venue } from '../../../src/lib/venuesApi';
import { ShareSignIn } from '../../../src/components/owner/ShareSignIn';
import { Field } from '../../../src/components/ui';
import { useBreadcrumb } from '../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Owner → Managers → one manager. Their profile (contact, venue, when they
// joined and last signed in, games they've checked in) and everything an
// owner can do about them: edit details, move them to another venue, set a
// new password, suspend/reactivate, remove.

const KTZ = 'Africa/Nairobi';
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, day: 'numeric', month: 'short', year: 'numeric' });
const whenOf = (iso: string) => new Date(iso).toLocaleString('en-KE', { timeZone: KTZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

function ago(iso: string | null): string {
  if (!iso) return 'Never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return mins <= 1 ? 'Just now' : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return dateOf(iso);
}

type Panel = null | 'edit' | 'password' | 'suspend' | 'remove';

export default function ManagerProfilePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<ManagerProfile | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [venueId, setVenueId] = useState('');
  // Password
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const profile = await managersApi.get(id);
      setData(profile);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this manager.');
    }
    venuesApi
      .list()
      .then(({ venues }) => setVenues(venues))
      .catch(() => {});
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(data ? [{ label: 'Home', href: '/owner' }, { label: 'Managers', href: '/owner/managers' }, { label: data.manager.name }] : null);

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!data) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }
  const m = data.manager;
  const first = m.name.trim().split(/\s+/)[0];

  function open(p: Panel) {
    setError(null);
    setNotice(null);
    setNewPassword(null);
    if (p === 'edit') {
      setName(m.name);
      setPhone(m.phone);
      setEmail(m.email ?? '');
      setVenueId(m.venue_id);
    }
    if (p === 'password') setPassword(makeTempPassword());
    setPanel(p);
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

  const saveEdit = () =>
    run(async () => {
      const patch: Record<string, unknown> = {};
      if (name.trim() !== m.name) patch.name = name.trim();
      if (phone.trim() !== m.phone) patch.phone = phone.trim();
      if ((email.trim() || null) !== (m.email || null)) patch.email = email.trim() || null;
      if (venueId !== m.venue_id) patch.venue_id = venueId;
      if (Object.keys(patch).length === 0) {
        setPanel(null);
        return;
      }
      const { manager } = await managersApi.update(m.id, patch);
      setData({ ...data!, manager });
      setPanel(null);
      setNotice(patch.phone ? `Saved. ${first} now signs in with ${manager.phone}.` : 'Saved.');
    });

  const savePassword = () =>
    run(async () => {
      if (password.length < 8) throw new Error('Use at least 8 characters.');
      await managersApi.resetPassword(m.id, password);
      setNewPassword(password);
    });

  const toggleSuspend = () =>
    run(async () => {
      const { manager } = await managersApi.update(m.id, { suspended: !m.suspended });
      setData({ ...data!, manager });
      setPanel(null);
      setNotice(manager.suspended ? `${first} is suspended and can't sign in.` : `${first} can sign in again.`);
    });

  const remove = () =>
    run(async () => {
      await managersApi.remove(m.id);
      router.replace('/owner/managers');
    });

  return (
    <View style={styles.page}>
      {/* Profile */}
      <View style={styles.hero}>
        <View style={[styles.avatar, m.suspended && styles.avatarOff]}>
          <Text style={styles.avatarText}>{(m.name.trim()[0] ?? '?').toUpperCase()}</Text>
        </View>
        <View style={styles.heroText}>
          {m.suspended && <Text style={styles.suspended}>Suspended</Text>}
          <Text style={styles.name}>{m.name}</Text>
          <Text style={styles.role}>Manager · {m.venue?.name ?? 'No venue'}</Text>
        </View>
      </View>

      {notice && <Text style={styles.notice}>{notice}</Text>}

      <View style={styles.contact}>
        <Pressable onPress={() => Linking.openURL(`tel:${m.phone}`)} style={styles.contactBtn}>
          <Text style={styles.contactText}>Call</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(m.phone)}`)} style={styles.contactBtn}>
          <Text style={styles.contactText}>WhatsApp</Text>
        </Pressable>
        {m.email && (
          <Pressable onPress={() => Linking.openURL(`mailto:${m.email}`)} style={styles.contactBtn}>
            <Text style={styles.contactText}>Email</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.kv}>
          <Text style={styles.k}>Phone (signs in with)</Text>
          <Text style={styles.v}>{m.phone}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Email</Text>
          <Text style={styles.v}>{m.email ?? 'Not added'}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Venue</Text>
          <Text style={styles.v}>{m.venue?.name ?? 'None'}</Text>
        </View>
        <View style={styles.kv}>
          <Text style={styles.k}>Added</Text>
          <Text style={styles.v}>{dateOf(m.created_at)}</Text>
        </View>
        <View style={[styles.kv, styles.kvLast]}>
          <Text style={styles.k}>Last signed in</Text>
          <Text style={styles.v}>{ago(data.last_sign_in_at)}</Text>
        </View>
      </View>

      {/* Activity */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Games checked in</Text>
          <Text style={styles.secCount}>{data.checkin_count}</Text>
        </View>
        {data.checkins.length === 0 ? (
          <Text style={styles.empty}>None yet. When {first} enters a match code at the pitch, the game shows up here.</Text>
        ) : (
          <View style={styles.list}>
            {data.checkins.map((c, i) => (
              <View key={c.id} style={[styles.row, i < data.checkins.length - 1 && styles.rowSep]}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {c.venue?.name ?? 'Game'}
                  </Text>
                  <Text style={styles.rowSub}>Checked in {whenOf(c.code_entered_at)}</Text>
                </View>
                <Text style={styles.rowAmount}>{kes(c.amount)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Actions */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Manage</Text>
        {error && panel === null && <Text style={styles.error}>{error}</Text>}

        <View style={styles.list}>
          {/* Edit */}
          <Pressable onPress={() => open(panel === 'edit' ? null : 'edit')} style={[styles.action, styles.rowSep]}>
            <View style={styles.rowMain}>
              <Text style={styles.actionTitle}>Edit details</Text>
              <Text style={styles.rowSub}>Name, phone, email or venue</Text>
            </View>
            <Text style={styles.chev}>{panel === 'edit' ? '⌃' : '›'}</Text>
          </Pressable>
          {panel === 'edit' && (
            <View style={[styles.panel, styles.rowSep]}>
              <Field label="Full name" value={name} onChangeText={setName} />
              <Field label="Phone number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
              {phone.trim() !== m.phone && <Text style={styles.hint}>{first} will sign in with the new number from now on. Let them know.</Text>}
              <Field label="Email (optional)" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <Text style={styles.label}>Venue</Text>
              <View style={styles.chips}>
                {venues.map((v) => {
                  const on = venueId === v.id;
                  return (
                    <Pressable key={v.id} onPress={() => setVenueId(v.id)} style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{v.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.panelActions}>
                <Pressable onPress={saveEdit} disabled={busy} style={[styles.primary, busy && styles.disabled]}>
                  <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Save'}</Text>
                </Pressable>
                <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                  <Text style={styles.ghostText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Password */}
          <Pressable onPress={() => open(panel === 'password' ? null : 'password')} style={[styles.action, styles.rowSep]}>
            <View style={styles.rowMain}>
              <Text style={styles.actionTitle}>Reset password</Text>
              <Text style={styles.rowSub}>If {first} forgot it or someone else knows it</Text>
            </View>
            <Text style={styles.chev}>{panel === 'password' ? '⌃' : '›'}</Text>
          </Pressable>
          {panel === 'password' && (
            <View style={[styles.panel, styles.rowSep]}>
              {newPassword ? (
                <ShareSignIn title="New password set" name={m.name} phone={m.phone} password={newPassword} onDone={() => setPanel(null)} />
              ) : (
                <>
                  <Text style={styles.panelText}>Their old password stops working straight away.</Text>
                  <Field
                    label="New password"
                    value={password}
                    onChangeText={setPassword}
                    autoCapitalize="none"
                    accessory={
                      <Pressable onPress={() => setPassword(makeTempPassword())}>
                        <Text style={styles.accessory}>New one</Text>
                      </Pressable>
                    }
                  />
                  {error && <Text style={styles.error}>{error}</Text>}
                  <View style={styles.panelActions}>
                    <Pressable onPress={savePassword} disabled={busy} style={[styles.primary, busy && styles.disabled]}>
                      <Text style={styles.primaryText}>{busy ? 'Setting…' : 'Set password'}</Text>
                    </Pressable>
                    <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                      <Text style={styles.ghostText}>Cancel</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          )}

          {/* Suspend */}
          <Pressable onPress={() => open(panel === 'suspend' ? null : 'suspend')} style={[styles.action, styles.rowSep]}>
            <View style={styles.rowMain}>
              <Text style={styles.actionTitle}>{m.suspended ? 'Reactivate' : 'Suspend'}</Text>
              <Text style={styles.rowSub}>{m.suspended ? `Let ${first} sign in again` : `Stop ${first} signing in, without deleting anything`}</Text>
            </View>
            <Text style={styles.chev}>{panel === 'suspend' ? '⌃' : '›'}</Text>
          </Pressable>
          {panel === 'suspend' && (
            <View style={[styles.panel, styles.rowSep]}>
              <Text style={styles.panelText}>
                {m.suspended ? `${first} will be able to sign in and check games in again.` : `${first} won't be able to sign in until you reactivate them. Their history stays.`}
              </Text>
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.panelActions}>
                <Pressable onPress={toggleSuspend} disabled={busy} style={[m.suspended ? styles.primary : styles.dangerSolid, busy && styles.disabled]}>
                  <Text style={m.suspended ? styles.primaryText : styles.dangerSolidText}>{busy ? '…' : m.suspended ? 'Reactivate' : 'Suspend'}</Text>
                </Pressable>
                <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                  <Text style={styles.ghostText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Remove */}
          <Pressable onPress={() => open(panel === 'remove' ? null : 'remove')} style={styles.action}>
            <View style={styles.rowMain}>
              <Text style={[styles.actionTitle, styles.dangerText]}>Remove manager</Text>
              <Text style={styles.rowSub}>Deletes their account for good</Text>
            </View>
            <Text style={styles.chev}>{panel === 'remove' ? '⌃' : '›'}</Text>
          </Pressable>
          {panel === 'remove' && (
            <View style={[styles.panel, styles.panelTop]}>
              <Text style={styles.panelText}>Remove {m.name}? Their account is deleted and this can't be undone. To stop them for a while, suspend them instead.</Text>
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.panelActions}>
                <Pressable onPress={remove} disabled={busy} style={[styles.dangerSolid, busy && styles.disabled]}>
                  <Text style={styles.dangerSolidText}>{busy ? 'Removing…' : 'Yes, remove'}</Text>
                </Pressable>
                <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
                  <Text style={styles.ghostText}>Keep</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  notice: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, backgroundColor: colors.accentSoft, padding: 12, borderRadius: radius.md, overflow: 'hidden', marginBottom: 14 },

  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarOff: { backgroundColor: colors.surface2, opacity: 0.6 },
  avatarText: { fontFamily: fonts.serif, fontSize: 28, color: colors.text },
  heroText: { flex: 1, minWidth: 0 },
  suspended: { alignSelf: 'flex-start', fontFamily: fonts.sansBold, fontSize: 11.5, color: '#fff', backgroundColor: colors.danger, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden', marginBottom: 4 },
  name: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  role: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 1 },

  contact: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  contactBtn: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  contactText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },

  section: { marginTop: 28, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secCount: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  empty: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  rowAmount: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text },

  action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  actionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  dangerText: { color: colors.danger },
  chev: { fontSize: 18, color: colors.textSoft },

  panel: { padding: 14, backgroundColor: colors.bg },
  panelTop: { borderTopWidth: 1, borderColor: colors.border },
  panelText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19, marginBottom: 12 },
  panelActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.accent, marginTop: -10, marginBottom: 14 },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  accessory: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },

  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  ghost: { paddingVertical: 11, paddingHorizontal: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  dangerSolid: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  dangerSolidText: { fontFamily: fonts.sansBold, fontSize: 14, color: '#fff' },
  disabled: { opacity: 0.6 },
});
