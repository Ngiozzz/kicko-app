import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { venuesApi, Venue } from '../../../src/lib/venuesApi';
import { managersApi, Manager, makeTempPassword } from '../../../src/lib/managersApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { Drawer } from '../../../src/components/owner/Drawer';
import { ShareSignIn } from '../../../src/components/owner/ShareSignIn';
import { Field } from '../../../src/components/ui';
import { KickoLoader } from '../../../src/components/KickoLoader';

// Owner → Managers: everyone who runs a venue for this owner, each opening
// their profile (/owner/managers/:id: edit, reset password, suspend, remove),
// then the venues nobody manages yet. Adding a manager ends on a "share
// these sign-in details" step, since the owner passes the password on.
// Gone: the two stat cards, the "Remove" link on the list (it lives on the
// profile now, behind a confirm).

function AddManagerDrawer({ visible, onClose, venues, venueId: initialVenue, onCreated }: { visible: boolean; onClose: () => void; venues: Venue[]; venueId: string | null; onCreated: (m: Manager) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [venueId, setVenueId] = useState<string | null>(initialVenue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; phone: string; password: string } | null>(null);

  // Opening the drawer for a specific venue preselects it.
  const [lastOpen, setLastOpen] = useState(false);
  if (visible !== lastOpen) {
    setLastOpen(visible);
    if (visible) {
      setVenueId(initialVenue ?? venues[0]?.id ?? null);
      setPassword(makeTempPassword());
    }
  }

  function close() {
    setName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setError(null);
    setCreated(null);
    onClose();
  }

  async function submit() {
    const miss = [!name.trim() && 'their name', !phone.trim() && 'their phone number', password.length < 8 && 'a password of at least 8 characters', !venueId && 'a venue'].filter(Boolean) as string[];
    if (miss.length) {
      setError(`Add ${miss.join(', ')}.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { manager } = await managersApi.create({ name: name.trim(), phone: phone.trim(), password, email: email.trim() || undefined, venue_id: venueId! });
      onCreated(manager);
      setCreated({ name: manager.name, phone: manager.phone, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add this manager.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer visible={visible} onClose={close} title={created ? 'Manager added' : 'Add a manager'}>
      {created ? (
        <ShareSignIn title="Send them their sign-in" name={created.name} phone={created.phone} password={created.password} onDone={close} />
      ) : (
        <>
          <Text style={styles.intro}>They'll see this venue's bookings and takings, and check games in with the players' match code. They can't change prices or payout details, or see your other venues.</Text>

          <Field label="Full name" placeholder="e.g. Faith Karanja" value={name} onChangeText={setName} />
          <Field label="Phone number" placeholder="0712 345 678" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <Text style={styles.hint}>They sign in with this number, typed the same way.</Text>
          <Field label="Email (optional)" placeholder="faith@example.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />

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

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable onPress={submit} disabled={saving} style={[styles.primary, saving && styles.disabled]}>
            <Text style={styles.primaryText}>{saving ? 'Adding…' : 'Add manager'}</Text>
          </Pressable>
        </>
      )}
    </Drawer>
  );
}

export default function OwnerManagers() {
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [managers, setManagers] = useState<Manager[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ venueId: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ venues }, { managers }] = await Promise.all([venuesApi.list(), managersApi.list()]);
      setVenues(venues);
      setManagers(managers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load managers.');
      setVenues((v) => v ?? []);
      setManagers((m) => m ?? []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const managed = new Set((managers ?? []).filter((m) => !m.suspended).map((m) => m.venue_id));
  const unmanaged = (venues ?? []).filter((v) => !managed.has(v.id));
  const loading = managers === null || venues === null;

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title}>Managers</Text>
          <Text style={styles.subtitle}>People who run a venue for you day to day.</Text>
        </View>
        {venues && venues.length > 0 && (
          <Pressable onPress={() => setAdding({ venueId: null })} style={styles.addBtn}>
            <Text style={styles.addBtnText}>+ Add</Text>
          </Pressable>
        )}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      ) : (
        <>
          {managers!.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No managers yet</Text>
              <Text style={styles.emptySub}>Add someone to check games in and keep an eye on bookings at a venue, so you don't have to be there.</Text>
            </View>
          ) : (
            <View style={styles.list}>
              {managers!.map((m, i) => (
                <Link key={m.id} href={`/owner/managers/${m.id}` as any} asChild>
                  <Pressable style={StyleSheet.flatten([styles.row, i < managers!.length - 1 && styles.rowSep])}>
                    <View style={[styles.avatar, m.suspended && styles.avatarOff]}>
                      <Text style={styles.avatarText}>{(m.name.trim()[0] ?? '?').toUpperCase()}</Text>
                    </View>
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {m.name}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {m.venue?.name ?? 'No venue'} · {m.phone}
                      </Text>
                    </View>
                    {m.suspended && <Text style={styles.suspended}>Suspended</Text>}
                    <Text style={styles.chev}>›</Text>
                  </Pressable>
                </Link>
              ))}
            </View>
          )}

          {venues!.length > 0 && unmanaged.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.secTitle}>Venues you run yourself</Text>
              <Text style={styles.secSub}>No manager yet, so check-ins and bookings here are on you.</Text>
              <View style={styles.list}>
                {unmanaged.map((v, i) => (
                  <View key={v.id} style={[styles.row, i < unmanaged.length - 1 && styles.rowSep]}>
                    <View style={styles.venueIcon}>
                      <SportIcon sport={v.sport as Sport} size={18} />
                    </View>
                    <View style={styles.rowMain}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {v.name}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {v.location}
                      </Text>
                    </View>
                    <Pressable onPress={() => setAdding({ venueId: v.id })} style={styles.smallBtn}>
                      <Text style={styles.smallBtnText}>Add manager</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          )}
        </>
      )}

      <AddManagerDrawer
        visible={adding !== null}
        onClose={() => setAdding(null)}
        venues={venues ?? []}
        venueId={adding?.venueId ?? null}
        onCreated={(m) => setManagers((prev) => (prev ? [m, ...prev] : [m]))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  addBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  addBtnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  empty: { padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, gap: 4 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19 },

  section: { marginTop: 28, gap: 4 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginBottom: 8 },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowSep: { borderBottomWidth: 1, borderColor: colors.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarOff: { backgroundColor: colors.surface2, opacity: 0.6 },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text },
  venueIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  suspended: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: colors.danger, backgroundColor: colors.surface2, paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  chev: { fontSize: 18, color: colors.textSoft },
  smallBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12 },
  smallBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },

  intro: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginBottom: 18, lineHeight: 19 },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: -10, marginBottom: 14 },
  accessory: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },
  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.accentText },
  disabled: { opacity: 0.6 },
});
