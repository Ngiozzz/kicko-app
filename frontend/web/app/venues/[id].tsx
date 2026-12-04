import { useEffect, useMemo, useState } from 'react';
import { VenueMap } from '../../src/components/VenueMap';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import Head from 'expo-router/head';
import { colors, fonts, radius } from '@kicko/shared';
import { publicVenuesApi, PublicVenue, BookedSlot } from '../../src/lib/venuesApi';
import { usePublicVenueReviews } from '../../src/lib/usePublicVenueReviews';
import { SportIcon, Sport } from '../../src/components/SportIcon';
import { StarRating } from '../../src/components/StarRating';
import { ReviewCard, ReviewListPanel, LoadMoreButton } from '../../src/components/ReviewList';
import { hourSlots, localDate } from '../../src/lib/slots';
import { TimePicker, TimeRange, hhmm, hourStates, rangeFromParams, useNow, validRange } from '../../src/components/TimePicker';
import { DatePicker, isPickableDate, shortDateLabel } from '../../src/components/DatePicker';
import { WebNav } from '../../src/components/WebNav';
import { VenuePhotos } from '../../src/components/VenuePhotos';
import { withRole } from '../../src/lib/withRole';
import { KickoLoader } from '../../src/components/KickoLoader';

// Public (no login) venue page — see app/player/explore/[id].tsx for the
// logged-in equivalent this was adapted from. Same venue info/availability/
// reviews display, but no booking form, split-session flow, or "leave a
// review" form — all of that needs a real player session. The page itself
// never asks for an account: the visitor browses, picks a time, and only
// meets sign-up after pressing "Book". Fed from /api/public/venues*, which never
// returns owner_id/payout_* (see backend/src/controllers/public.controller.ts).
//
// A visitor can still pick a time range here; the pick rides through
// sign-in (?next=/player/explore/:id?date=&hour=&hours=) so the booking
// page opens with that range already selected.

export default function PublicVenueDetail() {
  const { id, date: dateParam, hour: hourParam, hours: hoursParam } = useLocalSearchParams<{ id: string; date?: string; hour?: string; hours?: string }>();
  const { width } = useWindowDimensions();
  // Phone widths: one photo instead of the photo grid, tighter padding.
  const narrow = width < 760;

  const [venue, setVenue] = useState<PublicVenue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => (isPickableDate(dateParam) ? dateParam : localDate(new Date())));
  const [booked, setBooked] = useState<BookedSlot[] | null>(null);
  // Picked game as start and end hour, the way people say it: "starts at
  // 11, ends at 13" → { start: 11, end: 13 }, 2 hours. `ended` is false
  // right after the first tap (a 1-hour default) while we wait for the
  // player to tap the time it ends. The hour chips on /venues send ?hour=.
  const [range, setRange] = useState<TimeRange | null>(() => (isPickableDate(dateParam) ? rangeFromParams(hourParam, hoursParam) : null));
  const [reviewsOpen, setReviewsOpen] = useState(false);

  const { reviews, average, count, hasMore, loading: reviewsLoading, loaded: reviewsLoaded, loadMore } = usePublicVenueReviews(id);

  useEffect(() => {
    if (!id) return;
    publicVenuesApi
      .get(id)
      .then(({ venue }) => setVenue(venue))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load venue.'));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setBooked(null);
    publicVenuesApi
      .availability(id, selectedDate)
      .then(({ booked }) => setBooked(booked))
      .catch(() => setBooked([]));
  }, [id, selectedDate]);

  const slots = useMemo(() => (venue ? hourSlots(venue.opening_time, venue.closing_time) : []), [venue]);
  // Live clock: hours black out on their own as they start (see TimePicker).
  const now = useNow();
  const states = booked ? hourStates(selectedDate, slots, booked, now) : [];
  const upcoming = states.filter((s) => !s.past);
  const openCount = upcoming.filter((s) => !s.taken).length;
  const bookedCount = upcoming.length - openCount;
  // Ignore a game that's no longer bookable (an hour got taken, or started while the page sat open).
  const picked = validRange(range, states);
  const pickedHours = picked ? picked.end - picked.start : 0;
  const choosingEnd = !!picked && !picked.ended;
  const closeHour = venue ? Number(venue.closing_time.slice(0, 2)) : 0;
  const dayLabel = shortDateLabel(selectedDate);
  const dayPhrase = dayLabel === 'Today' || dayLabel === 'Tomorrow' ? dayLabel.toLowerCase() : `on ${dayLabel}`;

  // Sends the visitor back to *this* venue's real booking page after
  // they sign in/up, instead of dumping them on the generic player
  // home — see resolveNext in roleRoute.ts for how sign-in/sign-up
  // consume it. The booking page reads date/hour/hours to keep the pick
  // (hour = start, hours = length).
  const bookingNext = id ? `/player/explore/${id}?date=${selectedDate}${picked ? `&hour=${picked.start}&hours=${pickedHours}` : ''}` : undefined;
  // Book assumes a returning player (sign-in, "Welcome back"); new players
  // tap "Create an account" there, which carries the same next along.
  const signInHref = withRole('/sign-in', 'player', bookingNext);

  if (error) {
    return (
      <ScrollView style={styles.root}>
        <WebNav next={bookingNext} menuOnly />
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      </ScrollView>
    );
  }

  if (!venue) {
    return (
      <ScrollView style={styles.root}>
        <WebNav next={bookingNext} menuOnly />
        <View style={styles.center}>
          <KickoLoader inline />
        </View>
      </ScrollView>
    );
  }

  const title = `${venue.name} — ${venue.sport} in ${venue.location} | Kicko`;
  const description = `Book ${venue.name} in ${venue.location} from KES ${venue.price_off_peak.toLocaleString()}/hr on Kicko.${count > 0 ? ` Rated ${average}/5 from ${count} review${count === 1 ? '' : 's'}.` : ''}`;

  // The summary comes last, once a date and time are picked: the journey
  // reads top to bottom (date → time → what you picked → Book), above the
  // reviews. Nothing shows here until there's a pick to summarise.
  const bookingCard = picked && (
    <View style={[styles.section, styles.bookingCard]}>
      <View style={styles.pickSummary}>
        <Text style={styles.pickLabel}>Your booking · {dayLabel}</Text>
        <Text style={styles.pickValue}>
          From {hhmm(picked.start)} to {hhmm(picked.end)}
        </Text>
        <Text style={styles.pickMeta}>
          {pickedHours} {pickedHours === 1 ? 'hour' : 'hours'} · KES {(venue.price_peak * pickedHours).toLocaleString()}
        </Text>
        <Text style={styles.pickHint}>{choosingEnd ? 'Longer game? Tap the time it ends.' : 'To change it, tap a new start time.'}</Text>
      </View>
      {/* Account creation happens on the next screen, at the point of
          booking — nothing on this page asks for details up front. */}
      <Link href={signInHref as any} asChild>
        <Pressable style={styles.btn}>
          <Text style={styles.btnText}>
            Book {hhmm(picked.start)}–{hhmm(picked.end)}
          </Text>
        </Pressable>
      </Link>
      <Text style={styles.cardFoot}>Pay with M-Pesa · service fee shown at checkout</Text>
    </View>
  );

  return (
    <ScrollView style={styles.root}>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
      </Head>
      <WebNav next={bookingNext} menuOnly />

      <View style={[styles.page, narrow && styles.pageNarrow]}>
        <View style={styles.layout}>
          <View style={styles.mainCol}>
            <VenuePhotos photos={venue.photos} sport={venue.sport as Sport} narrow={narrow} venueName={venue.name} />

            <Text style={styles.venueName}>{venue.name}</Text>
            <View style={styles.venueMeta}>
              <Text style={styles.venueMetaText}>{venue.location}</Text>
              <Text style={styles.venueMetaText}>·</Text>
              <View style={styles.venueMetaSport}>
                <SportIcon sport={venue.sport as Sport} size={14} />
                <Text style={[styles.venueMetaText, styles.capitalize]}>{venue.sport}</Text>
              </View>
            </View>
            {count > 0 && (
              <View style={styles.ratingRow}>
                <StarRating value={average} size={14} />
                <Text style={styles.venueMetaText}>
                  {Number(average).toFixed(1)} · {count} review{count === 1 ? '' : 's'}
                </Text>
              </View>
            )}
            <Text style={styles.priceLine}>
              KES {venue.price_peak.toLocaleString()} <Text style={styles.priceUnit}>/ hour</Text>
            </Text>

            {venue.amenities.length > 0 && (
              <View style={styles.amenities}>
                {venue.amenities.map((a) => (
                  <Text key={a} style={styles.amenity}>
                    {a}
                  </Text>
                ))}
              </View>
            )}
            <VenueMap venue={venue} />


            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Pick a date</Text>
              <DatePicker
                value={selectedDate}
                onChange={(date) => {
                  setSelectedDate(date);
                  setRange(null);
                }}
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Pick a time</Text>
              {booked === null ? (
                <KickoLoader inline />
              ) : slots.length === 0 ? (
                <Text style={styles.emptyText}>This venue hasn't set its opening hours.</Text>
              ) : (
                <>
                  {/* The headline number: how many bookable hours are left on this date. */}
                  <View style={[styles.openBanner, openCount === 0 && styles.openBannerNone]}>
                    <Text style={[styles.openNum, openCount === 0 && styles.openNumNone]}>{openCount}</Text>
                    <View style={styles.openCopy}>
                      <Text style={styles.openLabel}>
                        {openCount === 1 ? 'hour' : 'hours'} open {dayPhrase}
                      </Text>
                      <Text style={styles.openSub}>
                        {openCount === 0
                          ? `${upcoming.length === 0 ? 'The day is over here.' : 'Fully booked.'} Pick another date.`
                          : `${bookedCount > 0 ? `${bookedCount} already booked · ` : ''}${!picked ? 'Tap the time your game starts' : choosingEnd ? 'Now tap the time it ends' : 'Tap a new start time to change'}`}
                      </Text>
                    </View>
                  </View>
                  <TimePicker date={selectedDate} states={states} closeHour={closeHour} value={range} onChange={setRange} now={now} />
                </>
              )}
            </View>

            {bookingCard}

            <View style={styles.section}>
              {/* Collapsed by default — the page is about picking a time. */}
              <Pressable
                onPress={() => setReviewsOpen((o) => !o)}
                disabled={count === 0}
                accessibilityRole="button"
                accessibilityState={{ expanded: reviewsOpen }}
                style={styles.reviewsHead}
              >
                <Text style={[styles.sectionTitle, styles.reviewsTitle]}>Reviews</Text>
                {count > 0 ? (
                  <>
                    <StarRating value={average} size={13} />
                    <Text style={styles.reviewsCount}>
                      {Number(average).toFixed(1)} · {count}
                    </Text>
                    <View style={reviewsOpen && styles.chevronOpen}>
                      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                        <Path d="M6 9l6 6 6-6" stroke={colors.textSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                    </View>
                  </>
                ) : (
                  <Text style={styles.reviewsCount}>None yet</Text>
                )}
              </Pressable>
              {reviewsOpen && count > 0 && (
                <View style={styles.reviewsBody}>
                  {!reviewsLoaded ? (
                    <KickoLoader inline />
                  ) : (
                    <>
                      <ReviewListPanel>
                        {reviews.map((r) => (
                          <ReviewCard key={r.id} review={r} />
                        ))}
                      </ReviewListPanel>
                      {hasMore && <LoadMoreButton onPress={loadMore} loading={reviewsLoading} />}
                    </>
                  )}
                </View>
              )}
            </View>
          </View>

        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { maxWidth: 1160, width: '100%', alignSelf: 'center', padding: 32, paddingBottom: 90 },
  pageNarrow: { padding: 20, paddingBottom: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  // One column at every width: the page reads top to bottom as the
  // booking journey, so there's no side card to pair it with.
  layout: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  mainCol: { width: '100%' },


  venueName: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 6 },
  venueMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  venueMetaSport: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  venueMetaText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  capitalize: { textTransform: 'capitalize' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },

  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10, marginBottom: 26 },
  amenity: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  section: { marginBottom: 30 },
  sectionTitle: { fontFamily: fonts.serifMedium, fontSize: 17, color: colors.text, marginBottom: 14 },


  openBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 18, marginBottom: 16 },
  openBannerNone: { backgroundColor: colors.surface, borderColor: colors.border, marginBottom: 0 },
  openNum: { fontFamily: fonts.serif, fontSize: 44, lineHeight: 48, fontWeight: '700', color: colors.accent },
  openNumNone: { color: colors.textSoft },
  openCopy: { flex: 1 },
  openLabel: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text },
  openSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  bookingCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, padding: 20 },
  priceLine: { fontFamily: fonts.serif, fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 4 },
  priceUnit: { fontFamily: fonts.sans, fontSize: 13.5, fontWeight: '400', color: colors.textSoft },
  pickSummary: { marginBottom: 16 },
  pickLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginBottom: 2 },
  pickValue: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.text },
  pickMeta: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text, marginTop: 4 },
  pickHint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 6 },

  reviewsHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  reviewsTitle: { marginBottom: 0, flex: 1 },
  reviewsCount: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  reviewsBody: { paddingTop: 16 },
  cardFoot: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, textAlign: 'center', marginTop: 12 },

  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center' },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
});
