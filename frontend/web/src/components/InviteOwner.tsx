import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { LinkButton } from './ui';
import { invitesApi, inviteMessage } from '../lib/invitesApi';

// "Invite the owner" (option 1): shown on the venue list when a search finds
// nothing, i.e. the moment a player is missing a venue. The invite IS a
// WhatsApp message to the owner: one tap opens WhatsApp with it written.
// The pitch to the owner lives in that message and the page it links to.
//
// No discount is mentioned here on purpose (decided 2026-12-04): the player
// only hears about it once they organize a game at the venue.

function openWhatsApp(text: string, pending: Window | null) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  if (pending && !pending.closed) pending.location.href = url;
  else window.location.href = url;
}

/**
 * The card under "No venues match". Public visitors make an account first
 * (the invite belongs to an account) and come back to Explore with the same
 * search filled in, so one more tap sends it.
 */
export function InviteOwnerCard({ venueName, mode }: { venueName: string; mode: 'public' | 'player' }) {
  const [sending, setSending] = useState(false);
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sent = sentFor === venueName;

  async function send() {
    setError(null);
    setSending(true);
    // Opened during the tap, before the request, so the browser doesn't
    // block it as a pop-up; pointed at WhatsApp once the link exists.
    const pending = window.open('', '_blank');
    try {
      const { invite } = await invitesApi.create({ venue_name: venueName });
      openWhatsApp(inviteMessage(invite.venue_name, invite.code), pending);
      setSentFor(venueName);
    } catch (err) {
      pending?.close();
      setError(err instanceof Error ? err.message : 'Could not create the message. Try again.');
    } finally {
      setSending(false);
    }
  }

  const next = `/player/explore?invite=${encodeURIComponent(venueName)}`;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Play at {venueName}? Get it on Kicko.</Text>
      <Text style={styles.cardText}>
        {sent
          ? 'WhatsApp opened with your message. Send it to the owner, or whoever runs the venue.'
          : 'Send the owner a WhatsApp message about Kicko. We’ve written it for you.'}
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {mode === 'public' ? (
        <LinkButton variant="primary" size="md" label="Message the owner on WhatsApp" href={`/sign-up?role=player&next=${encodeURIComponent(next)}` as any} style={styles.cardBtn} />
      ) : (
        <LinkButton
          variant={sent ? 'secondary' : 'primary'}
          size="md"
          label={sending ? 'Opening WhatsApp…' : sent ? 'Send again' : 'Message the owner on WhatsApp'}
          onPress={send}
          disabled={sending}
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
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  cardBtn: { alignSelf: 'flex-start', marginTop: 6 },
});
