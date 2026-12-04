import { getSportContent } from '../content/sportContent';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Head from 'expo-router/head';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { exploreApi, publicVenuesApi, PublicVenue, VenueBookedSlot } from '../lib/venuesApi';
import { SportIcon, Sport } from './SportIcon';
import { NumberField } from './owner/WebInput';
import { dateOptions, freeHours, hourSlots, slotRange } from '../lib/slots';
import { useClickOutside } from '../lib/useClickOutside';
import { WebNav } from './WebNav';
import { LinkButton } from './ui';
import { InviteOwnerCard } from './InviteOwner';
import { PlaceSearch } from './PlaceSearch';
import { distanceKm, distanceLabel } from '../lib/placesApi';

// The venue list, shared by the public /venues page and the signed-in
// player's Explore tab (review P2.1), so the two can't drift apart. Built
// around the question a player actually has: "where can I play on <day>,
// and at what time?" Pick a day at the top and every card shows that day's
// free hours; tapping one opens the venue on that day.
//   mode="public": own page chrome (scroll view, nav, SEO head), links to
//     /venues/:id, data from the no-login endpoints.
//   mode="player": sits inside PlayerShell (which already has the top bar
//     saying "Explore"), links to /player/explore/:id, data from the
//     signed-in endpoints.

type SortKey = 'recommended' | 'price_asc' | 'price_desc';
const SORT_LABEL: Record<SortKey, string> = {
  recommended: 'Most free times',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
};

const PHONE = 600;
const MAX_CHIPS = 4;
// Most games are after work, so the chips favour evening hours when free.
const EVENING_FROM = 17;
function chipHours(free: number[]): number[] {
  const evening = free.filter((h) => h >= EVENING_FROM);
  const rest = free.filter((h) => h < EVENING_FROM).reverse();
  return [...evening, ...rest].slice(0, MAX_CHIPS).sort((a, b) => a - b);
}

// Owners type amenities freely, so the same thing turns up spelled two ways
// ("Floodlit" / "Floodlights"). Shown and filtered under one name.
const AMENITY_ALIASES: Record<string, string> = { floodlit: 'Floodlights', floodlight: 'Floodlights', 'flood lights': 'Floodlights' };
function amenityName(a: string): string {
  const key = a.trim().toLowerCase();
  return AMENITY_ALIASES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

function hourLabel(h: number) {
  return `${String(h).padStart(2, '0')}:00`;
}

function money(n: number) {
  return n.toLocaleString('en-KE');
}

function FilterIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round">
      <Path d="M4 6h16M7 12h10M10 18h4" />
    </Svg>
  );
}

function PinGlyph({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <Path d="M12 12.2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />
    </Svg>
  );
}

function SearchGlyph({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round">
      <Path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.35-4.35" />
    </Svg>
  );
}

// free: bookable hours that day (null while loading). dayOver: no hours
// left at all because they've passed, as opposed to every hour being booked.
// km: distance from the "near me" point, when one is set and the venue is pinned.
type VenueRow = { venue: PublicVenue; free: number[] | null; dayOver: boolean; km: number | null };

function hoursLeft(v: PublicVenue, date: string): number {
  const now = Date.now();
  return hourSlots(v.opening_time, v.closing_time).filter((h) => slotRange(date, h).start.getTime() >= now).length;
}

function VenueCard({
  row,
  date,
  dayLabel,
  compact,
  onTomorrow,
  base,
}: {
  row: VenueRow;
  date: string;
  dayLabel: string;
  compact: boolean;
  onTomorrow: () => void;
  base: string;
}) {
  const { venue, free, dayOver, km } = row;
  const [hovered, setHovered] = useState(false);
  const open = (hour?: number) =>
    router.push(`${base}/${venue.id}?date=${date}${hour !== undefined ? `&hour=${hour}` : ''}` as any);
  const amenities = Array.from(new Set(venue.amenities.map(amenityName))).slice(0, 2);
  const samePrice = venue.price_off_peak === venue.price_peak;
  const dayWord = dayLabel === 'Today' || dayLabel === 'Tomorrow' ? dayLabel.toLowerCase() : `on ${dayLabel}`;

  return (
    <Pressable
      onPress={() => open()}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[styles.card, hovered && styles.cardHovered, free?.length === 0 && styles.cardMuted]}
      accessibilityRole="link"
      accessibilityLabel={`${venue.name}, ${venue.sport} in ${venue.location}`}
    >
      <View style={[styles.thumb, compact && styles.thumbCompact]}>
        {venue.photos[0] ? (
          <Image
            source={{ uri: venue.photos[0] }}
            style={[StyleSheet.absoluteFill, styles.thumbImage, hovered && styles.thumbImageHovered] as any}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.thumbPlaceholder}>
            <SportIcon sport={venue.sport as Sport} size={compact ? 52 : 64} />
          </View>
        )}
        <View style={styles.sportBadge}>
          <SportIcon sport={venue.sport as Sport} size={13} color="#fff" />
          <Text style={styles.sportBadgeText}>{venue.sport}</Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {venue.name}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaText} numberOfLines={1}>
            {venue.location}
          </Text>
          {km !== null && (
            <>
              <Text style={styles.metaDot}>·</Text>
              <Text style={styles.metaDistance}>{distanceLabel(km)}</Text>
            </>
          )}
          {venue.review_count > 0 && (
            <>
              <Text style={styles.metaDot}>·</Text>
              <Text style={styles.metaRating}>★ {venue.avg_rating.toFixed(1)}</Text>
              <Text style={styles.metaText}>({venue.review_count})</Text>
            </>
          )}
        </View>

        <View style={styles.priceRow}>
          <Text style={styles.price}>
            KES {money(venue.price_off_peak)}
            {samePrice ? '' : `–${money(venue.price_peak)}`}
            <Text style={styles.priceUnit}> /hr</Text>
          </Text>
          {!samePrice && <Text style={styles.priceNote}>off-peak to peak</Text>}
        </View>
        {amenities.length > 0 && <Text style={styles.amenities}>{amenities.join(' · ')}</Text>}

        <View style={styles.freeBlock}>
          {free === null ? (
            <Text style={styles.freeLabel}>Checking free times…</Text>
          ) : free.length === 0 && dayOver ? (
            <View style={styles.dayOverRow}>
              <Text style={styles.fullLabel}>No more times today</Text>
              <LinkButton onPress={onTomorrow} label="See tomorrow" />
            </View>
          ) : free.length === 0 ? (
            <Text style={styles.fullLabel}>Fully booked {dayWord}</Text>
          ) : (
            <>
              <Text style={styles.freeLabel}>
                Free {dayWord} · {free.length} slot{free.length === 1 ? '' : 's'}
              </Text>
              <View style={styles.chips}>
                {chipHours(free).map((h) => (
                  <Pressable key={h} onPress={() => open(h)} style={({ hovered: chipHovered }: any) => [styles.chip, chipHovered && styles.chipHovered]}>
                    <Text style={styles.chipText}>{hourLabel(h)}</Text>
                  </Pressable>
                ))}
                {free.length > MAX_CHIPS && (
                  <Pressable onPress={() => open()} style={styles.chipMore}>
                    <Text style={styles.chipMoreText}>+{free.length - MAX_CHIPS} more</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function FiltersPanel({
  phone,
  amenitiesList,
  selectedAmenities,
  toggleAmenity,
  priceMin,
  priceMax,
  setPriceMin,
  setPriceMax,
  sortBy,
  setSortBy,
  onClear,
  onClose,
  resultCount,
}: {
  phone: boolean;
  amenitiesList: string[];
  selectedAmenities: string[];
  toggleAmenity: (a: string) => void;
  priceMin: string;
  priceMax: string;
  setPriceMin: (v: string) => void;
  setPriceMax: (v: string) => void;
  sortBy: SortKey;
  setSortBy: (k: SortKey) => void;
  onClear: () => void;
  onClose: () => void;
  resultCount: number;
}) {
  const body = (
    <View style={[styles.panel, phone && styles.panelSheet]}>
      {phone && <View style={styles.sheetHandle} />}
      <Text style={styles.panelHeading}>Sort by</Text>
      <View style={styles.optionRow}>
        {(Object.keys(SORT_LABEL) as SortKey[]).map((key) => (
          <Pressable key={key} onPress={() => setSortBy(key)} style={[styles.option, sortBy === key && styles.optionActive]}>
            <Text style={[styles.optionText, sortBy === key && styles.optionTextActive]}>{SORT_LABEL[key]}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.panelHeading}>Price per hour (KES)</Text>
      <View style={styles.panelRow}>
        <View style={styles.panelHalf}>
          <NumberField label="Min" placeholder="0" value={priceMin} onChangeText={setPriceMin} />
        </View>
        <View style={styles.panelHalf}>
          <NumberField label="Max" placeholder="Any" value={priceMax} onChangeText={setPriceMax} />
        </View>
      </View>
      {priceMin !== '' && priceMax !== '' && Number(priceMin) > Number(priceMax) && <Text style={styles.panelWarn}>The minimum is higher than the maximum, so nothing matches.</Text>}

      {amenitiesList.length > 0 && (
        <>
          <Text style={styles.panelHeading}>Amenities</Text>
          <View style={styles.optionRow}>
            {amenitiesList.map((a) => {
              const active = selectedAmenities.includes(a);
              return (
                <Pressable key={a} onPress={() => toggleAmenity(a)} style={[styles.option, active && styles.optionActive]}>
                  <Text style={[styles.optionText, active && styles.optionTextActive]}>
                    {active ? '✓ ' : ''}
                    {a}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      <View style={styles.panelFoot}>
        <Pressable onPress={onClear}>
          <Text style={styles.panelClear}>Clear all</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.panelDoneBtn}>
          <Text style={styles.panelDoneText}>
            Show {resultCount} venue{resultCount === 1 ? '' : 's'}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  if (!phone) return body;
  // A Modal, not a fixed View: the sheet is rendered at the top of the page,
  // so it stays pinned to the screen and above the tab bar. Inside the
  // scrolling content it moved with the scroll and slid under the tab bar,
  // because that scroll container has a transform.
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close filters" />
        {body}
      </View>
    </Modal>
  );
}

// team: a team's Explore. Same list, but only venues the team can book
// (squad sports, the team's sport if it has one) and links into the team's
// own venue pages, where bookings are made for the team.
export function VenueBrowser({ mode, team }: { mode: 'public' | 'player'; team?: { id: string; name: string; sport: string | null } }) {
  const api = mode === 'public' ? publicVenuesApi : exploreApi;
  const base = mode === 'public' ? '/venues' : team ? `/player/teams/${team.id}/explore` : '/player/explore';
  const { width } = useWindowDimensions();
  const phone = width < PHONE;

  const [venues, setVenues] = useState<PublicVenue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sport, setSport] = useState<string>('all');
  const dates = useMemo(dateOptions, []);
  const [date, setDate] = useState(dates[0].date);
  const [booked, setBooked] = useState<VenueBookedSlot[] | null>(null);

  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortKey>('recommended');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // "Near me": the point venues are sorted from. Location is only asked for
  // when the player taps Near me; if they say no (or it fails), they type
  // their area instead.
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [askArea, setAskArea] = useState(false);
  const [areaText, setAreaText] = useState('');

  function nearMe() {
    if (origin) {
      setOrigin(null);
      return;
    }
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      setAskArea(true);
      return;
    }
    setLocating(true);
    geo.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setAskArea(false);
        setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'you' });
      },
      () => {
        setLocating(false);
        setAskArea(true);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  }


  useEffect(() => {
    api
      .list()
      .then(({ venues }) => setVenues(team ? venues.filter((v) => getSportContent(v.sport).bookingMode === 'squad' && (!team.sport || v.sport === team.sport)) : venues))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load venues.'));
  }, [api, team?.id, team?.sport]);

  // One request per day for every venue's bookings; free hours are worked out here.
  useEffect(() => {
    let cancelled = false;
    setBooked(null);
    api
      .availabilityForDate(date)
      .then(({ booked }) => !cancelled && setBooked(booked))
      .catch(() => !cancelled && setBooked([]));
    return () => {
      cancelled = true;
    };
  }, [date, api]);

  const sports = useMemo(() => Array.from(new Set((venues ?? []).map((v) => v.sport))), [venues]);
  const amenitiesList = useMemo(
    () => Array.from(new Set((venues ?? []).flatMap((v) => v.amenities.map(amenityName)))).sort(),
    [venues]
  );

  function toggleAmenity(a: string) {
    setSelectedAmenities((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  }
  function clearFilters() {
    setPriceMin('');
    setPriceMax('');
    setSelectedAmenities([]);
    setSortBy('recommended');
  }

  const rows: VenueRow[] = useMemo(() => {
    if (!venues) return [];
    const q = query.trim().toLowerCase();
    const min = priceMin ? Number(priceMin) : null;
    const max = priceMax ? Number(priceMax) : null;
    const list = venues
      .filter((v) => {
        if (sport !== 'all' && v.sport !== sport) return false;
        if (q && !v.name.toLowerCase().includes(q) && !v.location.toLowerCase().includes(q)) return false;
        if (min !== null && v.price_peak < min) return false;
        if (max !== null && v.price_off_peak > max) return false;
        const names = v.amenities.map(amenityName);
        if (selectedAmenities.length > 0 && !selectedAmenities.every((a) => names.includes(a))) return false;
        return true;
      })
      .map((venue) => ({
        venue,
        free: booked === null ? null : freeHours(venue.opening_time, venue.closing_time, date, booked.filter((b) => b.venue_id === venue.id)),
        dayOver: hoursLeft(venue, date) === 0,
        km: origin && venue.lat != null && venue.lng != null ? distanceKm(origin, { lat: venue.lat, lng: venue.lng }) : null,
      }));

    // Near me: nearest first; venues not pinned on the map yet go last.
    if (origin && sortBy === 'recommended') list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    else if (sortBy === 'price_asc') list.sort((a, b) => a.venue.price_off_peak - b.venue.price_off_peak);
    else if (sortBy === 'price_desc') list.sort((a, b) => b.venue.price_off_peak - a.venue.price_off_peak);
    else list.sort((a, b) => (b.free?.length ?? 0) - (a.free?.length ?? 0));
    return list;
  }, [venues, query, sport, priceMin, priceMax, selectedAmenities, sortBy, booked, date, origin]);

  const activeFilterCount = (priceMin || priceMax ? 1 : 0) + selectedAmenities.length + (sortBy !== 'recommended' ? 1 : 0);
  const dayLabel = dates.find((d) => d.date === date)?.label ?? 'Today';
  const withFree = rows.filter((r) => r.free && r.free.length > 0).length;

  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const filtersRef = useClickOutside<HTMLDivElement>(filtersOpen && !phone, closeFilters);

  const body = (
      <View style={[styles.page, phone && styles.pagePhone, mode === 'player' && styles.pageInApp]}>
        {/* In the app the top bar already says "Explore", so no second title (P2.2). */}
        {mode === 'public' && <Text style={[styles.title, phone && styles.titlePhone]}>Find a place to play</Text>}
        <Text style={[styles.subtitle, mode === 'player' && styles.subtitleInApp]}>
          {team ? `Pick a day to see free times. Anything you book here is for ${team.name}.` : 'Pick a day to see the free times at every venue.'}
        </Text>

        {/* Day strip: the main control on this page */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stripScroll} contentContainerStyle={styles.strip}>
          {dates.map((d) => {
            const active = d.date === date;
            return (
              <Pressable key={d.date} onPress={() => setDate(d.date)} style={[styles.dayPill, active && styles.dayPillActive]}>
                <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>{d.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <SearchGlyph color={colors.textSoft} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search venue or area"
              placeholderTextColor={colors.textSoft}
              style={styles.searchInput}
            />
          </View>
          <Pressable
            onPress={nearMe}
            style={[styles.filterBtn, origin && styles.filterBtnActive]}
            accessibilityLabel={origin ? 'Stop sorting by distance' : 'Sort venues by distance from me'}
          >
            <PinGlyph color={origin ? colors.accent : colors.text} />
            {!phone && <Text style={[styles.filterBtnText, origin && styles.filterBtnTextActive]}>{locating ? 'Finding you…' : 'Near me'}</Text>}
          </Pressable>
          <View style={styles.filterWrap} ref={filtersRef as any}>
            <Pressable
              onPress={() => setFiltersOpen((o) => !o)}
              style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]}
              accessibilityLabel="Filters"
            >
              <FilterIcon color={activeFilterCount > 0 ? colors.accent : colors.text} />
              {!phone && <Text style={[styles.filterBtnText, activeFilterCount > 0 && styles.filterBtnTextActive]}>Filters</Text>}
              {activeFilterCount > 0 && (
                <View style={styles.filterCount}>
                  <Text style={styles.filterCountText}>{activeFilterCount}</Text>
                </View>
              )}
            </Pressable>
            {filtersOpen && (
              <FiltersPanel
                phone={phone}
                amenitiesList={amenitiesList}
                selectedAmenities={selectedAmenities}
                toggleAmenity={toggleAmenity}
                priceMin={priceMin}
                priceMax={priceMax}
                setPriceMin={setPriceMin}
                setPriceMax={setPriceMax}
                sortBy={sortBy}
                setSortBy={setSortBy}
                onClear={clearFilters}
                onClose={closeFilters}
                resultCount={rows.length}
              />
            )}
          </View>
        </View>

        {askArea && !origin && (
          <View style={styles.areaBox}>
            <PlaceSearch
              kind="area"
              label="Where are you? Type your area"
              placeholder="e.g. Kilimani"
              value={areaText}
              onText={setAreaText}
              autoFocus
              onPick={(p) => {
                setOrigin({ lat: p.lat, lng: p.lng, label: p.name });
                setAskArea(false);
              }}
            />
          </View>
        )}
        {origin && (
          <View style={styles.originRow}>
            <Text style={styles.originText}>Nearest to {origin.label} first</Text>
            <LinkButton
              variant="quiet"
              label="Clear"
              onPress={() => {
                setOrigin(null);
                setAreaText('');
              }}
            />
          </View>
        )}

        {/* Sports: one scrolling row, never wraps */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stripScroll} contentContainerStyle={styles.strip}>
          {['all', ...sports].map((s) => {
            const active = sport === s;
            return (
              <Pressable key={s} onPress={() => setSport(s)} style={[styles.sportPill, active && styles.sportPillActive]}>
                {s !== 'all' && <SportIcon sport={s as Sport} size={16} color={active ? colors.accentText : colors.accent} />}
                <Text style={[styles.sportPillText, active && styles.sportPillTextActive]}>{s === 'all' ? 'All sports' : s}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {booked && rows.length > 0 && rows.every((r) => r.dayOver) ? (
          <View style={styles.resultsOver}>
            <Text style={[styles.results, { marginTop: 0, marginBottom: 0 }]}>Today’s playing hours are over.</Text>
            <LinkButton onPress={() => setDate(dates[1].date)} label="See tomorrow’s free times" />
          </View>
        ) : (
        <Text style={styles.results}>
          {venues === null
            ? ' '
            : `${rows.length} venue${rows.length === 1 ? '' : 's'}${booked ? ` · ${withFree} with free times ${dayLabel === 'Today' || dayLabel === 'Tomorrow' ? dayLabel.toLowerCase() : `on ${dayLabel}`}` : ''}`}
        </Text>
        )}

        {venues === null && !error && (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
        {error && <Text style={styles.error}>{error}</Text>}
        {venues && rows.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No venues match</Text>
            <Text style={styles.emptyText}>Try another sport or area, or clear your filters.</Text>
          </View>
        )}
        {venues && rows.length === 0 && query.trim().length >= 2 && (
          <InviteOwnerCard venueName={query.trim()} />
        )}

        <View style={styles.grid}>
          {rows.map((row) => (
            <VenueCard key={row.venue.id} row={row} date={date} dayLabel={dayLabel} compact={phone} onTomorrow={() => setDate(dates[1].date)} base={base} />
          ))}
        </View>
      </View>
  );

  if (mode === 'player') return body;
  return (
    <ScrollView style={styles.root}>
      <Head>
        <title>Browse sports venues in Kenya | Kicko</title>
        <meta name="description" content="See free slots and book football, rugby, basketball, tennis, padel and volleyball venues near you on Kicko." />
      </Head>
      <WebNav menuOnly />
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { maxWidth: 1160, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingTop: 36, paddingBottom: 90 },
  pagePhone: { paddingHorizontal: 16, paddingTop: 24 },
  // Inside PlayerShell: the shell already pads the page.
  pageInApp: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 24, maxWidth: undefined },

  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 40, color: colors.text },
  titlePhone: { fontSize: 28, lineHeight: 34 },
  subtitle: { fontFamily: fonts.sans, fontSize: 15, color: colors.textSoft, marginTop: 6, marginBottom: 20 },
  subtitleInApp: { marginTop: 0, marginBottom: 14 },

  stripScroll: { flexGrow: 0, marginHorizontal: -4 },
  strip: { gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  dayPill: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dayPillActive: { backgroundColor: colors.text, borderColor: colors.text },
  dayPillText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft, whiteSpace: 'nowrap' } as any,
  dayPillTextActive: { color: colors.bg },

  searchRow: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 12, zIndex: 10 },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.text, paddingVertical: 12, outlineStyle: 'none' } as any,

  filterWrap: { position: 'relative' },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterBtnActive: { borderColor: colors.accent },
  filterBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  filterBtnTextActive: { color: colors.accent },
  filterCount: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  filterCountText: { fontFamily: fonts.sansBold, fontSize: 11, color: colors.accentText },

  panel: {
    position: 'absolute',
    top: 54,
    right: 0,
    width: 360,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 20,
    zIndex: 40,
    boxShadow: '0 16px 40px rgba(0,0,0,0.32)',
  } as any,
  panelSheet: {
    position: 'absolute',
    top: 'auto',
    left: 0,
    right: 0,
    bottom: 0,
    width: 'auto',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingBottom: 28,
    maxHeight: '88%',
    overflowY: 'auto',
  } as any,
  sheetOverlay: { flex: 1 },
  panelWarn: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger, marginTop: 6 },
  sheetBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 14 },
  panelHeading: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft, marginTop: 6, marginBottom: 10 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  option: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  optionActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  optionText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  optionTextActive: { color: colors.accent },
  panelRow: { flexDirection: 'row', gap: 12 },
  panelHalf: { flex: 1 },
  panelFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  panelClear: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  panelDoneBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  panelDoneText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accentText },

  sportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  sportPillActive: { backgroundColor: colors.accent },
  sportPillText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, textTransform: 'capitalize', whiteSpace: 'nowrap' } as any,
  sportPillTextActive: { color: colors.accentText },

  resultsOver: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, marginTop: 18, marginBottom: 14 },
  results: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 18, marginBottom: 14 },

  loading: { paddingVertical: 40, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 16 },
  empty: { paddingVertical: 40, alignItems: 'center', gap: 6 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  emptyText: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, textAlign: 'center' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  card: {
    flexGrow: 1,
    flexBasis: 300,
    maxWidth: 560,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    cursor: 'pointer',
    transitionProperty: 'transform, box-shadow, border-color',
    transitionDuration: '0.2s',
    transitionTimingFunction: 'ease',
  } as any,
  cardHovered: { transform: [{ translateY: -3 }], borderColor: colors.accent, boxShadow: '0 14px 30px rgba(0,0,0,0.28)' } as any,
  cardMuted: { opacity: 0.7 },

  thumb: { height: 150, backgroundColor: colors.surface2, overflow: 'hidden' },
  thumbCompact: { height: 118 },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundImage: `radial-gradient(circle at 50% 55%, ${colors.accentSoft}, transparent 65%)`,
  } as any,
  thumbImage: { transitionProperty: 'transform', transitionDuration: '0.35s', transitionTimingFunction: 'ease' } as any,
  thumbImageHovered: { transform: [{ scale: 1.05 }] } as any,
  sportBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(20,22,26,0.7)',
    borderRadius: radius.pill,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  sportBadgeText: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: '#fff', textTransform: 'capitalize' },

  cardBody: { padding: 16, gap: 4 },
  cardTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, flexShrink: 1 },
  metaDot: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  metaDistance: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  areaBox: { maxWidth: 420, marginBottom: 4 },
  originRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  originText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent },
  metaRating: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.accent },

  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  price: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  priceUnit: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  priceNote: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  amenities: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  freeBlock: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  freeLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  dayOverRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tomorrowLink: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accent, paddingVertical: 6 },
  fullLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, paddingVertical: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipHovered: { borderColor: colors.text },
  chipText: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accent, fontVariant: ['tabular-nums'] },
  chipMore: { paddingVertical: 7, paddingHorizontal: 10, justifyContent: 'center' },
  chipMoreText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
});
