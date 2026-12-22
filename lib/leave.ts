/** Leave, dated records and month maths for the employee file and the calendars. Days are YYYY-MM-DD strings. */
export const LEAVE_KIND: Record<string, string> = { annual: 'Annual leave', sick: 'Sick leave', family: 'Family leave', unpaid: 'Unpaid leave', other: 'Other' };
export const RECORD_KIND: Record<string, string> = { note: 'Note', praise: 'Good work', warning: 'Warning', training: 'Training' };

export const isDay = (v: any) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
export const addDays = (day: string, n: number) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Every day from one date to another, both included (at most a year and a day). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  if (isDay(from) && isDay(to)) for (let d = from; d <= to && out.length < 367; d = addDays(d, 1)) out.push(d);
  return out;
}
const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay();
const FIXED: Record<string, string> = { '01-01': "New Year's Day", '03-21': 'Human Rights Day', '04-27': 'Freedom Day', '05-01': "Workers' Day", '06-16': 'Youth Day', '08-09': "National Women's Day", '09-24': 'Heritage Day', '12-16': 'Day of Reconciliation', '12-25': 'Christmas Day', '12-26': 'Day of Goodwill' };
/** Easter Sunday (Gregorian calendar). */
function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}
/** Name of the South African public holiday on a day, or ''. A holiday on a Sunday also makes the Monday a holiday. */
// shortcut: one-off days the government declares (like election days) are not known here, add them to a list when one comes up
export function holiday(day: string): string {
  const e = easter(Number(day.slice(0, 4))), before = addDays(day, -1);
  return FIXED[day.slice(5)] || (day === addDays(e, -2) ? 'Good Friday' : day === addDays(e, 1) ? 'Family Day' : weekday(day) === 1 && FIXED[before.slice(5)] ? FIXED[before.slice(5)] + ' (observed)' : '');
}
/** Monday to Friday days in a range, without public holidays: the suggested number of leave days. */
export const workdays = (from: string, to: string) => daysBetween(from, to).filter(d => weekday(d) % 6 !== 0 && !holiday(d)).length;

export const isMonth = (v: any) => typeof v === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
export const shiftMonth = (month: string, n: number) => { const d = new Date(month + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
export const monthLabel = (month: string) => new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z'));
/** The days shown for a month: whole weeks, Monday first. */
export function monthDays(month: string): string[] {
  const first = month + '-01', last = addDays(shiftMonth(month, 1) + '-01', -1);
  return daysBetween(addDays(first, -((weekday(first) + 6) % 7)), addDays(last, (7 - weekday(last)) % 7));
}
