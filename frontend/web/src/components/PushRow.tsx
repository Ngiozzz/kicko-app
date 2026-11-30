import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { disablePush, enablePush, getPushState, isIOS, PushState, sendTestPush } from '../lib/push';

// The real push switch in Settings, per device (each phone/browser
// subscribes on its own). Shared by player, owner and manager Settings;
// only the description changes, to match what each role is sent
// (backend notify() calls: owners get new bookings, reviews, payouts and
// venue approvals; managers get new bookings for their venue).

type PushRole = 'player' | 'owner' | 'manager';

const ON: Record<PushRole, string> = {
  player: 'Game reminders and booking updates pop up on this device, even with Kicko closed.',
  owner: 'New bookings, payouts, reviews and venue updates pop up on this device, even with Kicko closed.',
  manager: 'New bookings for your venue pop up on this device, even with Kicko closed.',
};
const OFF: Record<PushRole, string> = {
  player: 'Get a reminder on this device an hour before kick-off.',
  owner: 'Know the moment a slot is booked or a payout is sent.',
  manager: 'Know the moment a slot at your venue is booked.',
};
const OTHER: Record<'denied' | 'needs-install' | 'unsupported', string> = {
  denied: 'Blocked by your browser. Allow notifications for kicko-app.co.ke in your browser’s site settings, then reload.',
  'needs-install': 'On iPhone: tap Share, then “Add to Home Screen”. Open Kicko from there and turn this on.',
  unsupported: 'This browser can’t show notifications. Try Chrome, Edge or Firefox.',
};

export function PushRow({ role = 'player', last = false }: { role?: PushRole; last?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') getPushState().then(setState);
  }, []);

  async function toggle(next: boolean) {
    setBusy(true);
    setNote(null);
    try {
      setState(next ? await enablePush() : await disablePush());
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : 'Couldn’t change notifications. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setNote(null);
    try {
      const n = await sendTestPush();
      setNote(n > 0 ? 'Test sent. It should pop up in a few seconds.' : 'Couldn’t reach this device. Try turning notifications off and on again.');
    } catch {
      setNote('Couldn’t send a test. Please try again.');
    }
  }

  if (!state) return null;
  const canToggle = state === 'on' || state === 'off';
  const sub = state === 'on' ? ON[role] : state === 'off' ? OFF[role] : OTHER[state];
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.text}>
        <Text style={styles.title}>{isIOS() ? 'Notifications on this iPhone' : 'Notifications on this device'}</Text>
        <Text style={styles.sub}>{sub}</Text>
        {state === 'on' && (
          <Pressable onPress={test} style={{ marginTop: 6, alignSelf: 'flex-start' }}>
            <Text style={styles.testLink}>Send a test</Text>
          </Pressable>
        )}
        {note && <Text style={styles.note}>{note}</Text>}
      </View>
      {canToggle && <Switch value={state === 'on'} disabled={busy} onValueChange={toggle} trackColor={{ true: colors.accent, false: colors.border }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 16 },
  rowLast: { borderBottomWidth: 0 },
  text: { flex: 1 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 2 },
  testLink: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },
  note: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 6 },
});
