import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { BookedSlot } from '../lib/venuesApi';
import { overlaps, slotRange } from '../lib/slots';

// Shared "pick a time" grid for the public venue page and the signed-in
// booking page, so both behave exactly alike:
//   - first tap = the time the game starts (1 hour by default)
//   - second tap = the time it ends ("11 then 13" = 11:00–13:00, 2 hours)
//   - closing time is the last button, usable only as an end
//   - hours that have already started are blacked out and can't be
//     tapped, kept current by a live clock (Kenya time, see slots.ts)
//   - booked hours are dashed and marked "Booked"

// Mirrors MAX_BOOKING_HOURS in backend/src/services/pricing.service.ts.
export const MAX_BOOKING_HOURS = 12;

/** A picked game: start and end hour ({11, 13} = 11:00–13:00). `ended` is false until the end has been tapped. */
export type TimeRange = { start: number; end: number; ended: boolean };

export type HourState = { hour: number; past: boolean; taken: boolean };

/** Current time, re-read every 30 seconds so past hours black out on their own while the page stays open. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function hourStates(date: string, hours: number[], booked: BookedSlot[], now: number): HourState[] {
  return hours.map((hour) => {
    const { start, end } = slotRange(date, hour);
    return { hour, past: start.getTime() <= now, taken: overlaps(start, end, booked) };
  });
}

export function isFreeHour(states: HourState[], h: number): boolean {
  return states.some((s) => s.hour === h && !s.past && !s.taken);
}

function allFree(states: HourState[], from: number, to: number): boolean {
  for (let h = from; h <= to; h++) if (!isFreeHour(states, h)) return false;
  return true;
}

/** The range if it's still bookable (no hour in it taken or started since), else null. */
export function validRange(range: TimeRange | null, states: HourState[]): TimeRange | null {
  return range && allFree(states, range.start, range.end - 1) ? range : null;
}

/** Turn a ?hour=&hours= handoff into a range (not yet validated). */
export function rangeFromParams(hour: string | undefined, hours: string | undefined): TimeRange | null {
  if (hour === undefined || !/^\d{1,2}$/.test(hour)) return null;
  const start = Number(hour);
  const n = hours && /^\d{1,2}$/.test(hours) ? Math.min(Math.max(Number(hours), 1), MAX_BOOKING_HOURS) : 1;
  return { start, end: start + n, ended: n > 1 };
}

export function hhmm(hour: number): string {
  return `${String(hour % 24).padStart(2, '0')}:00`;
}

export function TimePicker({
  date,
  states,
  closeHour,
  value,
  onChange,
  now,
}: {
  date: string;
  states: HourState[];
  closeHour: number;
  value: TimeRange | null;
  onChange: (range: TimeRange | null) => void;
  now: number;
}) {
  const picked = validRange(value, states);
  const choosingEnd = !!picked && !picked.ended;
  // A time can be the end if every hour from the start up to it is open
  // and the game stays within MAX_BOOKING_HOURS. The end itself may be a
  // booked hour or closing time — the game is over by then.
  const canEndAt = (t: number) => !!picked && t > picked.start && t - picked.start <= MAX_BOOKING_HOURS && allFree(states, picked.start, t - 1);
  const closePast = slotRange(date, closeHour).start.getTime() <= now;

  function press(t: number) {
    if (choosingEnd && picked) {
      if (t === picked.start) return onChange(null);
      if (canEndAt(t)) return onChange({ start: picked.start, end: t, ended: true });
    }
    if (isFreeHour(states, t)) onChange({ start: t, end: t + 1, ended: false });
  }

  const times: { hour: number; past: boolean; taken: boolean; isClose: boolean }[] = [
    ...states.map((s) => ({ ...s, isClose: false })),
    { hour: closeHour, past: closePast, taken: false, isClose: true },
  ];

  return (
    <View style={styles.grid}>
      {times.map(({ hour: t, past, taken, isClose }) => {
        const isStart = !!picked && t === picked.start;
        const isEnd = !!picked && t === picked.end;
        const inside = !!picked && t > picked.start && t < picked.end;
        const validEnd = choosingEnd && canEndAt(t);
        const enabled = !past && (validEnd || isStart || (!isClose && !taken));
        const showTaken = !past && taken && !validEnd && !isEnd;
        const closeIdle = isClose && !enabled && !isEnd && !past;
        const sub = past ? null : showTaken ? 'Booked' : isClose && !isEnd ? 'Closes' : null;
        return (
          <Pressable
            key={`${isClose ? 'c' : 'h'}${t}`}
            disabled={!enabled}
            onPress={() => press(t)}
            accessibilityRole="button"
            accessibilityState={{ disabled: !enabled, selected: isStart || isEnd }}
            accessibilityLabel={`${hhmm(t)}${past ? ', passed' : showTaken ? ', booked' : isClose ? ', closes' : ''}`}
            style={[
              styles.slot,
              past && styles.slotPast,
              showTaken && styles.slotTaken,
              closeIdle && styles.slotTaken,
              inside && styles.slotInside,
              (isStart || isEnd) && styles.slotPicked,
            ]}
          >
            <Text style={[styles.slotText, past && styles.slotTextPast, showTaken && styles.slotTextTaken, closeIdle && styles.slotTextMuted, (isStart || isEnd) && styles.slotTextPicked]}>{hhmm(t)}</Text>
            {sub && <Text style={styles.slotSub}>{sub}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  slot: { minWidth: 76, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, cursor: 'pointer' } as any,
  // Already started: blacked out, no border, no label, not clickable.
  slotPast: { backgroundColor: colors.bg, borderColor: 'transparent', opacity: 0.35, cursor: 'not-allowed' } as any,
  slotTaken: { backgroundColor: 'transparent', borderColor: colors.border, borderStyle: 'dashed', cursor: 'default' } as any,
  slotInside: { backgroundColor: colors.accentSoft },
  slotPicked: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  slotTextPast: { color: colors.textSoft },
  slotTextTaken: { color: colors.textSoft, textDecorationLine: 'line-through' },
  slotTextMuted: { color: colors.textSoft },
  slotTextPicked: { color: colors.accentText },
  slotSub: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.textSoft, marginTop: 2 },
});
