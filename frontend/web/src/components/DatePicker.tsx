import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { addDays, dateOptions, formatKenyaDate, kenyaToday } from '../lib/slots';

// All dates here are Nairobi calendar days ("YYYY-MM-DD") — see slots.ts.

// How far ahead a date can be picked. The backend has no booking horizon,
// so this is purely a UI choice — long enough for planning a match or a
// tournament weekend, short enough that a calendar stays manageable.
export const MAX_DAYS_AHEAD = 90;

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** True when `date` (YYYY-MM-DD) is today or later and within the bookable window. */
export function isPickableDate(date: string | undefined): date is string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const today = kenyaToday();
  return date >= today && date <= addDays(today, MAX_DAYS_AHEAD);
}

/** "Sat, 12 Dec" — same wording the quick chips use. */
export function shortDateLabel(date: string): string {
  const quick = dateOptions().find((d) => d.date === date);
  if (quick) return quick.label;
  return formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
}

const TILE_W = 58;
const TILE_GAP = 8;
const STEP = TILE_W + TILE_GAP;

// A horizontal strip of every pickable date (today → MAX_DAYS_AHEAD),
// swipeable on phones, with arrows on wider screens. The calendar button
// at the end is a shortcut for jumping far ahead; picking there scrolls
// the strip to that date so the choice is always visible in the strip.
export function DatePicker({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const days = useMemo(() => {
    const today = kenyaToday();
    const out: { date: string; top: string; day: number; month: string }[] = [];
    for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      out.push({
        date,
        top: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : formatKenyaDate(date, { weekday: 'short' }),
        day: Number(date.slice(8)),
        month: formatKenyaDate(date, { month: 'short' }),
      });
    }
    return out;
  }, []);
  const [open, setOpen] = useState(false);
  const scroller = useRef<ScrollView>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);

  // Keep the selected date in view (one tile of context on its left).
  useEffect(() => {
    const i = days.findIndex((d) => d.date === value);
    if (i < 0) return;
    const left = i * STEP;
    if (viewW && left >= x && left + TILE_W <= x + viewW) return;
    scroller.current?.scrollTo({ x: Math.max(0, left - STEP), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, days, viewW]);

  const page = (dir: 1 | -1) => scroller.current?.scrollTo({ x: Math.max(0, x + dir * Math.max(STEP, viewW - STEP)), animated: true });
  const atStart = x <= 2;
  const atEnd = viewW > 0 && x + viewW >= days.length * STEP - TILE_GAP - 2;
  const selectedMonth = formatKenyaDate(value, { month: 'long', year: 'numeric' });

  return (
    <View>
      <Text style={styles.monthLabel}>{selectedMonth}</Text>
      <View style={styles.stripRow}>
        {wide && (
          <Pressable onPress={() => page(-1)} disabled={atStart} accessibilityLabel="Earlier dates" style={[styles.navBtn, atStart && styles.navBtnOff]}>
            <Chevron dir="left" />
          </Pressable>
        )}
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
          scrollEventThrottle={32}
          onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
          style={styles.strip}
          contentContainerStyle={styles.stripContent}
        >
          {days.map((d) => {
            const active = d.date === value;
            return (
              <Pressable
                key={d.date}
                onPress={() => {
                  onChange(d.date);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={formatKenyaDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                style={[styles.tile, active && styles.tileActive]}
              >
                <Text style={[styles.tileTop, active && styles.tileTextActive]}>{d.top}</Text>
                <Text style={[styles.tileDay, active && styles.tileTextActive]}>{d.day}</Text>
                <Text style={[styles.tileMonth, active && styles.tileTextActive]}>{d.month}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {wide && (
          <Pressable onPress={() => page(1)} disabled={atEnd} accessibilityLabel="Later dates" style={[styles.navBtn, atEnd && styles.navBtnOff]}>
            <Chevron dir="right" />
          </Pressable>
        )}
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel="Open calendar"
          accessibilityState={{ expanded: open }}
          style={[styles.calBtn, open && styles.calBtnOpen]}
        >
          <CalendarIcon color={open ? colors.accent : colors.textSoft} />
        </Pressable>
      </View>

      {open && (
        <MonthCalendar
          value={value}
          onPick={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      )}
    </View>
  );
}

function MonthCalendar({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  const today = useMemo(kenyaToday, []);
  const lastDay = useMemo(() => addDays(today, MAX_DAYS_AHEAD), [today]);

  // Month being shown, as its first day ("YYYY-MM-01"). Opens on the selected date's month.
  const [month, setMonth] = useState(() => `${value.slice(0, 7)}-01`);

  const canPrev = month > `${today.slice(0, 7)}-01`;
  const canNext = month < `${lastDay.slice(0, 7)}-01`;

  // Monday-first grid: leading blanks, then each day of the month. Pure
  // calendar arithmetic in UTC, so no time zone can shift a day.
  const cells = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const out: (string | null)[] = Array(lead).fill(null);
    for (let i = 0; i < days; i++) out.push(addDays(month, i));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10));
  };

  return (
    <View style={styles.calendar}>
      <View style={styles.calHead}>
        <Pressable onPress={() => canPrev && shift(-1)} disabled={!canPrev} accessibilityLabel="Previous month" style={[styles.navBtn, !canPrev && styles.navBtnOff]}>
          <Chevron dir="left" />
        </Pressable>
        <Text style={styles.calTitle}>{formatKenyaDate(month, { month: 'long', year: 'numeric' })}</Text>
        <Pressable onPress={() => canNext && shift(1)} disabled={!canNext} accessibilityLabel="Next month" style={[styles.navBtn, !canNext && styles.navBtnOff]}>
          <Chevron dir="right" />
        </Pressable>
      </View>

      <View style={styles.grid}>
        {WEEKDAYS.map((w) => (
          <View key={w} style={styles.cell}>
            <Text style={styles.weekday}>{w}</Text>
          </View>
        ))}
        {cells.map((date, i) => {
          if (!date) return <View key={`b${i}`} style={styles.cell} />;
          const off = date < today || date > lastDay;
          const selected = date === value;
          const isToday = date === today;
          return (
            <View key={date} style={styles.cell}>
              <Pressable
                disabled={off}
                onPress={() => onPick(date)}
                accessibilityRole="button"
                accessibilityState={{ disabled: off, selected }}
                accessibilityLabel={formatKenyaDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}
                style={[styles.day, isToday && styles.dayToday, selected && styles.daySelected]}
              >
                <Text style={[styles.dayText, off && styles.dayTextOff, selected && styles.dayTextSelected]}>{Number(date.slice(8))}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function CalendarIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Rect x={3.5} y={5} width={17} height={15.5} rx={2.5} stroke={color} strokeWidth={1.8} />
      <Path d="M3.5 10h17M8 3v4M16 3v4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} stroke={colors.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  monthLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.textSoft, marginBottom: 8 },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  strip: { flex: 1 },
  stripContent: { gap: TILE_GAP, paddingVertical: 2 },
  tile: { width: TILE_W, paddingVertical: 8, alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tileActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tileTop: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.textSoft },
  tileDay: { fontFamily: fonts.sansBold, fontSize: 19, lineHeight: 24, color: colors.text },
  tileMonth: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.textSoft },
  tileTextActive: { color: colors.accentText },
  calBtn: { width: 44, alignSelf: 'stretch', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  calBtnOpen: { borderColor: colors.accent },

  calendar: { marginTop: 12, maxWidth: 340, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14 },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  calTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  navBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  navBtnOff: { opacity: 0.25 },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%` as any, alignItems: 'center', paddingVertical: 2 },
  weekday: { fontFamily: fonts.sans, fontSize: 11, color: colors.textSoft, paddingVertical: 6 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayToday: { borderWidth: 1, borderColor: colors.border },
  daySelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text },
  dayTextOff: { color: colors.textSoft, opacity: 0.4 },
  dayTextSelected: { color: colors.accentText },
});
