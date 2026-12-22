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
/** Monday to Friday days in a range: the suggested number of leave days. */
export const workdays = (from: string, to: string) => daysBetween(from, to).filter(d => weekday(d) % 6 !== 0).length;

export const isMonth = (v: any) => typeof v === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
export const shiftMonth = (month: string, n: number) => { const d = new Date(month + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
export const monthLabel = (month: string) => new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z'));
/** The days shown for a month: whole weeks, Monday first. */
export function monthDays(month: string): string[] {
  const first = month + '-01', last = addDays(shiftMonth(month, 1) + '-01', -1);
  return daysBetween(addDays(first, -((weekday(first) + 6) % 7)), addDays(last, (7 - weekday(last)) % 7));
}
