'use server';
import { revalidatePath } from 'next/cache';
import { requireOwner } from '@/lib/session';
import { friendlyError, fmtDate } from '@/lib/labels';
import { LEAVE_KIND, RECORD_KIND, isDay, daysBetween } from '@/lib/leave';

type R = { ok: boolean; error?: string };
const bad = (error: string): R => ({ ok: false, error });
const isId = (v: any) => /^[0-9a-f-]{36}$/i.test(String(v));
const failed = (e: any): R => { console.error('Employee file action failed:', e); return bad(friendlyError(e)); };
const done = (userId?: string): R => { revalidatePath('/employees'); if (userId) revalidatePath('/employees/' + userId); return { ok: true }; };

export type EmployeeFile = { job_title: string; start_date: string; birthday: string; id_number: string; address: string; emergency_name: string; emergency_phone: string; annual_leave_days: string };
export async function saveEmployeeFile(userId: string, f: EmployeeFile): Promise<R> {
  const { sb, user } = await requireOwner();
  if (!isId(userId)) return bad('Choose a valid employee.');
  const days = Number(f.annual_leave_days);
  if (String(f.annual_leave_days).trim() === '' || !(days >= 0 && days <= 100)) return bad('Leave days per year must be between 0 and 100.');
  for (const [v, l] of [[f.start_date, 'start date'], [f.birthday, 'birthday']]) if (v && !isDay(v)) return bad('Enter a valid ' + l + '.');
  const text = (v: string, max: number) => String(v || '').trim().slice(0, max) || null;
  const { error } = await sb.from('employee_files').upsert({ user_id: userId, job_title: text(f.job_title, 120), start_date: f.start_date || null, birthday: f.birthday || null, id_number: text(f.id_number, 40), address: text(f.address, 500),
    emergency_name: text(f.emergency_name, 120), emergency_phone: text(f.emergency_phone, 40), annual_leave_days: days, updated_by: user.id, updated_at: new Date().toISOString() });
  return error ? failed(error) : done(userId);
}
export async function addLeave(userId: string, kind: string, from: string, to: string, days: number, note: string): Promise<R> {
  const { sb } = await requireOwner();
  if (!isId(userId)) return bad('Choose an employee.');
  if (!LEAVE_KIND[kind]) return bad('Choose the kind of leave.');
  if (!isDay(from) || !isDay(to)) return bad('Choose the first and last day.');
  if (to < from) return bad('The last day is before the first day.');
  const span = daysBetween(from, to).length;
  if (span > 366) return bad('One entry can cover at most a year.');
  if (!(days > 0 && days <= span)) return bad(`Leave days must be between 0.5 and ${span}.`);
  if (note.length > 500) return bad('Keep the note under 500 characters.');
  const { data: clash, error: clashError } = await sb.from('employee_leave').select('start_date,end_date').eq('user_id', userId).lte('start_date', to).gte('end_date', from).limit(1);
  if (clashError) return failed(clashError);
  if (clash.length) return bad(`They already have leave from ${fmtDate(clash[0].start_date)} to ${fmtDate(clash[0].end_date)}. Remove that first.`);
  const { error } = await sb.from('employee_leave').insert({ user_id: userId, kind, start_date: from, end_date: to, days, note: note.trim() || null });
  return error ? failed(error) : done(userId);
}
export async function addRecord(userId: string, kind: string, date: string, body: string): Promise<R> {
  const { sb } = await requireOwner();
  if (!isId(userId)) return bad('Choose a valid employee.');
  if (!RECORD_KIND[kind]) return bad('Choose the kind of record.');
  if (!isDay(date)) return bad('Choose a date.');
  if (!body.trim()) return bad('Write what happened first.');
  if (body.length > 2000) return bad('Keep it under 2000 characters.');
  const { error } = await sb.from('employee_records').insert({ user_id: userId, kind, record_date: date, body: body.trim() });
  return error ? failed(error) : done(userId);
}
export async function removeEmployeeEntry(table: 'employee_leave' | 'employee_records', id: string): Promise<R> {
  const { sb } = await requireOwner();
  if (!['employee_leave', 'employee_records'].includes(table) || !isId(id)) return bad('That entry could not be found.');
  const { data, error } = await sb.from(table).delete().eq('id', id).select('user_id');
  return error ? failed(error) : done(data[0]?.user_id);
}
