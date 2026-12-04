import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { Field, LinkButton } from './ui';
import { copyToClipboard } from '../lib/copyToClipboard';
import { INVITE_DISCOUNT_KES, invitesApi, inviteMessage, VenueInvite } from '../lib/invitesApi';

// "Invite the owner" (option 1): shown on the venue list when a search finds
// nothing, i.e. the moment a player is missing a venue. The pitch to the
// owner lives in the WhatsApp message and the page it links to, so the
// player only has to pass it on.

const money = (n: number) => n.toLocaleString('en-KE');

/**
 * The card under "No venues match". Public visitors are sent to make an
 * account first (the invite and the discount belong to an account) and land
 * back on Explore with the invite already open.
 */
export function InviteOwnerCard({ venueName, mode, onInvite }: { venueName: string; mode: 'public' | 'player'; onInvite: () => void }) {
  const next = `/player/explore?invite=${encodeURIComponent(venueName)}`;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Play at {venueName}? Get it on Kicko.</Text>
      <Text style={styles.cardText}>
        Invite the owner. When the venue goes live on Kicko, you get KES {money(INVITE_DISCOUNT_KES)} off your first game there.
      </Text>
      {mode === 'public' ? (
        <LinkButton variant="primary" size="md" label="Invite the owner" href={`/sign-up?role=player&next=${encodeURIComponent(next)}` as any} style={styles.cardBtn} />
      ) : (
        <LinkButton variant="primary" size="md" label="Invite the owner" onPress={onInvite} style={styles.cardBtn} />
      )}
    </View>
  );
}

/** Name the venue, then share the ready-made message on WhatsApp. */
export function InviteOwnerModal({ initialName, onClose }: { initialName: string; onClose: () => void }) {
  const [name, setName] = useState(initialName);
  const [area, setArea] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<VenueInvite | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => setName(initialName), [initialName]);

  async function create() {
    if (name.trim().length < 2) {
      setError('Type the venue’s name.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const { invite } = await invitesApi.create({ venue_name: name.trim(), area: area.trim() || undefined });
      setInvite(invite);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the invite.');
    } finally {
      setSaving(false);
    }
  }

  const message = invite ? inviteMessage(invite.venue_name, invite.code) : '';

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          {!invite ? (
            <>
              <Text style={styles.title}>Invite the owner</Text>
              <Text style={styles.text}>
                We’ll write the message for you. When the venue goes live on Kicko, you get KES {money(INVITE_DISCOUNT_KES)} off your first game there.
              </Text>
              <Field label="Venue name" value={name} onChangeText={setName} placeholder="e.g. Ngong Racecourse" autoFocus />
              <Field label="Area (optional)" value={area} onChangeText={setArea} placeholder="e.g. Karen" />
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.actions}>
                <LinkButton label="Cancel" onPress={onClose} />
                <LinkButton variant="primary" label={saving ? 'Creating…' : 'Next'} onPress={create} disabled={saving} />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Send it to the owner</Text>
              <Text style={styles.text}>Send this on WhatsApp to the owner or whoever runs {invite.venue_name}.</Text>
              <View style={styles.preview}>
                <Text style={styles.previewText}>{message}</Text>
              </View>
              <View style={styles.actions}>
                <LinkButton
                  label={copied ? 'Copied' : 'Copy message'}
                  onPress={async () => {
                    if (await copyToClipboard(message)) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }
                  }}
                />
                <LinkButton variant="primary" label="Send on WhatsApp" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`)} />
              </View>
              <LinkButton variant="quiet" label="Done" onPress={onClose} style={styles.done} />
            </>
          )}
        </View>
      </View>
    </Modal>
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

  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { width: '100%', maxWidth: 460, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 22, gap: 10 },
  title: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  text: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20, color: colors.textSoft, marginBottom: 4 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6, flexWrap: 'wrap' },
  preview: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: 14 },
  previewText: { fontFamily: fonts.sans, fontSize: 13.5, lineHeight: 20, color: colors.text },
  done: { alignSelf: 'center', marginTop: 4 },
});
