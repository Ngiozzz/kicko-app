import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { telegramApi, TelegramStatus } from '../lib/telegramApi';
import { LinkButton } from './ui';

// "Telegram alerts" in Settings, next to the push switch. Free. Action
// messages (invites, pay my share, game day, rating) always go to Telegram
// with buttons; other alerts only when push reaches no device.
//
// The connect link is fetched ahead of time so tapping the button opens
// Telegram straight away (browsers block opening an app after a wait).
// After the tap we check back every few seconds until Start is tapped.

const LINK_MAX_AGE_MS = 10 * 60_000; // the backend's codes last 15
const WAIT_MS = 3 * 60_000;

export function TelegramRow({ last = false }: { last?: boolean }) {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [link, setLink] = useState<{ url: string; at: number } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const waitTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const freshLink = useCallback(async () => {
    try {
      const { url } = await telegramApi.link();
      setLink({ url, at: Date.now() });
      return url;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    telegramApi
      .status()
      .then((s) => {
        setStatus(s);
        if (s.available && !s.connected) freshLink();
      })
      .catch(() => setStatus(null));
    return () => {
      if (waitTimer.current) clearInterval(waitTimer.current);
    };
  }, [freshLink]);

  function stopWaiting() {
    if (waitTimer.current) clearInterval(waitTimer.current);
    waitTimer.current = null;
    setWaiting(false);
  }

  async function connect() {
    setNote(null);
    let url = link && Date.now() - link.at < LINK_MAX_AGE_MS ? link.url : null;
    if (!url) url = await freshLink();
    if (!url) {
      setNote('Couldn’t reach Telegram. Please try again.');
      return;
    }
    Linking.openURL(url);
    setWaiting(true);
    const started = Date.now();
    if (waitTimer.current) clearInterval(waitTimer.current);
    waitTimer.current = setInterval(async () => {
      try {
        const s = await telegramApi.status();
        if (s.connected) {
          setStatus(s);
          stopWaiting();
          return;
        }
      } catch {
        // keep waiting
      }
      if (Date.now() - started > WAIT_MS) {
        stopWaiting();
        setNote('Didn’t see you tap Start. Tap “Connect Telegram” to try again.');
        freshLink();
      }
    }, 3000);
  }

  async function disconnect() {
    setBusy(true);
    setNote(null);
    try {
      await telegramApi.disconnect();
      setStatus((s) => (s ? { ...s, connected: false, firstName: null } : s));
      freshLink();
    } catch {
      setNote('Couldn’t disconnect. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!status?.available) return null;
  const venue = status.kind === 'venue';
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.text}>
        <Text style={styles.title}>Telegram alerts</Text>
        {status.connected ? (
          <Text style={styles.sub}>
            Connected{status.firstName ? ` as ${status.firstName}` : ''}.{' '}
            {venue
              ? 'New bookings, payouts and a heads-up before each game come to Telegram. Send /today for the schedule, or type a match code to check players in.'
              : 'Game invites, payments, game-day reminders and ratings come to Telegram with buttons, so you can reply and pay right there.'}
          </Text>
        ) : waiting ? (
          <Text style={styles.sub}>Telegram opened. Tap Start in the Kicko chat, then come back here.</Text>
        ) : (
          <Text style={styles.sub}>
            {venue
              ? "Free. Get new bookings, see today's games and check players in with their match code, all from Telegram."
              : 'Free. Accept invites, pay your share with M-Pesa and get game-day directions, all from Telegram.'}
          </Text>
        )}
        <View style={styles.actions}>
          {status.connected ? (
            <LinkButton variant="quiet" label={busy ? 'Disconnecting…' : 'Disconnect'} onPress={disconnect} disabled={busy} />
          ) : (
            <LinkButton label={waiting ? 'Open Telegram again' : 'Connect Telegram'} onPress={connect} />
          )}
        </View>
        {note && <Text style={styles.note}>{note}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLast: { borderBottomWidth: 0 },
  text: { flex: 1 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  sub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  note: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 6 },
});
