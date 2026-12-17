import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { VenueForm, VenueFormValue, venueInputFromForm } from '../../../../src/components/owner/VenueForm';
import { PhotoAssistCard } from '../../../../src/components/owner/PhotoAssistCard';
import { venuesApi, Venue } from '../../../../src/lib/venuesApi';
import { Sport } from '../../../../src/components/SportIcon';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { LinkButton } from '../../../../src/components/ui';

// Owner → venue → Edit. One column of sections (see VenueForm) with a
// sticky save bar, then "Delete this venue" at the very end. Gone: the
// "Preview" card (the venue page itself is the preview now) and the payout
// summary that repeated the Payouts section of the form.

function formValueFromVenue(venue: Venue): VenueFormValue {
  return {
    name: venue.name,
    location: venue.location,
    sport: venue.sport as Sport,
    pricePeak: String(venue.price_peak),
    priceOffPeak: String(venue.price_off_peak),
    openingTime: venue.opening_time.slice(0, 5),
    closingTime: venue.closing_time.slice(0, 5),
    amenities: venue.amenities,
    photos: venue.photos,
    payoutType: venue.payout_type,
    payoutNumber: venue.payout_number ?? '',
    payoutAccountRef: venue.payout_account_ref ?? '',
    playersPerSide: venue.players_per_side ?? null,
    placeId: venue.place_id ?? null,
    address: venue.address ?? null,
    lat: venue.lat ?? null,
    lng: venue.lng ?? null,
    directionsNote: venue.directions_note ?? '',
  };
}

export default function VenueEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [venue, setVenue] = useState<Venue | null>(null);
  const [photosNow, setPhotosNow] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { venue } = await venuesApi.get(id);
        setVenue(venue);
        setPhotosNow(venue.photos.length);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not load this venue.');
      }
    })();
  }, [id]);

  useBreadcrumb(venue ? [{ label: 'Home', href: '/owner' }, { label: 'Venues', href: '/owner/venues' }, { label: venue.name, href: `/owner/venues/${id}` }, { label: 'Edit' }] : null);

  async function handleSubmit(form: VenueFormValue): Promise<boolean> {
    const input = venueInputFromForm(form);
    if (!input) {
      setSaveError(form.payoutType && !form.payoutNumber.trim() ? 'Add the payout number, or remove payout details.' : 'Fill in the name, area, sport and both prices.');
      return false;
    }
    setSaveError(null);
    setSaving(true);
    try {
      const { venue } = await venuesApi.update(id, input);
      setVenue(venue);
      return true;
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save your changes.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await venuesApi.remove(id);
      router.replace('/owner/venues');
    } catch (err) {
      setDeleting(false);
      setDeleteError(err instanceof Error ? err.message : 'Could not delete this venue.');
    }
  }

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!venue) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  // The "we'll add photos for you" offer: only while there are none, or once it's been paid for.
  const showAssist = photosNow === 0 || !!venue.photo_assist_requested_at;

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title} numberOfLines={2}>
            {venue.name}
          </Text>
          <Text style={styles.subtitle}>Changes show to players as soon as you save.</Text>
        </View>
        <LinkButton href={`/owner/venues/${id}` as any} label="View venue" style={{ alignSelf: 'center' }} />
      </View>

      {venue.status === 'pending' && <Text style={styles.note}>Waiting for Kicko to approve this venue. You can keep editing meanwhile.</Text>}
      {venue.status === 'suspended' && <Text style={[styles.note, styles.noteBad]}>Suspended: hidden from players. Contact Kicko to get it back online.</Text>}

      <VenueForm
        ownerId={venue.owner_id}
        initial={formValueFromVenue(venue)}
        submitLabel="Save"
        loading={saving}
        error={saveError}
        onSubmit={handleSubmit}
        onChange={(f) => setPhotosNow(f.photos.length)}
        afterPhotos={
          showAssist ? (
            <View style={styles.assist}>
              <PhotoAssistCard venueId={venue.id} requested={!!venue.photo_assist_requested_at} onConfirmed={setVenue} />
            </View>
          ) : null
        }
      />

      <View style={styles.danger}>
        <Text style={styles.dangerTitle}>Delete this venue</Text>
        {!confirmingDelete ? (
          <>
            <Text style={styles.dangerSub}>Takes it off Kicko. You can't delete it while it has upcoming games, refunds or payouts. Past bookings and payment records are kept.</Text>
            <Pressable onPress={() => setConfirmingDelete(true)} style={styles.dangerBtn}>
              <Text style={styles.dangerBtnText}>Delete venue…</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.dangerSub}>Delete “{venue.name}”? Players won't see it any more, and only Kicko can bring it back.</Text>
            <View style={styles.confirmRow}>
              <Pressable onPress={handleDelete} disabled={deleting} style={styles.confirmBtn}>
                <Text style={styles.confirmBtnText}>{deleting ? 'Deleting…' : 'Yes, delete it'}</Text>
              </Pressable>
              <Pressable onPress={() => setConfirmingDelete(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Keep it</Text>
              </Pressable>
            </View>
          </>
        )}
        {deleteError && <Text style={styles.error}>{deleteError}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 8 },

  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 18 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },
  viewLink: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent, marginTop: 8 },
  note: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text, backgroundColor: colors.surface2, padding: 12, borderRadius: radius.md, marginBottom: 18, overflow: 'hidden' },
  noteBad: { color: colors.danger },

  assist: { marginBottom: 12 },

  danger: { marginTop: 36, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(196,69,63,0.35)', gap: 6 },
  dangerTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  dangerSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, lineHeight: 18 },
  dangerBtn: { alignSelf: 'flex-start', marginTop: 6, borderWidth: 1.5, borderColor: colors.danger, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 16 },
  dangerBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.danger },
  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  confirmBtn: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  confirmBtnText: { fontFamily: fonts.sansBold, fontSize: 13, color: '#fff' },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 12 },
  cancelText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
