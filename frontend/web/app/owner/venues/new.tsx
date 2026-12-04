import { useEffect, useState } from 'react';
import { clearOwnerInvite, readOwnerInvite } from '../../../src/lib/invitesApi';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { VenueForm, VenueFormValue, venueInputFromForm } from '../../../src/components/owner/VenueForm';
import { venuesApi, Venue } from '../../../src/lib/venuesApi';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { LinkButton } from '../../../src/components/ui';

// Owner → Add a venue. How listing works (three steps) up top, then the same
// sectioned form as Edit venue with "Submit for review" in its sticky bar.
// After submitting: a confirmation that points at whatever is still missing
// (photos, payout details) instead of a dead end.
// Gone: the Preview card, the side checklist, the ✅ emoji.

const STEPS = [
  { n: '1', title: 'Fill this in', sub: 'About 5 minutes' },
  { n: '2', title: 'Kicko checks it', sub: 'Usually within a day' },
  { n: '3', title: 'Players book', sub: 'Paid by M-Pesa' },
];

/** Exactly what's missing, in the order the form asks for it. */
function missingFields(f: VenueFormValue): string | null {
  const miss: string[] = [];
  if (!f.name.trim()) miss.push('a name');
  if (!f.location.trim()) miss.push('the area');
  if (!f.sport) miss.push('the sport');
  if (!(Number(f.pricePeak) > 0)) miss.push('the peak price');
  if (!(Number(f.priceOffPeak) > 0)) miss.push('the off-peak price');
  if (miss.length > 0) return `Add ${miss.length === 1 ? miss[0] : `${miss.slice(0, -1).join(', ')} and ${miss[miss.length - 1]}`}.`;
  if (f.payoutType && !f.payoutNumber.trim()) return 'Add the payout number, or remove payout details.';
  if (f.closingTime <= f.openingTime) return 'Closing time needs to be after opening time.';
  return null;
}

export default function NewVenue() {
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Venue | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setOwnerId(session?.user.id ?? null));
  }, []);

  async function handleSubmit(form: VenueFormValue): Promise<boolean> {
    const missing = missingFields(form);
    const input = venueInputFromForm(form);
    if (missing || !input) {
      setError(missing ?? 'Check the form and try again.');
      return false;
    }
    setError(null);
    setLoading(true);
    try {
      // A player's "Invite the owner" link, if the owner came in on one.
      const inviteCode = readOwnerInvite();
      const { venue } = await venuesApi.create(inviteCode ? { ...input, invite_code: inviteCode } : input);
      if (inviteCode) clearOwnerInvite();
      setCreated(venue);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the venue.');
      return false;
    } finally {
      setLoading(false);
    }
  }

  if (created) {
    const noPhotos = created.photos.length === 0;
    const noPayout = !created.payout_type;
    return (
      <View style={styles.page}>
        <View style={styles.done}>
          <View style={styles.doneMark}>
            <Text style={styles.doneMarkText}>✓</Text>
          </View>
          <Text style={styles.doneTitle}>Sent for review</Text>
          <Text style={styles.doneBody}>
            Kicko will check <Text style={styles.doneStrong}>{created.name}</Text>, usually within a day. We'll let you know when players can book it.
          </Text>
        </View>

        {(noPhotos || noPayout) && (
          <View style={styles.todo}>
            <Text style={styles.todoTitle}>While you wait</Text>
            {noPhotos && (
              <Link href={`/owner/venues/${created.id}/edit` as any} asChild>
                <Pressable style={styles.todoRow}>
                  <View style={styles.todoMain}>
                    <Text style={styles.todoLabel}>Add photos</Text>
                    <Text style={styles.todoSub}>Players book more when they can see the pitch. Or we can add them for KES 500.</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            )}
            {noPayout && (
              <Link href={`/owner/venues/${created.id}/edit` as any} asChild>
                <Pressable style={StyleSheet.flatten([styles.todoRow, noPhotos && styles.todoRowSep])}>
                  <View style={styles.todoMain}>
                    <Text style={styles.todoLabel}>Add payout details</Text>
                    <Text style={styles.todoSub}>Where your money for each game goes. We can't pay you without it.</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </Link>
            )}
          </View>
        )}

        <View style={styles.doneActions}>
          <Pressable onPress={() => router.replace(`/owner/venues/${created.id}` as any)} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>See the venue</Text>
          </Pressable>
          <Pressable onPress={() => router.replace('/owner/venues')} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>All venues</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!ownerId) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title}>Add a venue</Text>
          <Text style={styles.subtitle}>Free to list. You keep the full slot price.</Text>
        </View>
        <LinkButton href="/owner/venues" label="Cancel" size="md" />
      </View>

      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={s.n} style={[styles.step, i > 0 && styles.stepSep]}>
            <Text style={styles.stepN}>{s.n}</Text>
            <Text style={styles.stepTitle}>{s.title}</Text>
            <Text style={styles.stepSub}>{s.sub}</Text>
          </View>
        ))}
      </View>

      <VenueForm ownerId={ownerId} onSubmit={handleSubmit} submitLabel="Submit for review" idleHint="Fill in the details, then submit" loading={loading} error={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640 },
  loading: { paddingVertical: 60, alignItems: 'center' },

  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  cancel: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft, marginTop: 8 },

  steps: { flexDirection: 'row', marginBottom: 24, paddingVertical: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  step: { flex: 1, paddingHorizontal: 10, alignItems: 'center' },
  stepSep: { borderLeftWidth: 1, borderColor: colors.border },
  stepN: { width: 24, height: 24, lineHeight: 24, borderRadius: 12, textAlign: 'center', backgroundColor: colors.accentSoft, color: colors.text, fontFamily: fonts.sansBold, fontSize: 12.5, overflow: 'hidden', marginBottom: 6 },
  stepTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, textAlign: 'center' },
  stepSub: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft, textAlign: 'center', marginTop: 1 },

  done: { alignItems: 'center', paddingTop: 36, paddingBottom: 24, paddingHorizontal: 8 },
  doneMark: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  doneMarkText: { fontFamily: fonts.sansBold, fontSize: 26, color: colors.accentText },
  doneTitle: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  doneBody: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 21, color: colors.textSoft, textAlign: 'center', maxWidth: 400, marginTop: 6 },
  doneStrong: { fontFamily: fonts.sansSemiBold, color: colors.text },

  todo: { gap: 10 },
  todoTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  todoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  todoRowSep: {},
  todoMain: { flex: 1, minWidth: 0 },
  todoLabel: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  todoSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 18 },
  chev: { fontSize: 18, color: colors.textSoft },

  doneActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 24, justifyContent: 'center' },
  primaryBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 22 },
  primaryBtnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  ghostBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 22 },
  ghostBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
});
