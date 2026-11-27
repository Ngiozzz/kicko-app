import { BookedSlot } from './venuesApi';

// Every venue is in Kenya, so every slot, date and "today" is Kenya time
// (EAT, UTC+3, no daylight saving) — never the visitor's phone clock. A
// player in London booking 11:00 for a friend in Syokimau must get 11:00
// Nairobi, not 11:00 London. Dates are passed around as "YYYY-MM-DD"
// strings meaning a Nairobi calendar day.
export const KENYA_TZ = 'Africa/Nairobi';
const KENYA_OFFSET = '+03:00';
const KENYA_OFFSET_MS = 3 * 60 * 60 * 1000;

/** The Nairobi calendar date (YYYY-MM-DD) that the instant `d` falls on. */
export function localDate(d: Date): string {
  return new Date(d.getTime() + KENYA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Today's date in Nairobi. */
export function kenyaToday(): string {
  return localDate(new Date());
}

/** `date` plus `n` calendar days (pure date arithmetic, no time zone involved). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Midday on a Nairobi date — a safe instant for formatting that date's labels. */
export function kenyaNoon(date: string): Date {
  return new Date(`${date}T12:00:00${KENYA_OFFSET}`);
}

/** Formats a Nairobi date with toLocaleDateString options, always in Kenya time. */
export function formatKenyaDate(date: string, opts: Intl.DateTimeFormatOptions): string {
  return kenyaNoon(date).toLocaleDateString('en-KE', { ...opts, timeZone: KENYA_TZ });
}

export function dateOptions(): { date: string; label: string }[] {
  const today = kenyaToday();
  const out = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatKenyaDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
    out.push({ date, label });
  }
  return out;
}

export function hourSlots(openingTime: string, closingTime: string): number[] {
  const startHour = Number(openingTime.slice(0, 2));
  const endHour = Number(closingTime.slice(0, 2));
  const hours: number[] = [];
  for (let h = startHour; h < endHour; h++) hours.push(h);
  return hours;
}

/** The one-hour block starting at `hour`:00 Nairobi time on `date`. */
export function slotRange(date: string, hour: number) {
  const start = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00${KENYA_OFFSET}`);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { start, end };
}

export function overlaps(start: Date, end: Date, booked: BookedSlot[]) {
  return booked.some((b) => start < new Date(b.end_at) && end > new Date(b.start_at));
}

/** Whether a venue has at least one bookable (not taken, not past) hour slot on the given date. */
export function hasOpenSlot(openingTime: string, closingTime: string, date: string, booked: BookedSlot[]): boolean {
  const now = Date.now();
  return hourSlots(openingTime, closingTime).some((hour) => {
    const { start, end } = slotRange(date, hour);
    return start.getTime() >= now && !overlaps(start, end, booked);
  });
}

/** The hours (e.g. 18 for 18:00) still bookable at a venue on a date: inside opening hours, not taken, not already started. */
export function freeHours(openingTime: string, closingTime: string, date: string, booked: BookedSlot[]): number[] {
  const now = Date.now();
  return hourSlots(openingTime, closingTime).filter((hour) => {
    const { start, end } = slotRange(date, hour);
    return start.getTime() >= now && !overlaps(start, end, booked);
  });
}
