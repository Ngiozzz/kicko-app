import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { LinkButton } from './ui';
import { copyToClipboard } from '../lib/copyToClipboard';
import { invitesApi, inviteMessage, newInviteCode } from '../lib/invitesApi';

// "Invite the owner" (option 1): shown on the venue list when a search finds
// nothing, i.e. the moment a player is missing a venue. The invite IS a
// message to the owner: one tap opens the phone's share sheet (WhatsApp,
// SMS, ...) with it written. The link to the owners page is inside the
// message; the button itself never leads anywhere on Kicko.
//
// Nobody has to sign in to share. A signed-in player's message carries
// their own invite code, so the venue can be traced back to them later.
// No discount is mentioned here on purpose (decided 2026-12-04).

type Shared = 'idle' | 'shared' | 'choose';

export function InviteOwnerCard({ venueName }: { venueName: string }) {
  const [signedIn, setSignedIn] = useState(false);
  const [state, setState] = useState<Shared>('idle');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  // Known before the tap, so the tap can open the share sheet at once
  // (browsers refuse to after waiting on anything).
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSignedIn(!!session));
  }, []);

  useEffect(() => setState('idle'), [venueName]);

  async function share() {
    const code = signedIn ? newInviteCode() : null;
    const text = inviteMessage(venueName, code);
    setMessage(text);
    // Recorded in the background; the link already works either way. A
    // signed-in non-player is turned away by the server, which is fine: the
    // owner still gets the plain owners page.
    if (code) invitesApi.create({ venue_name: venueName, code }).catch(() => {});

    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.share) {
      try {
        await nav.share({ text });
        setState('shared');
      } catch (err: any) {
        // Closed the share sheet without picking anything: leave it be.
        if (err?.name !== 'AbortError') setState('choose');
      }
      return;
    }
    setState('choose');
  }

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Play at {venueName}? Get it on Kicko.</Text>
      <Text style={styles.cardText}>
        {state === 'shared'
          ? 'Sent. Thanks for spreading the word.'
          : state === 'choose'
            ? 'Send it to the owner, or whoever runs the venue:'
            : 'Send the owner a message about Kicko on WhatsApp or SMS. We’ve written it for you.'}
      </Text>
      {state === 'choose' ? (
        <View style={styles.options}>
          <LinkButton variant="primary" size="md" label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`)} />
          {/* "sms:?&body=" is the form both Android and iPhone accept. */}
          <LinkButton size="md" label="SMS" onPress={() => Linking.openURL(`sms:?&body=${encodeURIComponent(message)}`)} />
          <LinkButton
            size="md"
            label={copied ? 'Copied' : 'Copy message'}
            onPress={async () => {
              if (await copyToClipboard(message)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }
            }}
          />
        </View>
      ) : (
        <LinkButton
          variant={state === 'shared' ? 'secondary' : 'primary'}
          size="md"
          label={state === 'shared' ? 'Send to someone else' : 'Send to the owner'}
          onPress={share}
          style={styles.cardBtn}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.lg,
    padding: 20,
    gap: 8,
  },
  cardTitle: { fontFamily: fonts.serifMedium, fontSize: 19, color: colors.text },
  cardText: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20, color: colors.textSoft },
  cardBtn: { alignSelf: 'flex-start', marginTop: 6 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
});
