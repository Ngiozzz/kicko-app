/**
 * The start and end of one day in Kenya, as ISO strings for a query, or null
 * when the value isn't a real YYYY-MM-DD date (wrong shape, month 13, or
 * 30 February, which JavaScript would quietly turn into 2 March).
 */
export function kenyaDayRange(value: unknown): { start: string; end: string } | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return null;
  return {
    start: new Date(`${value}T00:00:00.000+03:00`).toISOString(),
    end: new Date(`${value}T23:59:59.999+03:00`).toISOString(),
  };
}
