import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, TeamPlan } from '../../../../src/lib/teamsApi';
import { exploreApi, Venue, VenueBookedSlot } from '../../../../src/lib/venuesApi';
import { refreshMyTeams, useMyTeams } from '../../../../src/lib/useMyTeams';
import { getSportContent } from '../../../../src/content/sportContent';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { hhmm } from '../../../../src/components/TimePicker';
import { addDays, formatKenyaDate, freeHours, kenyaToday, localDate } from '../../../../src/lib/slots';

// Team space → Plan: availability before anything is booked. An organiser
// proposes a venue and time, everyone taps In or Out, and when enough are
// in, one tap books the game and invites exactly those people. A plan
// charges nobody; money only moves once the game exists.

const KTZ = 'Africa/Nairobi';
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
function dayWord(date: string): string {
  if (date === kenyaToday()) return 'Today';
  if (date === addDays(kenyaToday(), 1)) return 'Tomorrow';
  return formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}
const names = (list: { name: string }[]) => (list.length <= 4 ? list.map((p) => p.name.split(' ')[0]).join(', ') : `${list.slice(0, 3).map((p) => p.name.split(' ')[0]).join(', ')} and ${list.length - 3} more`);

function NewPlanForm({ teamId, sport, onDone, onCancel }: { teamId: string; sport: string | null; onDone: () => void; onCancel: () => void }) {
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [date, setDate] = useState(kenyaToday());
  const [booked, setBooked] = useState<VenueBookedSlot[] | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [hours, setHours] = useState(1);
  const [kind, setKind] = useState<'team' | 'versus'>('team');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    exploreApi
      .list()
      .then(({ venues }) => {
        const list = venues.filter((v) => getSportContent(v.sport).bookingMode === 'squad' && (!sport || v.sport === sport));
        setVenues(list);
        if (list.length === 1) setVenueId(list[0].id);
      })
      .catch(() => setVenues([]));
  }, [sport]);

  useEffect(() => {
    setBooked(null);
    setHour(null);
    exploreApi
      .availabilityForDate(date)
      .then(({ booked }) => setBooked(booked))
      .catch(() => setBooked([]));
  }, [date]);

  const venue = venues?.find((v) => v.id === venueId) ?? null;
  const free = venue && booked ? freeHours(venue.opening_time, venue.closing_time, date, booked.filter((b) => b.venue_id === venue.id)) : [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(kenyaToday(), i));
  const canSave = venue && hour != null && !busy;

  async function save() {
    if (!venue || hour == null) return;
    setBusy(true);
    setError(null);
    try {
      const start = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+03:00`);
      const end = new Date(start.getTime() + hours * 3600000);
      await teamsApi.createPlan(teamId, { venue_id: venue.id, start_at: start.toISOString(), end_at: end.toISOString(), kind, note: note.trim() || undefined });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the plan.');
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>When can everyone play?</Text>

      <Text style={styles.label}>Where</Text>
      {venues === null ? (
        <KickoLoader inline />
      ) : venues.length === 0 ? (
        <Text style={styles.help}>No venues for this sport yet.</Text>
      ) : (
        <View style={styles.chips}>
          {venues.map((v) => (
            <Pressable key={v.id} onPress={() => setVenueId(v.id)} style={[styles.chip, venueId === v.id && styles.chipOn]}>
              <Text style={[styles.chipText, venueId === v.id && styles.chipTextOn]}>{v.name}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <Text style={styles.label}>Day</Text>
      <View style={styles.chips}>
        {days.map((d) => (
          <Pressable key={d} onPress={() => setDate(d)} style={[styles.chip, date === d && styles.chipOn]}>
            <Text style={[styles.chipText, date === d && styles.chipTextOn]}>{dayWord(d)}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Start</Text>
      {!venue ? (
        <Text style={styles.help}>Pick a venue to see its free times.</Text>
      ) : booked === null ? (
        <KickoLoader inline />
      ) : free.length === 0 ? (
        <Text style={styles.help}>Nothing free that day. Try another day.</Text>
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

      {venue && hour != null && (
        <Text style={styles.help}>
          The team gets asked: {dayWord(date)} {hhmm(hour)}–{hhmm(hour + hours)} at {venue.name}? Nobody pays anything until you book.
        </Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.row}>
        <Pressable disabled={!canSave} onPress={save} style={[styles.btn, styles.flex1, !canSave && styles.dim]}>
          <Text style={styles.btnText}>{busy ? 'Sending…' : 'Ask the team'}</Text>
        </Pressable>
        <Pressable onPress={onCancel} style={styles.btnGhost}>
          <Text style={styles.btnGhostText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PlanCard({ plan, teamId, canOrganize, onChanged }: { plan: TeamPlan; teamId: string; canOrganize: boolean; onChanged: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const date = localDate(new Date(plan.start_at));
  const hours = Math.max(1, Math.round((new Date(plan.end_at).getTime() - new Date(plan.start_at).getTime()) / 3600000));
  const cost = plan.venue.price_peak * hours;
  const isOpen = plan.status === 'open' && new Date(plan.start_at).getTime() > Date.now();
  const total = plan.in.length + plan.out.length + plan.no_answer.length;

  async function act(fn: () => Promise<unknown>, then?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      then?.();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, !isOpen && styles.cardDone]}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.when}>
            {dayWord(date)} · {timeOf(plan.start_at)}–{timeOf(plan.end_at)}
          </Text>
          <Text style={styles.venue} numberOfLines={1}>
            {plan.venue.name} · {plan.kind === 'team' ? 'Team game' : 'Versus'}
          </Text>
          <Text style={styles.meta}>
            Asked by {plan.creator?.name?.split(' ')[0] ?? 'an organiser'}
            {plan.note ? ` · ${plan.note}` : ''}
          </Text>
        </View>
        {plan.status === 'booked' && <Text style={styles.pillGood}>Booked</Text>}
        {plan.status === 'cancelled' && <Text style={styles.pillMuted}>Called off</Text>}
        {plan.status === 'open' && !isOpen && <Text style={styles.pillMuted}>Passed</Text>}
      </View>

      <View style={styles.tallyBar}>
        {total > 0 && (
          <>
            <View style={[styles.segIn, { flex: plan.in.length }]} />
            <View style={[styles.segWait, { flex: plan.no_answer.length }]} />
            <View style={[styles.segOut, { flex: plan.out.length }]} />
          </>
        )}
      </View>
      <View style={styles.who}>
        <Text style={styles.whoLine}>
          <Text style={styles.strong}>{plan.in.length} in</Text>
          {plan.in.length > 0 ? `: ${names(plan.in)}` : ''}
        </Text>
        {plan.out.length > 0 && (
          <Text style={styles.whoLine}>
            {plan.out.length} out: {names(plan.out)}
          </Text>
        )}
        {plan.no_answer.length > 0 && isOpen && (
          <Text style={styles.whoLine}>
            {plan.no_answer.length} haven't answered: {names(plan.no_answer)}
          </Text>
        )}
      </View>

      {isOpen && (
        <View style={styles.answerRow}>
          <Text style={styles.answerQ}>{plan.my_answer === 'in' ? "You're in" : plan.my_answer === 'out' ? "You're out" : 'Can you play?'}</Text>
          <Pressable disabled={busy || plan.my_answer === 'in'} onPress={() => act(() => teamsApi.vote(teamId, plan.id, 'in'), refreshMyTeams)} style={[plan.my_answer === 'in' ? styles.inBtn : styles.outBtn, busy && styles.dim]}>
            <Text style={plan.my_answer === 'in' ? styles.inText : styles.outText}>In</Text>
          </Pressable>
          <Pressable disabled={busy || plan.my_answer === 'out'} onPress={() => act(() => teamsApi.vote(teamId, plan.id, 'out'), refreshMyTeams)} style={[plan.my_answer === 'out' ? styles.outBtnOn : styles.outBtn, busy && styles.dim]}>
            <Text style={plan.my_answer === 'out' ? styles.outTextOn : styles.outText}>Out</Text>
          </Pressable>
        </View>
      )}

      {isOpen && canOrganize && (
        <View style={styles.orgBox}>
          {confirmCancel ? (
            <>
              <Text style={styles.help}>Call off this plan? Nobody has paid, so there's nothing to refund.</Text>
              <View style={styles.row}>
                <Pressable disabled={busy} onPress={() => act(() => teamsApi.cancelPlan(teamId, plan.id), refreshMyTeams)} style={[styles.btn, styles.btnDanger, styles.flex1]}>
                  <Text style={styles.btnText}>Call it off</Text>
                </Pressable>
                <Pressable onPress={() => setConfirmCancel(false)} style={styles.btnGhost}>
                  <Text style={styles.btnGhostText}>Keep it</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Pressable
                disabled={busy || plan.in.length === 0}
                onPress={() =>
                  act(async () => {
                    const { session } = await teamsApi.bookPlan(teamId, plan.id);
                    refreshMyTeams();
                    router.push(`/player/sessions/${session.id}` as any);
                  })
                }
                style={[styles.btn, (busy || plan.in.length === 0) && styles.dim]}
              >
                <Text style={styles.btnText}>{busy ? 'Booking…' : `Book it with the ${plan.in.length} who are in`}</Text>
              </Pressable>
              {plan.in.length > 0 && (
                <Text style={styles.help}>
                  KES {cost.toLocaleString()} for the pitch, about KES {Math.ceil(cost / plan.in.length).toLocaleString()} each with {plan.in.length} {plan.in.length === 1 ? 'player' : 'players'}, less as more join. Each gets an invite and pays their own share.
                </Text>
              )}
              <Pressable onPress={() => setConfirmCancel(true)}>
                <Text style={styles.dangerLink}>Call off this plan</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      {plan.status === 'booked' && plan.session_id && (
        <Pressable onPress={() => router.push(`/player/sessions/${plan.session_id}` as any)}>
          <Text style={styles.link}>Go to the game ›</Text>
        </Pressable>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

export default function TeamPlanPage() {
  const { id, new: newParam } = useLocalSearchParams<{ id: string; new?: string }>();
  const teams = useMyTeams();
  const team = teams?.find((t) => t.id === id) ?? null;
  const router = useRouter();
  // Not joined yet: the accept card lives on Squad.
  useEffect(() => {
    if (team?.my_status === 'invited') router.replace(`/player/teams/${id}/squad` as any);
  }, [team?.my_status, id]);
  const [plans, setPlans] = useState<TeamPlan[] | null>(null);
  const [canOrganize, setCanOrganize] = useState(false);
  const [creating, setCreating] = useState(newParam === '1');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await teamsApi.plans(id);
      setPlans(res.plans);
      setCanOrganize(res.can_organize);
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
  const open = (plans ?? []).filter((p) => p.status === 'open' && new Date(p.start_at).getTime() > now);
  const done = (plans ?? []).filter((p) => !open.includes(p)).reverse();

  return (
    <View style={styles.page}>
      <View>
        <Text style={styles.title}>Plan</Text>
        <Text style={styles.subtitle}>Ask the team when they can play. Book it when enough are in.</Text>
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
            {canOrganize ? 'Pick a venue and a time, and everyone on the team gets asked if they can make it.' : 'When the captain or an organiser asks the team about a game, it shows here for you to answer.'}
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
  dangerLink: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.danger, marginTop: 4 },
  strong: { fontFamily: fonts.sansBold, color: colors.text },

  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnDanger: { backgroundColor: colors.danger },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  dim: { opacity: 0.45 },

  form: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.accent, borderRadius: radius.lg, padding: 16, gap: 8 },
  formTitle: { fontFamily: fonts.serifMedium, fontSize: 19, color: colors.text, marginBottom: 2 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.textSoft },
  chipTextOn: { color: colors.text, fontFamily: fonts.sansBold },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text },

  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20, gap: 8, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text },
  emptyBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, textAlign: 'center', maxWidth: 400, lineHeight: 19 },

  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 10 },
  cardDone: { opacity: 0.7 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  when: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  venue: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text, marginTop: 1 },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 1 },
  pillGood: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.accentSoft, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillMuted: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft, backgroundColor: colors.surface2, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },

  tallyBar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.surface2 },
  segIn: { backgroundColor: colors.accent },
  segWait: { backgroundColor: colors.border },
  segOut: { backgroundColor: colors.danger, opacity: 0.6 },
  who: { gap: 2 },
  whoLine: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },

  answerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  answerQ: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  inBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 22 },
  inText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  outBtn: { borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border },
  outText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  outBtnOn: { borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 18, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.textSoft },
  outTextOn: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },

  orgBox: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  sectionLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
});
