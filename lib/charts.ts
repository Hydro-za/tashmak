/** Date (YYYY-MM-DD) in South African time for a timestamp. */
export const saDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

const addDays = (day: string, n: number) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monday = (day: string) => addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));

export type Point = { start: string; label: string; value: number };

/** Sum values into Monday-start weeks, oldest first, ending with the week that contains `today`. */
export function weeklyTotals(rows: { day: string; value: number }[], weeks: number, today: string): Point[] {
  const first = addDays(monday(today), -7 * (weeks - 1));
  const out: Point[] = Array.from({ length: weeks }, (_, i) => {
    const start = addDays(first, 7 * i);
    return { start, label: new Date(start + 'T12:00:00Z').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', timeZone: 'UTC' }), value: 0 };
  });
  for (const r of rows) {
    if (!r.day || r.day < first) continue;
    const i = Math.floor((Date.parse(monday(r.day)) - Date.parse(first)) / (7 * 864e5));
    if (i >= 0 && i < weeks) out[i].value += Number(r.value) || 0;
  }
  return out;
}

/** Number of whole weeks a from–to range spans (at least 1). */
export const weeksBetween = (from: string, to: string) => Math.max(1, Math.floor((Date.parse(monday(to)) - Date.parse(monday(from))) / (7 * 864e5)) + 1);
