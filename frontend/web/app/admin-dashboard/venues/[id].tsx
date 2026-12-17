import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { adminApi, AdminVenue, isDeletedVenue } from '../../../src/lib/adminApi';
import { useVenueReviews } from '../../../src/lib/useVenueReviews';
import { Sport } from '../../../src/components/SportIcon';
import { StarRating } from '../../../src/components/StarRating';
import { ReviewCard, LoadMoreButton } from '../../../src/components/ReviewList';
import { VenuePhotos } from '../../../src/components/VenuePhotos';
import { VenuePhotoGallery } from '../../../src/components/owner/VenuePhotoGallery';
import { useBreadcrumb } from '../../../src/lib/breadcrumbContext';
import { useIsMobile } from '../../../src/lib/useIsMobile';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { LinkButton } from '../../../src/components/ui';

// Admin → one venue. Photos, who submitted it and when, the decision
// (approve / reject or suspend with a reason / back to review / delete,
// each behind its own confirm), paid photo help with the editor right there,
// the listing details, the owner with contact buttons, and reviews with
// flagged ones first.
// Gone: four action buttons side by side at the top, the stat-card details,
// the 📷 emoji.

const KTZ = 'Africa/Nairobi';
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: KTZ, day: 'numeric', month: 'short', year: 'numeric' });

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.startsWith('0') ? `254${d.slice(1)}` : d;
}

type Panel = null | 'approve' | 'suspend' | 'pending' | 'delete' | 'photos';

export default function AdminVenueDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const isMobile = useIsMobile();
  const [venue, setVenue] = useState<AdminVenue | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const { reviews, average, count, hasMore, loading: reviewsLoading, loaded: reviewsLoaded, loadMore, removeLocal, replaceLocal } = useVenueReviews(id);

  useEffect(() => {
    adminApi
      .getVenue(id)
      .then(({ venue }) => {
        setVenue(venue);
        setPhotos(venue.photos);
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Could not load this venue.'));
  }, [id]);

  useBreadcrumb(venue ? [{ label: 'Dashboard', href: '/admin-dashboard' }, { label: 'Venues', href: '/admin-dashboard/venues' }, { label: venue.name }] : null);

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!venue) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  function open(p: Panel) {
    setError(null);
    setNotice(null);
    setReason('');
    setPanel(panel === p ? null : p);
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

  const setStatus = (status: 'verified' | 'suspended' | 'pending', why?: string) =>
    run(async () => {
      if (status === 'suspended' && !why?.trim()) throw new Error('Say why, so the owner knows what to fix.');
      const { venue: v } = await adminApi.setVenueStatus(venue.id, status, why?.trim());
      setVenue(v);
      setPanel(null);
      setNotice(status === 'verified' ? 'Approved. Players can book it now.' : status === 'pending' ? 'Moved back to review. Players can’t book it until it’s approved again.' : 'Suspended. Players can’t book it, and the owner can see your reason.');
    });
  const savePhotos = () =>
    run(async () => {
      const { venue: v } = await adminApi.setVenuePhotos(venue.id, photos);
      setVenue(v);
      setPhotos(v.photos);
      setPanel(null);
      setNotice('Photos saved.');
    });
  const remove = () =>
    run(async () => {
      await adminApi.deleteVenue(venue.id);
      router.replace('/admin-dashboard/venues');
    });

  async function reviewAction(reviewId: string, kind: 'remove' | 'dismiss') {
    setReviewBusy(reviewId);
    setError(null);
    try {
      if (kind === 'remove') {
        await adminApi.deleteReview(reviewId);
        removeLocal(reviewId);
      } else {
        const { review } = await adminApi.dismissReviewFlag(reviewId);
        replaceLocal(review);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this review.');
    } finally {
      setReviewBusy(null);
    }
  }

  const pending = venue.status === 'pending';
  const deleted = isDeletedVenue(venue);
  const photosChanged = JSON.stringify(photos) !== JSON.stringify(venue.photos);
  const sortedReviews = [...reviews].sort((a, b) => Number(!!b.flagged_at) - Number(!!a.flagged_at));
  const flagged = reviews.filter((r) => r.flagged_at).length;
  const owner = venue.owner;

  const actionRow = ({ p, title, sub, danger, last }: { p: Panel; title: string; sub: string; danger?: boolean; last?: boolean }) => (
    <Pressable onPress={() => open(p)} style={[styles.action, !(last && panel !== p) && styles.sep]}>
      <View style={styles.flex}>
        <Text style={[styles.actionTitle, danger && styles.red]}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Text style={styles.chev}>{panel === p ? '⌃' : '›'}</Text>
    </Pressable>
  );

  const confirm = ({ text, label, onPress, danger, children, last }: { text: string; label: string; onPress: () => void; danger?: boolean; children?: React.ReactNode; last?: boolean }) => (
    <View style={[styles.panel, !last && styles.sep]}>
      <Text style={styles.panelText}>{text}</Text>
      {children}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.panelActions}>
        <Pressable onPress={onPress} disabled={busy} style={[danger ? styles.dangerBtn : styles.primary, busy && styles.disabled]}>
          <Text style={danger ? styles.dangerText : styles.primaryText}>{busy ? '…' : label}</Text>
        </Pressable>
        <Pressable onPress={() => setPanel(null)} style={styles.ghost}>
          <Text style={styles.ghostText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.page}>
      <VenuePhotos photos={venue.photos} sport={venue.sport as Sport} narrow={isMobile} venueName={venue.name} />

      <View style={styles.head}>
        <Text style={[styles.status, pending ? styles.statusWarn : venue.status === 'suspended' ? styles.statusBad : styles.statusGood]}>
          {pending ? 'Waiting for review' : deleted ? 'Deleted' : venue.status === 'suspended' ? 'Suspended' : 'Live'}
        </Text>
        <Text style={styles.title}>{venue.name}</Text>
        <Text style={styles.meta}>
          <Text style={styles.cap}>{venue.sport}</Text> · {venue.location}
        </Text>
        <Text style={styles.meta}>Submitted {dateOf(venue.created_at)}</Text>
      </View>

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {deleted && <Text style={styles.sub}>Hidden from players and the owner. Its bookings and payment records are kept.</Text>}
      {venue.status === 'suspended' && !deleted && venue.rejection_reason && (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>Reason given to the owner</Text>
          <Text style={styles.reasonText}>{venue.rejection_reason}</Text>
        </View>
      )}

      {/* Decision */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>{pending ? 'Your decision' : 'Status'}</Text>
        {pending && <Text style={styles.sub}>Check the photos, area and prices look real. If you're not sure, call the owner first.</Text>}
        {error && panel === null && <Text style={styles.error}>{error}</Text>}
        <View style={styles.list}>
          {venue.status !== 'verified' && actionRow({ p: 'approve', title: pending ? 'Approve' : 'Make live again', sub: 'Players can find and book it' })}
          {panel === 'approve' && confirm({ text: `${venue.name} goes live for players straight away.`, label: 'Approve', onPress: () => setStatus('verified') })}

          {venue.status !== 'suspended' && actionRow({ p: 'suspend', title: pending ? 'Reject' : 'Suspend', sub: 'Hide it from players and tell the owner why', danger: true })}
          {panel === 'suspend' && (
            confirm({
              text: 'The owner sees this reason, so make it something they can fix.',
              label: pending ? 'Reject' : 'Suspend',
              onPress: () => setStatus('suspended', reason),
              danger: true,
              children: (
              <TextInput
                multiline
                numberOfLines={3}
                placeholder="e.g. The photos don't match the address. Please upload photos of the actual pitch."
                placeholderTextColor={colors.textSoft}
                value={reason}
                onChangeText={setReason}
                style={styles.textarea}
              />
              ),
            })
          )}

          {!pending && actionRow({ p: 'pending', title: 'Move back to review', sub: "Take it off for players until it's checked again" })}
          {panel === 'pending' && confirm({ text: "Players won't be able to book it until someone approves it again.", label: 'Move to review', onPress: () => setStatus('pending') })}

          {!deleted && actionRow({ p: 'delete', title: 'Delete venue', sub: 'Takes it off Kicko and keeps its records', danger: true, last: true })}
          {panel === 'delete' && confirm({ text: `Delete ${venue.name}? It disappears for players and its owner. You can bring it back from this page.`, label: 'Yes, delete', onPress: remove, danger: true, last: true })}
        </View>
      </View>

      {/* Photos */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Photos</Text>
          {panel !== 'photos' && (
            <LinkButton onPress={() => open('photos')} label={venue.photos.length ? 'Edit photos' : 'Add photos'} />
          )}
        </View>
        {venue.photo_assist_requested_at && (
          <View style={styles.assist}>
            <Text style={styles.assistTitle}>The owner paid KES 500 for us to add photos</Text>
            <Text style={styles.sub}>Paid {dateOf(venue.photo_assist_requested_at)}. Upload them here once you have them.</Text>
          </View>
        )}
        {panel === 'photos' ? (
          <View style={[styles.card, styles.pad]}>
            <VenuePhotoGallery ownerId={venue.owner_id} photos={photos} onChange={setPhotos} />
            {error && <Text style={styles.error}>{error}</Text>}
            <View style={styles.panelActions}>
              <Pressable onPress={savePhotos} disabled={busy || !photosChanged} style={[styles.primary, (busy || !photosChanged) && styles.disabled]}>
                <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Save photos'}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setPhotos(venue.photos);
                  setPanel(null);
                }}
                style={styles.ghost}
              >
                <Text style={styles.ghostText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Text style={styles.sub}>{venue.photos.length ? `${venue.photos.length} of 5 photos.` : 'No photos yet.'}</Text>
        )}
      </View>

      {/* Details */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Listing</Text>
        <View style={styles.card}>
          <View style={styles.kv}>
            <Text style={styles.k}>Open</Text>
            <Text style={styles.v}>
              {venue.opening_time.slice(0, 5)}–{venue.closing_time.slice(0, 5)} every day
            </Text>
          </View>
          <View style={styles.kv}>
            <Text style={styles.k}>Peak price</Text>
            <Text style={styles.v}>KES {venue.price_peak.toLocaleString()}/hr</Text>
          </View>
          <View style={[styles.kv, venue.amenities.length === 0 && styles.kvLast]}>
            <Text style={styles.k}>Off-peak price</Text>
            <Text style={styles.v}>KES {venue.price_off_peak.toLocaleString()}/hr</Text>
          </View>
          {venue.amenities.length > 0 && (
            <View style={styles.chips}>
              {venue.amenities.map((a) => (
                <Text key={a} style={styles.chip}>
                  {a}
                </Text>
              ))}
            </View>
          )}
        </View>
      </View>

      {/* Owner */}
      <View style={styles.section}>
        <Text style={styles.secTitle}>Owner</Text>
        {owner ? (
          <View style={styles.card}>
            <Link href={`/admin-dashboard/users/${owner.id}` as any} asChild>
              <Pressable style={StyleSheet.flatten([styles.ownerRow, styles.sep])}>
                <View style={styles.flex}>
                  <Text style={styles.ownerName}>{owner.name}</Text>
                  <Text style={styles.sub}>{[owner.email, owner.phone].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            </Link>
            <View style={styles.contact}>
              {owner.phone && (
                <Pressable onPress={() => Linking.openURL(`tel:${owner.phone}`)} style={styles.contactBtn}>
                  <Text style={styles.contactText}>Call</Text>
                </Pressable>
              )}
              {owner.phone && (
                <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(owner.phone!)}`)} style={styles.contactBtn}>
                  <Text style={styles.contactText}>WhatsApp</Text>
                </Pressable>
              )}
              <Pressable onPress={() => Linking.openURL(`mailto:${owner.email}`)} style={styles.contactBtn}>
                <Text style={styles.contactText}>Email</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Text style={styles.sub}>No owner on file.</Text>
        )}
      </View>

      {/* Reviews */}
      <View style={styles.section}>
        <View style={styles.secHead}>
          <Text style={styles.secTitle}>Reviews</Text>
          {count > 0 && (
            <View style={styles.rating}>
              <StarRating value={average} size={13} />
              <Text style={styles.sub}>
                {average.toFixed(1)} · {count}
              </Text>
            </View>
          )}
        </View>
        {flagged > 0 && (
          <Text style={styles.flagNote}>
            {flagged} flagged {flagged === 1 ? 'review' : 'reviews'} to look at
          </Text>
        )}
        {!reviewsLoaded ? (
          <KickoLoader inline />
        ) : reviews.length === 0 ? (
          <Text style={styles.sub}>No reviews yet.</Text>
        ) : (
          <View style={[styles.card, styles.pad]}>
            {sortedReviews.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                actions={
                  <View style={styles.reviewActions}>
                    {r.flagged_at && (
                      <LinkButton onPress={() => reviewAction(r.id, 'dismiss')} disabled={reviewBusy === r.id} label={reviewBusy === r.id ? '…' : 'Keep it'} />
                    )}
                    <LinkButton onPress={() => reviewAction(r.id, 'remove')} disabled={reviewBusy === r.id} variant="danger" label={reviewBusy === r.id ? '…' : 'Remove'} />
                  </View>
                }
              />
            ))}
            {hasMore && <LoadMoreButton onPress={loadMore} loading={reviewsLoading} />}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 820 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 10 },
  notice: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, backgroundColor: colors.accentSoft, padding: 12, borderRadius: radius.md, overflow: 'hidden', marginTop: 14 },
  flex: { flex: 1, minWidth: 0 },
  cap: { textTransform: 'capitalize' },
  red: { color: colors.danger },
  sub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1, lineHeight: 17 },
  link: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent },
  chev: { fontSize: 18, color: colors.textSoft },
  sep: { borderBottomWidth: 1, borderColor: colors.border },

  head: { marginTop: 16, gap: 2 },
  status: { alignSelf: 'flex-start', fontFamily: fonts.sansBold, fontSize: 11.5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden', marginBottom: 6 },
  statusWarn: { backgroundColor: colors.accent, color: colors.accentText },
  statusBad: { backgroundColor: colors.danger, color: '#fff' },
  statusGood: { backgroundColor: colors.accentSoft, color: colors.text },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  reasonBox: { marginTop: 14, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.danger, gap: 3 },
  reasonLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.danger },
  reasonText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, lineHeight: 19 },

  section: { marginTop: 26, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14 },
  actionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  panel: { padding: 14, backgroundColor: colors.bg },
  panelText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 19, marginBottom: 12 },
  panelActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  textarea: { minHeight: 84, fontFamily: fonts.sans, fontSize: 14, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginBottom: 12, textAlignVertical: 'top' },
  primary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  primaryText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  dangerBtn: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  dangerText: { fontFamily: fonts.sansBold, fontSize: 14, color: '#fff' },
  ghost: { paddingVertical: 11, paddingHorizontal: 12 },
  ghostText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  disabled: { opacity: 0.5 },

  assist: { padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, gap: 2 },
  assistTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },

  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14 },
  pad: { paddingVertical: 14, gap: 12 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: colors.border },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  v: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 12 },
  chip: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.surface2, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },

  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  ownerName: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  contact: { flexDirection: 'row', gap: 8, paddingVertical: 12 },
  contactBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border },
  contactText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },

  rating: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagNote: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accentText, backgroundColor: colors.accent, padding: 10, borderRadius: radius.md, overflow: 'hidden' },
  reviewActions: { flexDirection: 'row', gap: 14 },
});
