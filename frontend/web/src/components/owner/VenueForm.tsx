import { ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@kicko/shared';
import { Field, LinkButton } from '../ui';
import { PlaceSearch } from '../PlaceSearch';
import { VenuePinEditor } from './VenuePinEditor';
import { SportIcon, Sport } from '../SportIcon';
import { PayoutType, VenueInput } from '../../lib/venuesApi';
import { VenuePhotoGallery } from './VenuePhotoGallery';
import { NumberField, TimeField } from './WebInput';
import { useIsMobile } from '../../lib/useIsMobile';
import { MOBILE_TAB_BAR_HEIGHT } from '../MobileTabBar';

// The venue form, shared by Add venue and Edit venue. Laid out as sections
// (Photos, About, Prices & hours, Amenities, Payouts), each in its own card,
// with sentence-case labels. The save button sits in a bar that sticks to
// the bottom of the screen while the form is on it, and only lights up when
// something has changed.

const SPORTS: { sport: Sport; label: string }[] = [
  { sport: 'football', label: 'Football' },
  { sport: 'basketball', label: 'Basketball' },
  { sport: 'tennis', label: 'Tennis' },
  { sport: 'padel', label: 'Padel' },
  { sport: 'volleyball', label: 'Volleyball' },
  { sport: 'rugby', label: 'Rugby' },
];

const PAYOUT_TYPES: { type: PayoutType; label: string; sub: string }[] = [
  { type: 'phone', label: 'M-Pesa number', sub: 'Straight to a phone' },
  { type: 'paybill', label: 'Paybill', sub: 'Business paybill + account' },
  { type: 'till', label: 'Till number', sub: 'Buy Goods till' },
];

const AMENITIES = [
  'Floodlights',
  'Parking',
  'Changing rooms',
  'Showers',
  'Water refill',
  'Seating',
  'Artificial turf',
  'Equipment rental',
  'Kiosk / snacks',
  'WiFi',
  'First aid kit',
  'Scoreboard',
];
// Older venues were saved with these spellings; treat them as the same thing.
const SAME_AS: Record<string, string> = { floodlit: 'floodlights' };
const amenityKey = (a: string) => {
  const k = a.trim().toLowerCase();
  return SAME_AS[k] ?? k;
};

export type VenueFormValue = {
  name: string;
  location: string;
  sport: Sport | null;
  pricePeak: string;
  priceOffPeak: string;
  openingTime: string;
  closingTime: string;
  amenities: string[];
  photos: string[];
  // Payout details are optional: an owner can add or change these later
  // via Edit venue, so leaving payoutType null never blocks submission.
  payoutType: PayoutType | null;
  payoutNumber: string;
  payoutAccountRef: string;
  // Football only: players a side including the keeper (5, 7, 8-a-side…). null = not set.
  playersPerSide: number | null;
  // Where it is on the map, set by picking the venue in the Google search.
  // All null until picked (older venues, or Google unavailable).
  placeId: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  // "How to find it": the owner's own directions for the last stretch.
  directionsNote: string;
};

const EMPTY: VenueFormValue = {
  name: '',
  location: '',
  sport: null,
  pricePeak: '',
  priceOffPeak: '',
  openingTime: '06:00',
  closingTime: '22:00',
  amenities: [],
  photos: [],
  payoutType: null,
  payoutNumber: '',
  payoutAccountRef: '',
  playersPerSide: null,
  placeId: null,
  address: null,
  lat: null,
  lng: null,
  directionsNote: '',
};

export function venueInputFromForm(form: VenueFormValue): VenueInput | null {
  const pricePeak = Number(form.pricePeak);
  const priceOffPeak = Number(form.priceOffPeak);
  if (
    !form.name.trim() ||
    !form.location.trim() ||
    !form.sport ||
    !pricePeak ||
    pricePeak <= 0 ||
    !priceOffPeak ||
    priceOffPeak <= 0 ||
    !form.openingTime ||
    !form.closingTime
  ) {
    return null;
  }
  // A picked payout type needs a number to go with it, but the whole
  // section can be left blank entirely (payoutType stays null).
  if (form.payoutType && !form.payoutNumber.trim()) return null;

  return {
    name: form.name.trim(),
    location: form.location.trim(),
    sport: form.sport,
    price_peak: pricePeak,
    price_off_peak: priceOffPeak,
    opening_time: form.openingTime,
    closing_time: form.closingTime,
    amenities: form.amenities,
    photos: form.photos,
    payout_type: form.payoutType,
    payout_number: form.payoutType ? form.payoutNumber.trim() : null,
    payout_account_ref: form.payoutType === 'paybill' && form.payoutAccountRef.trim() ? form.payoutAccountRef.trim() : null,
    players_per_side: form.sport === 'football' ? form.playersPerSide : null,
    place_id: form.placeId,
    address: form.address,
    lat: form.lat,
    lng: form.lng,
    directions_note: form.directionsNote.trim() || null,
  };
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.secTitle}>{title}</Text>
      {sub ? <Text style={styles.secSub}>{sub}</Text> : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Chip({ label, on, onPress, icon }: { label: string; on: boolean; onPress: () => void; icon?: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      {icon}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function VenueForm({
  ownerId,
  initial,
  onSubmit,
  onChange,
  submitLabel,
  loading,
  error,
  afterPhotos,
  idleHint = 'No changes yet',
}: {
  ownerId: string;
  initial?: Partial<VenueFormValue>;
  /** Resolve true when the save went through: the form then counts as unchanged again. */
  onSubmit: (form: VenueFormValue) => void | Promise<boolean | void>;
  onChange?: (form: VenueFormValue) => void;
  submitLabel: string;
  loading: boolean;
  error: string | null;
  /** Shown under the photos, e.g. the "we'll add photos for you" offer. */
  afterPhotos?: ReactNode;
  /** What the save bar says before anything has been touched. */
  idleHint?: string;
}) {
  const isMobile = useIsMobile();
  const [form, setForm] = useState<VenueFormValue>({ ...EMPTY, ...initial });
  const baseline = useRef(JSON.stringify(form));
  const [justSaved, setJustSaved] = useState(false);
  const dirty = JSON.stringify(form) !== baseline.current;

  useEffect(() => {
    onChange?.(form);
    if (dirty) setJustSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const set = <K extends keyof VenueFormValue>(key: K, value: VenueFormValue[K]) => setForm((f) => ({ ...f, [key]: value }));

  const hasAmenity = (a: string) => form.amenities.some((x) => amenityKey(x) === amenityKey(a));
  function toggleAmenity(a: string) {
    setForm((f) => ({
      ...f,
      amenities: f.amenities.some((x) => amenityKey(x) === amenityKey(a)) ? f.amenities.filter((x) => amenityKey(x) !== amenityKey(a)) : [...f.amenities, a],
    }));
  }
  // Anything saved that isn't on the standard list still shows, so it can be removed.
  const extraAmenities = form.amenities.filter((x) => !AMENITIES.some((a) => amenityKey(a) === amenityKey(x)));

  async function save() {
    const ok = await onSubmit(form);
    if (ok === true) {
      baseline.current = JSON.stringify(form);
      setJustSaved(true);
    }
  }

  const peak = Number(form.pricePeak);
  const offPeak = Number(form.priceOffPeak);
  const priceWarn = peak > 0 && offPeak > 0 && offPeak > peak ? 'Off-peak is usually the cheaper price. Check these aren’t swapped.' : null;
  const hoursWarn = form.openingTime && form.closingTime && form.closingTime <= form.openingTime ? 'Closing time needs to be after opening time.' : null;

  return (
    <View style={styles.form}>
      <Section title="Photos" sub="Up to 5. The first one is the cover players see in the list.">
        <VenuePhotoGallery ownerId={ownerId} photos={form.photos} onChange={(photos) => set('photos', photos)} />
        {afterPhotos}
      </Section>

      <Section title="About the venue">
        <PlaceSearch
          label="Venue name"
          placeholder="Parklands Turf"
          value={form.name}
          onText={(v) => set('name', v)}
          hint={form.lat == null ? 'If Google knows your venue, pick it from the list to pin it. If not, pin it under “Where exactly is it?” below.' : undefined}
          onPick={(p) => setForm((f) => ({ ...f, name: p.name, location: p.area || f.location, placeId: p.place_id, address: p.address, lat: p.lat, lng: p.lng }))}
        />
        <Field label="Area shown to players" placeholder="Parklands, Nairobi" value={form.location} onChangeText={(v) => set('location', v)} />
        <Text style={styles.label}>Sport</Text>
        <View style={styles.chips}>
          {SPORTS.map(({ sport, label }) => (
            <Chip key={sport} label={label} on={form.sport === sport} onPress={() => set('sport', sport)} icon={<SportIcon sport={sport} size={16} />} />
          ))}
        </View>
      </Section>

      <Section title="Where exactly is it?" sub="Players’ Directions button takes them to this pin, even if Google Maps doesn’t know your venue.">
        <VenuePinEditor
          value={{ lat: form.lat, lng: form.lng, address: form.address }}
          name={form.name}
          onPin={(p) =>
            setForm((f) => ({
              ...f,
              lat: p.lat,
              lng: p.lng,
              address: p.address || null,
              // Pinned by hand, not from a Google listing.
              placeId: null,
              location: f.location.trim() ? f.location : p.area,
            }))
          }
          onClear={() => setForm((f) => ({ ...f, placeId: null, address: null, lat: null, lng: null }))}
          note={form.directionsNote}
          onNote={(v) => set('directionsNote', v)}
        />
      </Section>

      {form.sport === 'football' && (
        <Section title="Pitch size" sub="Players a side, keeper included. Decides how many can join a shared game here (plus subs).">
          <View style={styles.chips}>
            {[5, 6, 7, 8, 9, 11].map((n) => (
              <Chip key={n} label={`${n}-a-side`} on={form.playersPerSide === n} onPress={() => set('playersPerSide', form.playersPerSide === n ? null : n)} />
            ))}
          </View>
          {!form.playersPerSide && <Text style={styles.warn}>Not set, so Kicko uses 5-a-side.</Text>}
        </Section>
      )}

      <Section title="Prices & hours" sub="Per hour, in KES.">
        <View style={styles.pair}>
          <View style={styles.pairItem}>
            <NumberField label="Peak price" placeholder="2000" value={form.pricePeak} onChangeText={(v) => set('pricePeak', v)} />
          </View>
          <View style={styles.pairItem}>
            <NumberField label="Off-peak price" placeholder="1500" value={form.priceOffPeak} onChangeText={(v) => set('priceOffPeak', v)} />
          </View>
        </View>
        {priceWarn && <Text style={styles.warn}>{priceWarn}</Text>}
        <View style={styles.pair}>
          <View style={styles.pairItem}>
            <TimeField label="Opens" value={form.openingTime} onChangeText={(v) => set('openingTime', v)} />
          </View>
          <View style={styles.pairItem}>
            <TimeField label="Closes" value={form.closingTime} onChangeText={(v) => set('closingTime', v)} />
          </View>
        </View>
        {hoursWarn && <Text style={styles.warnBad}>{hoursWarn}</Text>}
      </Section>

      <Section title="Amenities" sub="Tap everything players will find here.">
        <View style={styles.chips}>
          {AMENITIES.map((a) => (
            <Chip key={a} label={a} on={hasAmenity(a)} onPress={() => toggleAmenity(a)} />
          ))}
          {extraAmenities.map((a) => (
            <Chip key={a} label={a} on onPress={() => toggleAmenity(a)} />
          ))}
        </View>
      </Section>

      <Section title="Payouts" sub="Where your money for each game goes. M-Pesa only for now.">
        <View style={styles.payoutOpts}>
          {PAYOUT_TYPES.map(({ type, label, sub }) => {
            const on = form.payoutType === type;
            return (
              <Pressable key={type} onPress={() => set('payoutType', type)} style={[styles.payoutOpt, on && styles.payoutOptOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                <View style={styles.payoutOptText}>
                  <Text style={styles.payoutOptLabel}>{label}</Text>
                  <Text style={styles.payoutOptSub}>{sub}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        {form.payoutType ? (
          <View style={styles.payoutFields}>
            <Field
              label={form.payoutType === 'phone' ? 'M-Pesa number' : form.payoutType === 'paybill' ? 'Paybill number' : 'Till number'}
              placeholder={form.payoutType === 'phone' ? '0712 345 678' : '123456'}
              keyboardType="phone-pad"
              value={form.payoutNumber}
              onChangeText={(v) => set('payoutNumber', v)}
            />
            {form.payoutType === 'paybill' && <Field label="Account number" placeholder="e.g. your venue name" value={form.payoutAccountRef} onChangeText={(v) => set('payoutAccountRef', v)} />}
            <LinkButton onPress={() => setForm((f) => ({ ...f, payoutType: null, payoutNumber: '', payoutAccountRef: '' }))} variant="danger" label="Remove payout details" />
          </View>
        ) : (
          <Text style={styles.warnBad}>Not set up. Bookings still come in, but we can't pay you until you add this.</Text>
        )}
      </Section>

      <View style={[styles.saveBar, { bottom: isMobile ? MOBILE_TAB_BAR_HEIGHT + 14 : 16 }]}>
        <Text style={[styles.saveState, error ? styles.saveStateErr : null]} numberOfLines={2}>
          {error ?? (loading ? 'Saving…' : dirty ? 'You have unsaved changes' : justSaved ? 'Saved ✓' : idleHint)}
        </Text>
        <Pressable onPress={save} disabled={loading || !dirty} style={[styles.saveBtn, (!dirty || loading) && styles.saveBtnOff]}>
          <Text style={[styles.saveBtnText, (!dirty || loading) && styles.saveBtnTextOff]}>{loading ? 'Saving…' : submitLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { width: '100%', maxWidth: 640 },

  section: { marginBottom: 22 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  secSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
  card: { marginTop: 10, padding: 14, paddingBottom: 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginBottom: 8 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 13 },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansSemiBold },

  pair: { flexDirection: 'row', gap: 12 },
  pairItem: { flex: 1, minWidth: 0 },
  warn: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.accent, marginTop: -6, marginBottom: 12 },
  warnBad: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.danger, marginTop: -2, marginBottom: 14, lineHeight: 18 },

  payoutOpts: { gap: 8, marginBottom: 14 },
  payoutOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  payoutOptOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  payoutOptText: { flex: 1 },
  payoutOptLabel: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  payoutOptSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  payoutFields: { gap: 0 },
  removeLink: { alignSelf: 'flex-start', marginTop: -4, marginBottom: 14 },
  removeText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, textDecorationLine: 'underline' },

  saveBar: {
    position: 'sticky' as any,
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    boxShadow: '0 6px 24px rgba(0,0,0,0.35)' as any,
  },
  saveState: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  saveStateErr: { color: colors.danger },
  saveBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 20 },
  saveBtnOff: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  saveBtnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  saveBtnTextOff: { color: colors.textSoft },
});
