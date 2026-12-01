/**
 * Local-timezone YYYY-MM-DD date helpers.
 * Avoids `Date.toISOString().slice(0, 10)` which shifts midnight local time
 * (e.g. IST +05:30) backward into the previous UTC day.
 */

export function toLocalISODate(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayISO(): string {
  return toLocalISODate(new Date());
}

export function startOfMonthISO(ref: Date = new Date()): string {
  return toLocalISODate(new Date(ref.getFullYear(), ref.getMonth(), 1));
}

export function addDaysISO(days: number, ref: Date = new Date()): string {
  const copy = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + days);
  return toLocalISODate(copy);
}

/**
 * Number of calendar days from local today until `dateStr` (YYYY-MM-DD).
 * Negative values mean the date is in the past.
 */
export function daysUntil(dateStr: string, ref: Date = new Date()): number {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const targetMs = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
    : new Date(dateStr).setHours(0, 0, 0, 0);
  const todayMs = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  return Math.ceil((targetMs - todayMs) / 86_400_000);
}
