import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { venuesApi, Venue } from '../../../src/lib/venuesApi';
import { bookingsApi, Booking } from '../../../src/lib/bookingsApi';
import { managersApi, Manager } from '../../../src/lib/managersApi';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { kenyaToday, localDate } from '../../../src/lib/slots';

// Owner → Venues: one card per venue with what an owner checks at a glance —
// is it live, who runs it, how busy is it today, how is it rated, what does
// it charge. Every number is real (the old page hard-coded "0 bookings
// today" and a "Pending approvals" card that had nothing behind it).
// Gone: the four stat cards, the Self-run/Manager-run tabs (the card says
// who runs it), the 🔑 emoji, the "Manage" button inside a card that is
// already a link.

// "1,000–1,500" (off-peak–peak), or one number when they're the same.
function priceRange(v: Venue): string {
  const lo = Math.min(v.price_off_peak, v.price_peak);
  const hi = Math.max(v.price_off_peak, v.price_peak);
  return lo === hi ? lo.toLocaleString() : `${lo.toLocaleString()}–${hi.toLocaleString()}`;
}

export default function OwnerVenues() {
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { venues } = await venuesApi.list();
      setVenues(venues);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your venues.');
    }
    // Extras for the cards; the list still shows if either fails.
    bookingsApi
      .venue()
      .then(({ bookings }) => setBookings(bookings))
      .catch(() => {});
    managersApi
      .list()
      .then(({ managers }) => setManagers(managers))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const today = kenyaToday();
  const gamesToday = (id: string) => bookings.filter((b) => b.venue_id === id && b.status !== 'cancelled' && localDate(new Date(b.start_at)) === today).length;
  const runBy = (id: string) => managers.filter((m) => m.venue_id === id && !m.suspended).map((m) => m.name.trim().split(/\s+/)[0]);

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.title}>Your venues</Text>
          {venues && venues.length > 0 && (
            <Text style={styles.subtitle}>
              {venues.length} {venues.length === 1 ? 'venue' : 'venues'}
              {venues.some((v) => v.status === 'pending') ? ` · ${venues.filter((v) => v.status === 'pending').length} waiting for approval` : ''}
            </Text>
          )}
        </View>
        <Link href="/owner/venues/new" asChild>
          <Pressable style={styles.btn}>
            <Text style={styles.btnText}>+ Add venue</Text>
          </Pressable>
        </Link>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
      {venues === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}

      {venues && venues.length === 0 && (
        <Link href="/owner/venues/new" asChild>
          <Pressable style={styles.empty}>
            <Text style={styles.emptyTitle}>List your first venue</Text>
            <Text style={styles.emptySub}>Add photos, opening hours and your prices. Players can book as soon as Kicko approves it.</Text>
            <Text style={styles.emptyCta}>Add a venue ›</Text>
          </Pressable>
        </Link>
      )}

      <View style={styles.grid}>
        {venues?.map((v) => {
          const n = gamesToday(v.id);
          const mgrs = runBy(v.id);
          return (
            <Link key={v.id} href={`/owner/venues/${v.id}` as any} asChild>
              <Pressable style={styles.card}>
                <View style={[styles.photo, !v.photos[0] && styles.photoNone]}>
                  {v.photos[0] ? (
                    <Image source={{ uri: v.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  ) : (
                    <View style={styles.noPhoto}>
                      <SportIcon sport={v.sport as Sport} size={22} />
                      <Text style={styles.noPhotoText}>No photos yet. Players book more when they can see the pitch.</Text>
                    </View>
                  )}
                  {v.photos.length > 1 && <Text style={styles.photoCount}>{v.photos.length} photos</Text>}
                </View>

                <View style={styles.body}>
                  {v.status !== 'verified' && (
                    <Text style={[styles.status, v.status === 'suspended' ? styles.statusBad : styles.statusWarn]}>{v.status === 'suspended' ? 'Suspended' : 'Waiting for approval'}</Text>
                  )}
                  <Text style={styles.name} numberOfLines={1}>
                    {v.name}
                  </Text>
                  <View style={styles.meta}>
                    <SportIcon sport={v.sport as Sport} size={13} />
                    <Text style={styles.metaText} numberOfLines={1}>
                      <Text style={styles.cap}>{v.sport}</Text> · {v.location}
                    </Text>
                  </View>

                  <View style={styles.facts}>
                    <View style={styles.fact}>
                      <Text style={[styles.factValue, n > 0 && styles.factAccent]}>{n}</Text>
                      <Text style={styles.factLabel}>{n === 1 ? 'game today' : 'games today'}</Text>
                    </View>
                    <View style={[styles.fact, styles.factMid]}>
                      <Text style={styles.factValue}>{v.review_count > 0 ? `★ ${v.avg_rating.toFixed(1)}` : '—'}</Text>
                      <Text style={styles.factLabel}>{v.review_count > 0 ? `${v.review_count} ${v.review_count === 1 ? 'review' : 'reviews'}` : 'No reviews'}</Text>
                    </View>
                    <View style={styles.fact}>
                      <Text style={styles.factValue}>{priceRange(v)}</Text>
                      <Text style={styles.factLabel}>KES per hour</Text>
                    </View>
                  </View>

                  <View style={styles.foot}>
                    <Text style={styles.runBy} numberOfLines={1}>
                      {mgrs.length > 0 ? `Run by ${mgrs.join(', ')}` : 'You run this venue'}
                    </Text>
                    <Text style={styles.open}>Open ›</Text>
                  </View>
                  {v.status === 'pending' && <Text style={styles.note}>Players can't book it until Kicko approves it.</Text>}
                </View>
              </Pressable>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 1100 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },

  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.danger, marginBottom: 12 },

  empty: { padding: 18, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: colors.surface, gap: 4 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  emptyCta: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent, marginTop: 8 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: { flexGrow: 1, flexBasis: 300, maxWidth: 520, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },

  photo: { height: 150, backgroundColor: colors.surface2, overflow: 'hidden' },
  photoNone: { height: 'auto' as any },
  noPhoto: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  noPhotoText: { flex: 1, fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  status: { alignSelf: 'flex-start', marginBottom: 6, fontFamily: fonts.sansBold, fontSize: 11.5, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  statusWarn: { backgroundColor: colors.accent, color: colors.accentText },
  statusBad: { backgroundColor: colors.danger, color: '#fff' },
  photoCount: { position: 'absolute', right: 10, bottom: 10, fontFamily: fonts.sansSemiBold, fontSize: 11, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },

  body: { padding: 14, gap: 2 },
  name: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  cap: { textTransform: 'capitalize' },

  facts: { flexDirection: 'row', marginTop: 12, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  fact: { flex: 1, alignItems: 'center' },
  factMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  factValue: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text },
  factAccent: { color: colors.accent },
  factLabel: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textSoft, marginTop: 1 },

  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 10 },
  runBy: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },
  open: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accent },
  note: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 6 },
});
