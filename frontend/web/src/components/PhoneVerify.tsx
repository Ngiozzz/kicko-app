import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { apiFetch, colors, fonts } from '@kicko/shared';
import { telegramApi, TelegramStatus } from '../lib/telegramApi';
import { LinkButton } from './ui';

// Under the Phone field in Settings: ✓ Verified, or how to get there.
// Verified means proven, at no SMS cost (see backend phone.service.ts):
// a successful M-Pesa payment from the number, or sharing it from Telegram.

type Me = { phone: string | null; phone_verified_at: string | null };
const WAIT_MS = 3 * 60_000;

export function PhoneVerify({ saved, edited, onVerified }: { saved: Me | null; edited: string; onVerified: (me: Me) => void }) {
  const [tg, setTg] = useState<TelegramStatus | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    telegramApi.status().then(setTg).catch(() => setTg(null));
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const unchanged = (saved?.phone ?? '').replace(/\D/g, '').slice(-9) === edited.replace(/\D/g, '').slice(-9);
  if (saved?.phone && saved.phone_verified_at && unchanged) {
    return <Text style={styles.verified}>✓ Verified. We’ll fill it in when you pay with M-Pesa.</Text>;
  }

  async function verifyWithTelegram() {
    setNote(null);
    // Open Telegram straight from the tap (browsers block it after a wait), then ask the bot.
    if (tg?.bot) Linking.openURL(`https://t.me/${tg.bot}`);
    try {
      await telegramApi.sharePhone();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Couldn’t reach Telegram. Please try again.');
      return;
    }
    setWaiting(true);
    const started = Date.now();
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(async () => {
      try {
        const { user } = await apiFetch<{ user: Me }>('/api/account/me');
        if (user.phone_verified_at) {
          clearInterval(timer.current!);
          setWaiting(false);
          onVerified(user);
          return;
        }
      } catch {
        // keep waiting
      }
      if (Date.now() - started > WAIT_MS) {
        clearInterval(timer.current!);
        setWaiting(false);
        setNote('Didn’t see your number arrive. Tap “Verify with Telegram” to try again.');
      }
    }, 3000);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.sub}>
        {waiting
          ? 'In Telegram, tap “📱 Share my number” in the Kicko chat, then come back here.'
          : unchanged && saved?.phone
            ? 'Not verified yet. It’s verified automatically the first time you pay with M-Pesa from it.'
            : 'It’s verified automatically the first time you pay with M-Pesa from it.'}
      </Text>
      {tg?.available &&
        (tg.connected ? (
          <LinkButton label={waiting ? 'Open Telegram again' : 'Verify with Telegram'} onPress={verifyWithTelegram} style={{ marginTop: 6 }} />
        ) : (
          <Text style={styles.sub}>Or connect Telegram under Notifications, then verify it there in one tap.</Text>
        ))}
      {note && <Text style={styles.note}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: -8, marginBottom: 16, gap: 2, alignItems: 'flex-start' },
  verified: { marginTop: -8, marginBottom: 16, fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },
  sub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  note: { fontFamily: fonts.sans, fontSize: 12, color: colors.danger, marginTop: 4 },
});
