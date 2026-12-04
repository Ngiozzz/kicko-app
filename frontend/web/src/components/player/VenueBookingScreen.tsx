import { useEffect, useMemo, useState } from 'react';
import { VenueMap } from '../VenueMap';
import { directionsUrl } from '../../lib/placesApi';
import { Linking, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { apiFetch } from '@kicko/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { exploreApi, Venue, BookedSlot } from '../../lib/venuesApi';
import { bookingsApi, paymentsApi, Booking, Payment, SplitFormat, isPending } from '../../lib/bookingsApi';
import { usePaymentPolling, isLivePayment, PAYMENT_TIMEOUT_MESSAGE } from '../../lib/usePaymentPolling';
import { sessionsApi } from '../../lib/sessionsApi';
import { teamsApi, Team } from '../../lib/teamsApi';
import { settingsApi, computeServiceFee, computeSessionSplit, ServiceFeeTier } from '../../lib/settingsApi';
import { reviewsApi } from '../../lib/reviewsApi';
import { useVenueReviews } from '../../lib/useVenueReviews';
import { getSportContent } from '../../content/sportContent';
import { SportIcon, Sport } from '../../components/SportIcon';
import { StarRating, StarRatingInput } from '../../components/StarRating';
import { ReviewCard, ReviewListPanel, LoadMoreButton } from '../../components/ReviewList';
import { hourSlots, localDate, slotRange } from '../../lib/slots';
import { DatePicker, isPickableDate, shortDateLabel } from '../../components/DatePicker';
import { VenuePhotos } from '../../components/VenuePhotos';
import { TimePicker, TimeRange, hhmm, hourStates, rangeFromParams, useNow, validRange } from '../../components/TimePicker';
import { KickoLoader } from '../../components/KickoLoader';
import { PushPrompt } from './PushPrompt';
import { LinkButton } from '../ui';
import { MPESA_CODE_FONT } from '../../lib/mpesaCode';

// Admin-editable via /admin-dashboard/settings — this is only a preview
// before submitting; the server recomputes and is the source of truth for
// what's actually charged. Defaults match platform_settings' own defaults
// so the preview is correct even before the fetch below resolves.
const DEFAULT_SERVICE_FEE_TIERS: ServiceFeeTier[] = [
  { max: 99.99, fee: 10 },
  { max: 999.99, fee: 20 },
  { max: 1999.99, fee: 50 },
  { max: null, fee: 100 },
];

type Stage = 'form' | 'stk' | 'success';

const nairobiDay = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' });
const nairobiTime = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false });
// Squad sports: solo, 'team' (one team playing among itself) or 'split'
// (versus: home and away sides). Pair sports: solo or 'split' (split booking).
type BookingMode = 'solo' | 'split' | 'team';

// The signed-in venue + booking page. Used by the player's Explore
// (/player/explore/:id) and, with teamId, by a team's Explore
// (/player/teams/:id/explore/:venueId): the same journey, except every
// booking is for that team (Team game or Versus, the squad invited).
export function VenueBookingScreen({ venueId, teamId: fixedTeamId }: { venueId?: string; teamId?: string } = {}) {
  // date/hour arrive from the public venue page's "Sign in to book 18:00"
  // handoff (via ?next=) so the slot the visitor picked is still picked.
  const params = useLocalSearchParams<{ id: string; open?: string; team?: string; date?: string; hour?: string; hours?: string }>();
  const { open, date: dateParam, hour: hourParam, hours: hoursParam } = params;
  const id = venueId ?? params.id;
  const teamParam = fixedTeamId ?? params.team;
  const teamMode = Boolean(fixedTeamId);
  const router = useRouter();

  const [venue, setVenue] = useState<Venue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => (isPickableDate(dateParam) ? dateParam : localDate(new Date())));
  const [booked, setBooked] = useState<BookedSlot[] | null>(null);
  // The picked game (start + end hour) — same tap rules as the public venue
  // page, see TimePicker. Starts from the ?hour=&hours= handoff, if any.
  const [range, setRange] = useState<TimeRange | null>(() => (isPickableDate(dateParam) ? rangeFromParams(hourParam, hoursParam) : null));
  const [phone, setPhone] = useState('');
  const [mode, setMode] = useState<BookingMode>('solo');
  const [splitFormat, setSplitFormat] = useState<SplitFormat>('singles');
  const [partnerPhones, setPartnerPhones] = useState<string[]>(['']);
  // Per-slot: leave that "other player" spot open for any Kicko player to
  // claim instead of naming a specific phone number.
  const [partnerOpen, setPartnerOpen] = useState<boolean[]>([false]);
  // Squad sports only (match_sessions) — private (default) is invite-only,
  // same as every session before this existed; open is publicly listed
  // under "Open Sessions" and joinable with no invite at all.
  const [isOpenSession, setIsOpenSession] = useState(false);
  // Purely descriptive game-type for squad sports played in more than one
  // shape (rugby: sevens/fifteens/touch) — see sportContent.ts#SessionFormat.
  const [sessionFormat, setSessionFormat] = useState<string | null>(null);
  // Teams this player can set up games for (captain or organiser).
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('form');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [mpesaCode, setMpesaCode] = useState<string | null>(null);
  const [serviceFeeTiers, setServiceFeeTiers] = useState<ServiceFeeTier[]>(DEFAULT_SERVICE_FEE_TIERS);
  // How long before kick-off the match code appears (admin setting).
  const [codeShowMinutes, setCodeShowMinutes] = useState(15);

  const [reviewsOpen, setReviewsOpen] = useState(false);
  const { width } = useWindowDimensions();
  const narrow = width < 760;

  // Pre-fill the M-Pesa number from the player's profile, if they've set one.
  useEffect(() => {
    apiFetch<{ user: { phone: string | null } }>('/api/account/me')
      .then(({ user }) => user.phone && setPhone((cur) => cur || user.phone!))
      .catch(() => {});
  }, []);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const { reviews, average, count, eligibleBookingId, hasMore, loading: reviewsLoading, loaded: reviewsLoaded, loadMore, refresh: refreshReviews } = useVenueReviews(id);
  // Someone who played here gets the reviews opened, so the review form is in view.
  useEffect(() => {
    if (eligibleBookingId) setReviewsOpen(true);
  }, [eligibleBookingId]);

  useEffect(() => {
    if (!id) return;
    exploreApi
      .get(id)
      .then(({ venue }) => setVenue(venue))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load venue.'));
  }, [id]);

  // Defaults the split format to whichever this sport leads with (doubles
  // for padel, singles for tennis) once we know what venue we're on —
  // the state above has to exist before that's known.
  useEffect(() => {
    if (!venue) return;
    const first = getSportContent(venue.sport).pairFormats[0];
    if (!first) return;
    setSplitFormat(first.key);
    setPartnerPhones(Array(first.totalPlayers - 1).fill(''));
    setPartnerOpen(Array(first.totalPlayers - 1).fill(false));
  }, [venue?.sport]);

  // Same idea for a squad sport's game-type picker (rugby: sevens leads).
  useEffect(() => {
    if (!venue) return;
    setSessionFormat(getSportContent(venue.sport).sessionFormats[0]?.key ?? null);
  }, [venue?.sport]);

  // Arriving here via the Open Sessions tab's "+ Session" picker (?open=1)
  // pre-selects "Split with friends" + the Open toggle, so all that's left
  // is picking a date/time — same createSession call either way.
  useEffect(() => {
    if (!venue || open !== '1') return;
    if (getSportContent(venue.sport).bookingMode !== 'squad') return;
    if (teamParam) return;
    setMode('split');
    setIsOpenSession(true);
  }, [venue?.sport, open, teamParam]);

  // Teams for "Use team X". Arriving from a team's "Set up a game"
  // (?team=) starts on "My team" with that team picked.
  const [teamDisplayName, setTeamDisplayName] = useState<string | null>(null);
  useEffect(() => {
    teamsApi
      .mine()
      .then(({ teams }) => {
        setMyTeams(teams.filter((t) => t.my_status === 'accepted' && t.my_can_organize));
        if (teamParam) setTeamDisplayName(teams.find((t) => t.id === teamParam)?.name ?? null);
      })
      .catch(() => {});
  }, [teamParam]);
  useEffect(() => {
    if (!venue || !teamParam) return;
    if (getSportContent(venue.sport).bookingMode !== 'squad') return;
    setMode('team');
    setTeamId(teamParam);
    setIsOpenSession(false);
  }, [venue?.sport, teamParam]);

  async function submitReview() {
    if (!id || !eligibleBookingId) return;
    setSubmittingReview(true);
    setReviewError(null);
    try {
      await reviewsApi.create(id, { booking_id: eligibleBookingId, rating: reviewRating, comment: reviewComment.trim() || undefined });
      setReviewComment('');
      setReviewRating(5);
      refreshReviews();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not save your review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  useEffect(() => {
    settingsApi
      .get()
      .then(({ settings }) => {
        setServiceFeeTiers(settings.service_fee_tiers);
        setCodeShowMinutes(settings.match_code_show_before_minutes);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    exploreApi
      .availability(id, selectedDate)
      .then(({ booked }) => setBooked(booked))
      .catch(() => setBooked([]));
  }, [id, selectedDate]);

  const slots = useMemo(() => (venue ? hourSlots(venue.opening_time, venue.closing_time) : []), [venue]);
  // Live clock: hours black out on their own as they start (see TimePicker).
  const now = useNow();
  const states = booked ? hourStates(selectedDate, slots, booked, now) : [];
  // Ignore a game that's no longer bookable (an hour got taken, or started while the page sat open).
  const picked = validRange(range, states);
  const hours = picked ? picked.end - picked.start : 0;
  const selectionRange = useMemo(() => {
    if (!picked) return null;
    return { start: slotRange(selectedDate, picked.start).start, end: slotRange(selectedDate, picked.end).start };
  }, [selectedDate, picked?.start, picked?.end]);

  const subtotal = (venue?.price_peak ?? 0) * hours;
  const serviceFee = computeServiceFee(subtotal, serviceFeeTiers);
  const total = subtotal + serviceFee;

  async function submitBooking() {
    if (!venue || !selectionRange) return;
    if (!phone.trim()) {
      setFormError('Enter the phone number to receive the M-Pesa prompt on.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const { booking, payment } = await bookingsApi.create({
        venue_id: venue.id,
        start_at: selectionRange.start.toISOString(),
        end_at: selectionRange.end.toISOString(),
        phone_number: phone.trim(),
        format: sessionFormat ?? undefined,
      });
      setBooking(booking);
      setPayment(payment);
      setStage('stk');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not start this booking.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitSession() {
    if (!venue || !selectionRange) return;
    setFormError(null);
    setSubmitting(true);
    try {
      if (mode === 'team' && !teamId) {
        setFormError('Pick the team that is playing.');
        setSubmitting(false);
        return;
      }
      const { session } = await sessionsApi.create({
        venue_id: venue.id,
        start_at: selectionRange.start.toISOString(),
        end_at: selectionRange.end.toISOString(),
        is_open: mode === 'team' ? false : isOpenSession,
        format: sessionFormat ?? undefined,
        kind: mode === 'team' ? 'team' : 'versus',
        team_id: teamId ?? undefined,
      });
      router.push(`/player/sessions/${session.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not start a match session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitSplitBooking() {
    if (!venue || !selectionRange) return;
    const format = getSportContent(venue.sport).pairFormats.find((f) => f.key === splitFormat);
    if (!format) return;
    if (partnerPhones.some((p, i) => !partnerOpen[i] && !p.trim())) {
      setFormError(`Name each other player's phone number, or mark their spot open.`);
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const { booking } = await bookingsApi.createSplit({
        venue_id: venue.id,
        start_at: selectionRange.start.toISOString(),
        end_at: selectionRange.end.toISOString(),
        format: splitFormat,
        partner_phones: partnerPhones.map((p, i) => (partnerOpen[i] ? null : p.trim())),
      });
      router.push(`/player/bookings/${booking.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not start this booking.');
    } finally {
      setSubmitting(false);
    }
  }

  // Live payments: polled until the payer enters their PIN. Stub payments
  // (local development): run once from the "Simulate" link.
  async function confirmPayment(): Promise<'pending' | void> {
    if (!payment) return;
    setSubmitting(true);
    try {
      const result = await paymentsApi.confirm(payment.id);
      if (isPending(result)) return 'pending';
      setBooking(result.booking);
      setMpesaCode(result.mpesa_receipt ?? null);
      setStage('success');
      // Clear the picked hours and show the slot as taken straight away.
      setRange(null);
      if (id) exploreApi.availability(id, selectedDate).then(({ booked }) => setBooked(booked)).catch(() => {});
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not confirm payment.');
      // A failed live payment releases the slot server-side; let them try again.
      if (isLivePayment(payment)) setStage('form');
    } finally {
      setSubmitting(false);
    }
  }

  usePaymentPolling(stage === 'stk' ? payment : null, confirmPayment, () => setFormError(PAYMENT_TIMEOUT_MESSAGE));

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (!venue) {
    return (
      <View style={styles.center}>
        <KickoLoader inline />
      </View>
    );
  }

  const sportContent = getSportContent(venue.sport);
  const pairFormat = sportContent.pairFormats.find((f) => f.key === splitFormat);
  const splitPreview = computeSessionSplit(subtotal, pairFormat?.totalPlayers ?? 2, serviceFeeTiers);

  const isSquad = sportContent.bookingMode === 'squad';
  // Teams for this sport (or with no sport set), for "Use team X".
  const sportTeams = myTeams.filter((t) => !t.sport || t.sport === venue.sport);
  const pickedTeam = sportTeams.find((t) => t.id === teamId) ?? myTeams.find((t) => t.id === teamId) ?? null;
  // Team mode: myTeams only holds teams this player can book for.
  const canBookForTeam = !teamMode || Boolean(pickedTeam);
  const teamName = pickedTeam?.name ?? teamDisplayName;
  const pickedLabel = picked ? `${shortDateLabel(selectedDate)} · from ${hhmm(picked.start)} to ${hhmm(picked.end)}` : '';
  const splitLine = isSquad ? 'Invite two sides. Everyone pays their own share.' : `${pairFormat?.totalPlayers ?? 2} players, about KES ${splitPreview.perPersonShare.toLocaleString()} each`;

  // "Your booking" — appears once a date and time are picked, right under
  // the time picker and above the reviews, so the page reads top to bottom
  // as the booking journey (same order as the public venue page).
  // Stays up after paying even though the picked hours are cleared.
  const bookingCard = (picked || stage !== 'form') && (
    <View style={[styles.section, styles.bookingCard, stage === 'success' && styles.bookingCardDone]}>
      {stage === 'form' && (
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryEyebrow}>Your booking</Text>
            <Text style={styles.summaryWhen}>{pickedLabel}</Text>
            <Text style={styles.summaryMeta}>
              {hours} {hours === 1 ? 'hour' : 'hours'} · KES {venue.price_peak.toLocaleString()}/hr
            </Text>
          </View>

          {teamMode && (
            <View style={styles.teamBanner}>
              <Text style={styles.teamBannerTitle}>Booking for {teamName ?? 'your team'}</Text>
              <Text style={styles.teamBannerLine}>
                {canBookForTeam ? 'Your squad gets invited. Each player says if they are in, then pays their own share.' : 'Only the captain and organisers can book for the team.'}
              </Text>
            </View>
          )}

          <Text style={styles.fieldLabel}>How are you playing?</Text>
          <View style={styles.payOptions}>
            {!teamMode && <PayOption active={mode === 'solo'} onPress={() => setMode('solo')} title="Just me" line={`You pay KES ${total.toLocaleString()}`} />}
            {isSquad ? (
              <>
                {teamMode && (
                <PayOption
                  active={mode === 'team'}
                  onPress={() => {
                    setMode('team');
                    if (!teamId && sportTeams.length === 1) setTeamId(sportTeams[0].id);
                  }}
                  title={teamMode ? 'Team game' : 'My team'}
                  line={teamMode ? 'Just your team, playing together. The cost is split across the squad.' : 'Your team plays together and splits the cost.'}
                />
                )}
                <PayOption active={mode === 'split'} onPress={() => setMode('split')} title="Versus" line={teamMode ? 'Your team against another side. Everyone pays their own share.' : 'Two sides. Everyone pays their own share.'} />
              </>
            ) : (
              <PayOption active={mode === 'split'} onPress={() => setMode('split')} title="Split with friends" line={splitLine} />
            )}
          </View>
          {!teamMode && isSquad && myTeams.length > 0 && <Text style={styles.help}>Playing with your team? Switch to Team at the top and book it for them.</Text>}

          {/* Game type: rugby sevens/fifteens/touch etc. — solo and squad bookings. */}
          {(mode === 'solo' || isSquad) && sportContent.sessionFormats.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Game type</Text>
              <View style={styles.chipRow}>
                {sportContent.sessionFormats.map((f) => (
                  <Chip key={f.key} active={sessionFormat === f.key} onPress={() => setSessionFormat(f.key)} label={f.label} />
                ))}
              </View>
              {sessionFormat && <Text style={styles.help}>{sportContent.sessionFormats.find((f) => f.key === sessionFormat)?.description}</Text>}
            </>
          )}

          {mode === 'solo' ? (
            <>
              <Text style={styles.fieldLabel}>M-Pesa number</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="0712 345 678"
                placeholderTextColor={colors.textSoft}
                keyboardType="phone-pad"
                inputMode="tel"
                autoComplete="tel"
                style={styles.input}
              />
              <Text style={styles.help}>We'll send the payment prompt to this phone.</Text>

              <View style={styles.breakdown}>
                <Row label={`Pitch, ${hours} ${hours === 1 ? 'hour' : 'hours'}`} value={subtotal} />
                <Row label="Booking fee" value={serviceFee} />
                <Row label="Total" value={total} strong />
              </View>

              {formError && <Text style={styles.error}>{formError}</Text>}
              <Pressable disabled={submitting} onPress={submitBooking} style={[styles.btn, submitting && styles.btnDisabled]}>
                <Text style={styles.btnText}>{submitting ? 'Sending the prompt…' : `Pay KES ${total.toLocaleString()} with M-Pesa`}</Text>
              </Pressable>
            </>
          ) : !isSquad ? (
            <>
              {sportContent.pairFormats.length > 1 && (
                <>
                  <Text style={styles.fieldLabel}>Format</Text>
                  <View style={styles.chipRow}>
                    {sportContent.pairFormats.map((f) => (
                      <Chip
                        key={f.key}
                        active={splitFormat === f.key}
                        label={f.label}
                        onPress={() => {
                          setSplitFormat(f.key);
                          setPartnerPhones(Array(f.totalPlayers - 1).fill(''));
                          setPartnerOpen(Array(f.totalPlayers - 1).fill(false));
                        }}
                      />
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.fieldLabel}>The other players</Text>
              <View style={styles.players}>
                {partnerPhones.map((p, i) => (
                  <View key={i} style={styles.playerRow}>
                    <Text style={styles.playerNum}>Player {i + 2}</Text>
                    {partnerOpen[i] ? (
                      <Text style={styles.openSpot}>Open spot. Any Kicko player can claim it.</Text>
                    ) : (
                      <TextInput
                        value={p}
                        onChangeText={(v) => setPartnerPhones((prev) => prev.map((existing, idx) => (idx === i ? v : existing)))}
                        placeholder="Their phone number"
                        placeholderTextColor={colors.textSoft}
                        keyboardType="phone-pad"
                        inputMode="tel"
                        style={[styles.input, styles.playerInput]}
                      />
                    )}
                    <LinkButton onPress={() => setPartnerOpen((prev) => prev.map((existing, idx) => (idx === i ? !existing : existing)))} variant="quiet" label={partnerOpen[i] ? 'Add a number' : 'Leave open'} />
                  </View>
                ))}
              </View>
              <Text style={styles.help}>Each named player gets a request to accept and pay their share. They need a Kicko account.</Text>

              <View style={styles.breakdown}>
                <Row label="Each player pays" value={splitPreview.perPersonShare} />
                <Row label={`Total, ${pairFormat?.totalPlayers} players`} value={splitPreview.totalTarget} strong />
              </View>

              {formError && <Text style={styles.error}>{formError}</Text>}
              <Pressable disabled={submitting} onPress={submitSplitBooking} style={[styles.btn, submitting && styles.btnDisabled]}>
                <Text style={styles.btnText}>{submitting ? 'Starting…' : 'Send requests to split'}</Text>
              </Pressable>
            </>
          ) : (
            <>
              {mode === 'split' && (
                <>
                  <Text style={styles.fieldLabel}>Who's the other side?</Text>
                  <View style={styles.payOptions}>
                    <PayOption active={!isOpenSession} onPress={() => setIsOpenSession(false)} title="Another team" line={`You send a link to their captain. They can bring their own team.`} />
                    <PayOption active={isOpenSession} onPress={() => setIsOpenSession(true)} title="Anyone" line="Listed under Open Sessions. Any player can join a side." />
                  </View>
                </>
              )}

              {formError && <Text style={styles.error}>{formError}</Text>}
              {(!teamMode || canBookForTeam) && (
                <Pressable disabled={submitting || (mode === 'team' && !teamId)} onPress={submitSession} style={[styles.btn, (submitting || (mode === 'team' && !teamId)) && styles.btnDisabled]}>
                  <Text style={styles.btnText}>
                    {submitting ? 'Starting…' : teamMode ? `Book now and invite ${teamName ?? 'the team'}` : mode === 'team' ? (pickedTeam ? `Invite ${pickedTeam.name}` : 'Pick a team') : pickedTeam ? `Start the game with ${pickedTeam.name}` : 'Start a versus game'}
                  </Text>
                </Pressable>
              )}
              {/* Not sure who can make it: turn this venue and time into a team plan instead of booking now. */}
              {pickedTeam && picked && (
                <Pressable
                  style={styles.askFirst}
                  onPress={() =>
                    router.push(
                      `/player/teams/${pickedTeam.id}/ask?venue=${venue.id}&date=${selectedDate}&hour=${picked.start}&hours=${Math.max(1, picked.end - picked.start)}&kind=${mode === 'team' ? 'team' : 'versus'}` as any,
                    )
                  }
                >
                  <Text style={styles.askFirstTitle}>Ask the team first</Text>
                  <Text style={styles.askFirstLine}>Not sure who can make it? Everyone on {pickedTeam.name} says In or Out. You can offer other times or venues too, then book the one most people can make.</Text>
                </Pressable>
              )}
            </>
          )}
        </>
      )}

      {stage === 'stk' && payment && (
        <View style={styles.stkPanel}>
          <Text style={styles.summaryEyebrow}>Check your phone</Text>
          <Text style={styles.stkTitle}>Enter your M-Pesa PIN</Text>
          <Text style={styles.stkBody}>
            We sent a payment prompt to <Text style={styles.stkStrong}>{payment.phone_number}</Text> for <Text style={styles.stkStrong}>KES {payment.amount.toLocaleString()}</Text>.
          </Text>
          {formError && <Text style={styles.error}>{formError}</Text>}
          {isLivePayment(payment) ? (
            !formError && <Text style={styles.stkBody}>Waiting for M-Pesa to confirm…</Text>
          ) : (
            <LinkButton onPress={confirmPayment} disabled={submitting} variant="quiet" label={submitting ? 'Confirming…' : 'Simulate M-Pesa confirmation'} style={{ alignSelf: 'center' }} />
          )}
        </View>
      )}

      {stage === 'success' && booking && (
        <View style={styles.done}>
          <View style={styles.doneHead}>
            <View style={styles.doneTick}>
              <Text style={styles.doneTickText}>✓</Text>
            </View>
            <Text style={styles.summaryEyebrow}>Booked and paid</Text>
          </View>
          <Text style={[styles.doneTitle, narrow && styles.doneTitleNarrow]}>
            You're playing {['today', 'tomorrow'].includes(shortDateLabel(selectedDate).toLowerCase()) ? shortDateLabel(selectedDate).toLowerCase() : `on ${shortDateLabel(selectedDate)}`}
          </Text>
          <Text style={styles.doneWhen}>
            {nairobiDay(booking.start_at)} · {nairobiTime(booking.start_at)}–{nairobiTime(booking.end_at)}
          </Text>
          <Text style={styles.doneWhere}>
            {venue.name} · {venue.location}
          </Text>

          <View style={styles.donePaid}>
            <Text style={styles.donePaidAmount}>KES {booking.total_amount.toLocaleString()} paid with M-Pesa</Text>
            {mpesaCode ? (
              <Text style={styles.donePaidRef} selectable>
                M-Pesa code <Text style={styles.donePaidCode}>{mpesaCode}</Text>
              </Text>
            ) : (
              payment?.provider_reference && <Text style={styles.donePaidRef}>Ref {payment.provider_reference.replace(/^KCK-/, '').slice(0, 8).toUpperCase()}</Text>
            )}
          </View>

          <View style={styles.nextSteps}>
            <Text style={styles.nextTitle}>What happens next</Text>
            <Text style={styles.nextLine}>
              <Text style={styles.nextNum}>1 </Text>Your match code appears on your booking at{' '}
              <Text style={styles.nextStrong}>{nairobiTime(new Date(new Date(booking.start_at).getTime() - codeShowMinutes * 60000).toISOString())}</Text>.
            </Text>
            <Text style={styles.nextLine}>
              <Text style={styles.nextNum}>2 </Text>Show it to the venue staff when you arrive.
            </Text>
          </View>

          <Pressable style={[styles.btn, styles.btnFull]} onPress={() => router.push(`/player/bookings/${booking.id}` as any)}>
            <Text style={styles.btnText}>See your booking</Text>
          </Pressable>
          <View style={styles.doneLinks}>
            <Pressable
              style={styles.doneChip}
              accessibilityRole="link"
              onPress={() => Linking.openURL(directionsUrl(venue))}
            >
              <Text style={styles.doneChipText}>Directions</Text>
            </Pressable>
            <Pressable
              style={styles.doneChip}
              onPress={() => {
                setStage('form');
                setBooking(null);
                setPayment(null);
                setMpesaCode(null);
              }}
            >
              <Text style={styles.doneChipText}>Book another time</Text>
            </Pressable>
          </View>
          <View style={{ marginTop: 18, alignSelf: 'stretch' }}>
            <PushPrompt context="booked" />
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.page}>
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
          <TimePicker date={selectedDate} states={states} closeHour={Number(venue.closing_time.slice(0, 2))} value={range} onChange={setRange} now={now} />
        )}
        <Text style={styles.slotsHint}>
          {!picked ? 'Tap the time your game starts.' : !picked.ended ? 'Now tap the time it ends.' : 'To change it, tap a new start time.'}
        </Text>
      </View>

      {bookingCard}

      <View style={styles.section}>
        {/* Collapsed by default, like the public venue page — unless the player can leave a review. */}
        <Pressable onPress={() => setReviewsOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: reviewsOpen }} style={styles.reviewsHead}>
          <Text style={[styles.sectionTitle, styles.reviewsTitle]}>Reviews</Text>
          {count > 0 ? (
            <>
              <StarRating value={average} size={13} />
              <Text style={styles.reviewsCount}>
                {Number(average).toFixed(1)} · {count}
              </Text>
            </>
          ) : (
            <Text style={styles.reviewsCount}>None yet</Text>
          )}
          <View style={reviewsOpen && styles.chevronOpen}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path d="M6 9l6 6 6-6" stroke={colors.textSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </Pressable>

        {reviewsOpen && (
          <View style={styles.reviewsBody}>
            {eligibleBookingId && (
              <View style={styles.reviewForm}>
                <Text style={styles.reviewFormLabel}>You played here. How was it?</Text>
                <StarRatingInput value={reviewRating} onChange={setReviewRating} />
                <TextInput
                  value={reviewComment}
                  onChangeText={setReviewComment}
                  placeholder="Tell other players (optional)"
                  placeholderTextColor={colors.textSoft}
                  multiline
                  numberOfLines={2}
                  style={styles.reviewInput}
                />
                {reviewError && <Text style={styles.error}>{reviewError}</Text>}
                <Pressable disabled={submittingReview} onPress={submitReview} style={[styles.reviewSubmitBtn, submittingReview && styles.btnDisabled]}>
                  <Text style={styles.reviewSubmitBtnText}>{submittingReview ? 'Saving…' : 'Post review'}</Text>
                </Pressable>
              </View>
            )}
            {!reviewsLoaded ? (
              <KickoLoader inline />
            ) : reviews.length === 0 ? (
              <Text style={styles.emptyText}>No reviews yet. Play here and be the first.</Text>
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
  );
}

function PayOption({ active, onPress, title, line }: { active: boolean; onPress: () => void; title: string; line: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: active }} style={[styles.payOption, active && styles.payOptionActive]}>
      <View style={[styles.radio, active && styles.radioActive]}>{active && <View style={styles.radioDot} />}</View>
      <View style={styles.payOptionText}>
        <Text style={styles.payOptionTitle}>{title}</Text>
        <Text style={styles.payOptionLine}>{line}</Text>
      </View>
    </Pressable>
  );
}

function Chip({ active, onPress, label }: { active: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: active }} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <View style={[styles.row, strong && styles.rowTotal]}>
      <Text style={strong ? styles.rowTotalText : styles.rowLabel}>{label}</Text>
      <Text style={strong ? styles.rowTotalText : styles.rowValue}>KES {value.toLocaleString()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 12 },

  // One column at every width: the page reads top to bottom as the booking journey.
  page: { width: '100%', maxWidth: 760, alignSelf: 'center' },

  venueName: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 6 },
  venueMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  venueMetaSport: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  venueMetaText: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  capitalize: { textTransform: 'capitalize' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  priceLine: { fontFamily: fonts.serif, fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 4 },
  priceUnit: { fontFamily: fonts.sans, fontSize: 13.5, fontWeight: '400', color: colors.textSoft },

  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10, marginBottom: 26 },
  amenity: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  section: { marginBottom: 30 },
  sectionTitle: { fontFamily: fonts.serifMedium, fontSize: 17, color: colors.text, marginBottom: 14 },
  slotsHint: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 10 },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  // Your booking
  bookingCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.lg, padding: 18 },
  bookingCardDone: { borderColor: colors.good },

  done: { gap: 4 },
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  doneTick: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
  doneTickText: { fontFamily: fonts.sansBold, fontSize: 12, color: '#fff' },
  doneTitle: { fontFamily: fonts.serif, fontSize: 24, color: colors.text },
  doneTitleNarrow: { fontSize: 21 },
  doneWhen: { fontFamily: fonts.serifMedium, fontSize: 16, color: colors.text, marginTop: 4 },
  doneWhere: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  donePaid: { marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  donePaidAmount: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.good },
  donePaidCode: { fontFamily: MPESA_CODE_FONT, fontWeight: '600', color: colors.text, letterSpacing: 0.3 },
  donePaidRef: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.textSoft, letterSpacing: 0.4 },
  nextSteps: { marginTop: 14, gap: 6 },
  nextTitle: { fontFamily: fonts.sansBold, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.textSoft, marginBottom: 2 },
  nextLine: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, lineHeight: 20 },
  nextNum: { fontFamily: fonts.sansBold, color: colors.accent },
  nextStrong: { fontFamily: fonts.sansBold, color: colors.text },
  btnFull: { alignSelf: 'stretch', paddingHorizontal: 20 },
  doneLinks: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  doneChip: { flexGrow: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 16, alignItems: 'center', backgroundColor: colors.bg },
  doneChipText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  summary: { paddingBottom: 14, borderBottomWidth: 1, borderColor: colors.border },
  summaryEyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  summaryWhen: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.text, marginTop: 2 },
  summaryMeta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2 },

  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginTop: 18, marginBottom: 8 },
  help: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, lineHeight: 18, marginTop: 8 },
  linkText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent },

  noTeam: { gap: 6, marginBottom: 4 },
  teamBanner: { padding: 12, borderRadius: 12, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, gap: 2, marginBottom: 4 },
  teamBannerTitle: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  teamBannerLine: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  askFirst: { marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, gap: 2 },
  askFirstTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  askFirstLine: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  payOptions: { gap: 8 },
  payOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  payOptionActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  payOptionText: { flex: 1 },
  payOptionTitle: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text },
  payOptionLine: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  chipTextActive: { color: colors.accentText },

  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text } as any,
  players: { gap: 10 },
  playerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  playerNum: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, width: 62 },
  playerInput: { flex: 1, minWidth: 160 },
  openSpot: { flex: 1, minWidth: 160, fontFamily: fonts.sans, fontSize: 13, color: colors.text, paddingVertical: 12 },

  breakdown: { marginTop: 18, paddingTop: 6, borderTopWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 },
  rowLabel: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  rowValue: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.text },
  rowTotal: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, marginTop: 4 },
  rowTotalText: { fontFamily: fonts.sansBold, fontSize: 15.5, color: colors.text },

  btn: { marginTop: 18, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 15, alignItems: 'center' },
  btnDisabled: { opacity: 0.45 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.accentText },

  stkPanel: { alignItems: 'center', paddingVertical: 8, gap: 4 },
  stkTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  stkBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', lineHeight: 20, marginBottom: 10 },
  stkStrong: { fontFamily: fonts.sansBold, color: colors.text },

  // Reviews
  reviewsHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  reviewsTitle: { marginBottom: 0, flex: 1 },
  reviewsCount: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  reviewsBody: { paddingTop: 16 },
  reviewForm: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 16, marginBottom: 20 },
  reviewFormLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text, marginBottom: 10 },
  reviewInput: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, marginTop: 12, fontFamily: fonts.sans, fontSize: 13.5, color: colors.text, minHeight: 60, textAlignVertical: 'top' },
  reviewSubmitBtn: { alignSelf: 'flex-start', marginTop: 12, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  reviewSubmitBtnText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accentText },
});
