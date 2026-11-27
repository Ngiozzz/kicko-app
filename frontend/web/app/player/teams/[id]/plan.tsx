import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, NewPlanOption, TeamPlan, TeamPlanOption } from '../../../../src/lib/teamsApi';
import { exploreApi, Venue, VenueBookedSlot } from '../../../../src/lib/venuesApi';
import { refreshMyTeams, useMyTeams } from '../../../../src/lib/useMyTeams';
import { getSportContent } from '../../../../src/content/sportContent';
import { SportIcon, Sport } from '../../../../src/components/SportIcon';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { hhmm } from '../../../../src/components/TimePicker';
import { addDays, formatKenyaDate, freeHours, kenyaToday, localDate } from '../../../../src/lib/slots';

// Team space → Plan: availability before anything is booked. An organiser
// offers one to three options ("Sat 16:00 at Test Turf, or Sun 10:00 at
// Kicko Arena?"), everyone taps In or Out on each, and the organiser books
// the option most people can make. A plan charges nobody; money only moves
// once the game exists. A plan can also start from a venue page ("Ask my
// team first"), which lands here with that venue and time filled in.

const MAX_OPTIONS = 3;
const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
function dayWord(date: string): string {
  if (date === kenyaToday()) return 'Today';
  if (date === addDays(kenyaToday(), 1)) return 'Tomorrow';
  return formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}
const first = (n: string) => n.split(' ')[0];
const names = (list: { name: string }[]) => (list.length <= 4 ? list.map((p) => first(p.name)).join(', ') : `${list.slice(0, 3).map((p) => first(p.name)).join(', ')} and ${list.length - 3} more`);
const kenyaStart = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+03:00`);

type Draft = { venue: Venue; date: string; hour: number; hours: number };
const draftKey = (d: Draft) => `${d.venue.id}|${d.date}|${d.hour}|${d.hours}`;
const toOption = (d: Draft): NewPlanOption => {
  const start = kenyaStart(d.date, d.hour);
  return { venue_id: d.venue.id, start_at: start.toISOString(), end_at: new Date(start.getTime() + d.hours * 3600000).toISOString() };
};

function VenueCard({ venue, active, free, perHead, onPress }: { venue: Venue; active: boolean; free: number[] | null; perHead: number | null; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.vCard, active && styles.vCardOn]} accessibilityRole="radio" accessibilityState={{ checked: active }}>
      <View style={styles.vThumb}>{venue.photos[0] ? <Image source={{ uri: venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <SportIcon sport={venue.sport as Sport} size={22} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.vName} numberOfLines={1}>
          {venue.name}
        </Text>
        <Text style={styles.vMeta} numberOfLines={1}>
          {venue.location}
        </Text>
        <Text style={styles.vPrice}>
          KES {venue.price_peak.toLocaleString()}/hr{perHead ? ` · about KES ${perHead.toLocaleString()} each` : ''}
        </Text>
        <Text style={[styles.vFree, free !== null && free.length === 0 && styles.vFull]}>
          {free === null ? ' ' : free.length === 0 ? 'Full that day' : `Free from ${hhmm(free[0])} · ${free.length} ${free.length === 1 ? 'time' : 'times'} left`}
        </Text>
      </View>
    </Pressable>
  );
}

function NewPlanForm({
  teamId,
  sport,
  memberCount,
  prefill,
  onDone,
  onCancel,
}: {
  teamId: string;
  sport: string | null;
  memberCount: number;
  prefill: { venueId?: string; date?: string; hour?: number; hours?: number; kind?: 'team' | 'versus' };
  onDone: () => void;
  onCancel: () => void;
}) {
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [venueId, setVenueId] = useState<string | null>(prefill.venueId ?? null);
  const [date, setDate] = useState(prefill.date ?? kenyaToday());
  const [booked, setBooked] = useState<VenueBookedSlot[] | null>(null);
  const [hour, setHour] = useState<number | null>(prefill.hour ?? null);
  const [hours, setHours] = useState(prefill.hours ?? 1);
  const [kind, setKind] = useState<'team' | 'versus'>(prefill.kind ?? 'team');
  const [note, setNote] = useState('');
  const [options, setOptions] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefilled, setPrefilled] = useState(false);

  useEffect(() => {
    exploreApi
      .list()
      .then(({ venues }) => setVenues(venues.filter((v) => getSportContent(v.sport).bookingMode === 'squad' && (!sport || v.sport === sport))))
      .catch(() => setVenues([]));
  }, [sport]);

  // Arriving from a venue page: that venue and time become option 1.
  useEffect(() => {
    if (prefilled || !venues || !prefill.venueId || prefill.hour == null || !prefill.date) return;
    const v = venues.find((x) => x.id === prefill.venueId);
    if (v) setOptions([{ venue: v, date: prefill.date, hour: prefill.hour, hours: prefill.hours ?? 1 }]);
    setHour(null);
    setPrefilled(true);
  }, [venues, prefilled]);

  useEffect(() => {
    setBooked(null);
    exploreApi
      .availabilityForDate(date)
      .then(({ booked }) => setBooked(booked))
      .catch(() => setBooked([]));
  }, [date]);

  const venue = venues?.find((v) => v.id === venueId) ?? null;
  const freeFor = (v: Venue) => (booked ? freeHours(v.opening_time, v.closing_time, date, booked.filter((b) => b.venue_id === v.id)) : null);
  const free = venue ? freeFor(venue) ?? [] : [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(kenyaToday(), i));
  const current: Draft | null = venue && hour != null && free.includes(hour) ? { venue, date, hour, hours } : null;
  const currentIsNew = current && !options.some((o) => draftKey(o) === draftKey(current));
  const toSend = currentIsNew && options.length < MAX_OPTIONS ? [...options, current!] : options;
  const perHead = (v: Venue) => (memberCount > 0 ? Math.ceil((v.price_peak * hours) / memberCount) : null);

  function addOption() {
    if (!current || !currentIsNew || options.length >= MAX_OPTIONS) return;
    setOptions([...options, current]);
    setHour(null);
  }

  async function send() {
    if (toSend.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await teamsApi.createPlan(teamId, { options: toSend.map(toOption), kind, note: note.trim() || undefined });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the plan.');
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>When can everyone play?</Text>
      <Text style={styles.help}>Offer up to {MAX_OPTIONS} options. Everyone ticks the ones that work, and you book the one most people can make.</Text>

      {options.length > 0 && (
        <View style={styles.optList}>
          {options.map((o, i) => (
            <View key={draftKey(o)} style={styles.optRow}>
              <Text style={styles.optNum}>{i + 1}</Text>
              <Text style={styles.optText} numberOfLines={1}>
                {dayWord(o.date)} {hhmm(o.hour)}–{hhmm(o.hour + o.hours)} · {o.venue.name}
              </Text>
              <Pressable onPress={() => setOptions(options.filter((_, j) => j !== i))} accessibilityLabel={`Remove option ${i + 1}`}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {options.length < MAX_OPTIONS && (
        <>
          {options.length > 0 && <Text style={styles.builderTitle}>Option {options.length + 1}</Text>}
          <Text style={styles.label}>Day</Text>
          <View style={styles.chips}>
            {days.map((d) => (
              <Pressable
                key={d}
                onPress={() => {
                  setDate(d);
                  setHour(null);
                }}
                style={[styles.chip, date === d && styles.chipOn]}
              >
                <Text style={[styles.chipText, date === d && styles.chipTextOn]}>{dayWord(d)}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Where</Text>
          {venues === null ? (
            <KickoLoader inline />
          ) : venues.length === 0 ? (
            <Text style={styles.help}>No venues for this sport yet.</Text>
          ) : (
            <View style={styles.vList}>
              {venues.map((v) => (
                <VenueCard
                  key={v.id}
                  venue={v}
                  active={venueId === v.id}
                  free={freeFor(v)}
                  perHead={perHead(v)}
                  onPress={() => {
                    setVenueId(v.id);
                    setHour(null);
                  }}
                />
              ))}
            </View>
          )}

          {venue && (
            <>
              <Text style={styles.label}>Start</Text>
              {booked === null ? (
                <KickoLoader inline />
              ) : free.length === 0 ? (
                <Text style={styles.help}>{venue.name} is full that day. Try another day or venue.</Text>
              ) : (
                <View style={styles.chips}>
                  {free.map((h) => (
                    <Pressable key={h} onPress={() => setHour(h)} style={[styles.chip, hour === h && styles.chipOn]}>
                      <Text style={[styles.chipText, styles.tabular, hour === h && styles.chipTextOn]}>{hhmm(h)}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={styles.label}>How long</Text>
              <View style={styles.chips}>
                {[1, 2].map((n) => (
                  <Pressable key={n} onPress={() => setHours(n)} style={[styles.chip, hours === n && styles.chipOn]}>
                    <Text style={[styles.chipText, hours === n && styles.chipTextOn]}>
                      {n} {n === 1 ? 'hour' : 'hours'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {current && currentIsNew && options.length < MAX_OPTIONS - 1 && (
            <Pressable onPress={addOption} style={styles.addBtn}>
              <Text style={styles.addText}>+ Add as an option, then offer another</Text>
            </Pressable>
          )}
        </>
      )}

      <Text style={styles.label}>What kind of game</Text>
      <View style={styles.chips}>
        <Pressable onPress={() => setKind('team')} style={[styles.chip, kind === 'team' && styles.chipOn]}>
          <Text style={[styles.chipText, kind === 'team' && styles.chipTextOn]}>Team game</Text>
        </Pressable>
        <Pressable onPress={() => setKind('versus')} style={[styles.chip, kind === 'versus' && styles.chipOn]}>
          <Text style={[styles.chipText, kind === 'versus' && styles.chipTextOn]}>Versus another side</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Note (optional)</Text>
      <TextInput value={note} onChangeText={setNote} placeholder="e.g. Bring both kits" placeholderTextColor={colors.textSoft} style={styles.input} maxLength={200} />

      <Text style={styles.help}>Nobody pays anything until you book.</Text>
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.row}>
        <Pressable disabled={busy || toSend.length === 0} onPress={send} style={[styles.btn, styles.flex1, (busy || toSend.length === 0) && styles.dim]}>
          <Text style={styles.btnText}>{busy ? 'Sending…' : toSend.length > 1 ? `Ask the team (${toSend.length} options)` : 'Ask the team'}</Text>
        </Pressable>
        <Pressable onPress={onCancel} style={styles.btnGhost}>
          <Text style={styles.btnGhostText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

function OptionRow({
  option,
  top,
  plan,
  teamId,
  canOrganize,
  live,
  onChanged,
}: {
  option: TeamPlanOption;
  top: boolean;
  plan: TeamPlan;
  teamId: string;
  canOrganize: boolean;
  live: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passed = new Date(option.start_at).getTime() <= Date.now();
  const open = live && !passed;
  const booked = plan.booked_option_id === option.id;
  const hours = Math.max(1, Math.round((new Date(option.end_at).getTime() - new Date(option.start_at).getTime()) / 3600000));
  const cost = option.venue.price_peak * hours;
  const total = option.in.length + option.out.length + option.no_answer.length;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
      refreshMyTeams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.opt, top && open && styles.optTop, !open && !booked && styles.optDone]}>
      <View style={styles.optHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.when}>
            {dayWord(localDate(new Date(option.start_at)))} · {timeOf(option.start_at)}–{timeOf(option.end_at)}
          </Text>
          <Text style={styles.venue} numberOfLines={1}>
            {option.venue.name} · {option.venue.location}
          </Text>
        </View>
        {booked ? <Text style={styles.pillGood}>Booked</Text> : top && open && plan.options.length > 1 ? <Text style={styles.pillGood}>Most can make it</Text> : passed && live ? <Text style={styles.pillMuted}>Passed</Text> : null}
      </View>

      <View style={styles.tallyBar}>
        {total > 0 && (
          <>
            <View style={[styles.segIn, { flex: option.in.length }]} />
            <View style={[styles.segWait, { flex: option.no_answer.length }]} />
            <View style={[styles.segOut, { flex: option.out.length }]} />
          </>
        )}
      </View>
      <Text style={styles.whoLine}>
        <Text style={styles.strong}>{option.in.length} in</Text>
        {option.in.length > 0 ? `: ${names(option.in)}` : ''}
        {option.out.length > 0 ? ` · ${option.out.length} out` : ''}
        {open && option.no_answer.length > 0 ? ` · ${option.no_answer.length} haven't answered` : ''}
      </Text>

      {open && (
        <View style={styles.answerRow}>
          <Text style={styles.answerQ}>{option.my_answer === 'in' ? "You're in" : option.my_answer === 'out' ? "You're out" : 'Can you make this one?'}</Text>
          <Pressable disabled={busy || option.my_answer === 'in'} onPress={() => act(() => teamsApi.vote(teamId, plan.id, option.id, 'in'))} style={[option.my_answer === 'in' ? styles.inBtn : styles.outBtn, busy && styles.dim]}>
            <Text style={option.my_answer === 'in' ? styles.inText : styles.outText}>In</Text>
          </Pressable>
          <Pressable disabled={busy || option.my_answer === 'out'} onPress={() => act(() => teamsApi.vote(teamId, plan.id, option.id, 'out'))} style={[option.my_answer === 'out' ? styles.outBtnOn : styles.outBtn, busy && styles.dim]}>
            <Text style={option.my_answer === 'out' ? styles.outTextOn : styles.outText}>Out</Text>
          </Pressable>
        </View>
      )}

      {open && canOrganize && option.in.length > 0 && (
        <View style={styles.bookBox}>
          <Pressable
            disabled={busy || option.in.length === 0}
            onPress={() =>
              act(async () => {
                const { session } = await teamsApi.bookPlan(teamId, plan.id, option.id);
                router.push(`/player/sessions/${session.id}` as any);
              })
            }
            style={[top ? styles.btn : styles.btnGhost, (busy || option.in.length === 0) && styles.dim]}
          >
            <Text style={top ? styles.btnText : styles.btnGhostText}>{busy ? 'Booking…' : `Book this with the ${option.in.length} who are in`}</Text>
          </Pressable>
          {option.in.length > 0 && (
            <Text style={styles.help}>
              KES {cost.toLocaleString()} for the pitch, about KES {Math.ceil(cost / option.in.length).toLocaleString()} each with {option.in.length} {option.in.length === 1 ? 'player' : 'players'}, less as more join.
            </Text>
          )}
        </View>
      )}

      {booked && plan.session_id && (
        <Pressable onPress={() => router.push(`/player/sessions/${plan.session_id}` as any)}>
          <Text style={styles.link}>Go to the game ›</Text>
        </Pressable>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

function PlanCard({ plan, teamId, canOrganize, onChanged }: { plan: TeamPlan; teamId: string; canOrganize: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const live = plan.status === 'open' && plan.options.some((o) => new Date(o.start_at).getTime() > Date.now());
  const ranked = [...plan.options].sort((a, b) => b.in.length - a.in.length || a.position - b.position);
  const topId = ranked.find((o) => new Date(o.start_at).getTime() > Date.now())?.id;
  const shown = plan.status === 'booked' ? plan.options.filter((o) => o.id === plan.booked_option_id) : live ? ranked : plan.options;

  return (
    <View style={[styles.card, !live && plan.status !== 'booked' && styles.cardDone]}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.planTitle}>
            {plan.kind === 'team' ? 'Team game' : 'Versus'}
            {plan.options.length > 1 && live ? ` · ${plan.options.length} options` : ''}
          </Text>
          <Text style={styles.meta}>
            Asked by {plan.creator?.name ? first(plan.creator.name) : 'an organiser'}
            {plan.note ? ` · ${plan.note}` : ''}
          </Text>
        </View>
        {plan.status === 'cancelled' && <Text style={styles.pillMuted}>Called off</Text>}
        {plan.status === 'open' && !live && <Text style={styles.pillMuted}>Passed</Text>}
      </View>

      {shown.map((o) => (
        <OptionRow key={o.id} option={o} top={o.id === topId} plan={plan} teamId={teamId} canOrganize={canOrganize} live={live} onChanged={onChanged} />
      ))}

      {live && canOrganize && (
        <View style={styles.footer}>
          {confirmCancel ? (
            <>
              <Text style={styles.help}>Call off this plan? Nobody has paid, so there's nothing to refund.</Text>
              <View style={styles.row}>
                <Pressable
                  disabled={busy}
                  onPress={async () => {
                    setBusy(true);
                    try {
                      await teamsApi.cancelPlan(teamId, plan.id);
                      onChanged();
                      refreshMyTeams();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  style={[styles.btn, styles.btnDanger, styles.flex1]}
                >
                  <Text style={styles.btnText}>Call it off</Text>
                </Pressable>
                <Pressable onPress={() => setConfirmCancel(false)} style={styles.btnGhost}>
                  <Text style={styles.btnGhostText}>Keep it</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Pressable onPress={() => setConfirmCancel(true)}>
              <Text style={styles.dangerLink}>Call off this plan</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export default function TeamPlanPage() {
  const params = useLocalSearchParams<{ id: string; new?: string; venue?: string; date?: string; hour?: string; hours?: string; kind?: string }>();
  const id = params.id;
  const router = useRouter();
  const teams = useMyTeams();
  const team = teams?.find((t) => t.id === id) ?? null;
  // Not joined yet: the accept card lives on Squad.
  useEffect(() => {
    if (team?.my_status === 'invited') router.replace(`/player/teams/${id}/squad` as any);
  }, [team?.my_status, id]);

  const [plans, setPlans] = useState<TeamPlan[] | null>(null);
  const [canOrganize, setCanOrganize] = useState(false);
  const [memberCount, setMemberCount] = useState(0);
  const [creating, setCreating] = useState(params.new === '1');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await teamsApi.plans(id);
      setPlans(res.plans);
      setCanOrganize(res.can_organize);
      setMemberCount(res.member_count);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load plans.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const now = Date.now();
  const isLive = (p: TeamPlan) => p.status === 'open' && p.options.some((o) => new Date(o.start_at).getTime() > now);
  const open = (plans ?? []).filter(isLive);
  const done = (plans ?? []).filter((p) => !isLive(p));
  const prefill = {
    venueId: params.venue,
    date: params.date,
    hour: params.hour != null ? Number(params.hour) : undefined,
    hours: params.hours != null ? Number(params.hours) : undefined,
    kind: params.kind === 'versus' ? ('versus' as const) : params.kind === 'team' ? ('team' as const) : undefined,
  };

  return (
    <View style={styles.page}>
      <View>
        <Text style={styles.title}>Plan</Text>
        <Text style={styles.subtitle}>Ask the team when and where they can play. Book the option most people can make.</Text>
      </View>

      {canOrganize && !creating && (
        <Pressable style={styles.btn} onPress={() => setCreating(true)}>
          <Text style={styles.btnText}>Ask the team</Text>
        </Pressable>
      )}
      {creating && id && (
        <NewPlanForm
          teamId={id}
          sport={team?.sport ?? null}
          memberCount={memberCount}
          prefill={prefill}
          onCancel={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            load();
            refreshMyTeams();
          }}
        />
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {plans === null && !error && (
        <View style={styles.loading}>
          <KickoLoader inline />
        </View>
      )}

      {plans && open.length === 0 && !creating && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing being planned</Text>
          <Text style={styles.emptyBody}>
            {canOrganize ? 'Offer a few times and venues, and everyone on the team says which ones work.' : 'When the captain or an organiser asks the team about a game, it shows here for you to answer.'}
          </Text>
        </View>
      )}

      {open.map((p) => (
        <PlanCard key={p.id} plan={p} teamId={id!} canOrganize={canOrganize} onChanged={load} />
      ))}

      {done.length > 0 && (
        <View style={{ gap: 10, marginTop: 8 }}>
          <Text style={styles.sectionLabel}>Earlier</Text>
          {done.map((p) => (
            <PlanCard key={p.id} plan={p} teamId={id!} canOrganize={canOrganize} onChanged={load} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 720, gap: 14 },
  flex1: { flex: 1 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  loading: { paddingVertical: 50, alignItems: 'center' },
  help: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  link: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accent },
  dangerLink: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.danger },
  strong: { fontFamily: fonts.sansBold, color: colors.text },

  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnDanger: { backgroundColor: colors.danger },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  dim: { opacity: 0.45 },

  form: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.accent, borderRadius: radius.lg, padding: 16, gap: 8 },
  formTitle: { fontFamily: fonts.serifMedium, fontSize: 19, color: colors.text },
  builderTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text, marginTop: 8 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansBold },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text },

  optList: { gap: 6, marginTop: 4 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  optNum: { width: 22, height: 22, borderRadius: 11, textAlign: 'center', lineHeight: 22, fontFamily: fonts.sansBold, fontSize: 12, color: colors.accentText, backgroundColor: colors.accent, overflow: 'hidden' },
  optText: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  remove: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft },
  addBtn: { marginTop: 6, paddingVertical: 11, borderRadius: radius.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, alignItems: 'center' },
  addText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },

  vList: { gap: 8 },
  vCard: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, alignItems: 'center' },
  vCardOn: { borderColor: colors.accent, borderWidth: 1.5, backgroundColor: colors.accentSoft },
  vThumb: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  vName: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.text },
  vMeta: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  vPrice: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.text, marginTop: 2 },
  vFree: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, marginTop: 1 },
  vFull: { color: colors.textSoft },

  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20, gap: 8, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19 },

  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 10 },
  cardDone: { opacity: 0.7 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  planTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },
  pillGood: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.accentSoft, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillMuted: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft, backgroundColor: colors.surface2, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },

  opt: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  optTop: { borderColor: colors.accent, borderWidth: 1.5 },
  optDone: { opacity: 0.6 },
  optHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  when: { fontFamily: fonts.sansBold, fontSize: 15.5, color: colors.text, fontVariant: ['tabular-nums'] },
  venue: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },
  tallyBar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.surface2 },
  segIn: { backgroundColor: colors.accent },
  segWait: { backgroundColor: colors.border },
  segOut: { backgroundColor: colors.danger, opacity: 0.6 },
  whoLine: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },

  answerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  answerQ: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  inBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 20 },
  inText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  outBtn: { borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.border },
  outText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  outBtnOn: { borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.textSoft },
  outTextOn: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  bookBox: { gap: 6 },
  footer: { gap: 8, paddingTop: 4 },
  sectionLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
