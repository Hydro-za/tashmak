import type { SupabaseClient } from '@supabase/supabase-js';
import { fmtDate, todaySA } from '@/lib/labels';

export const PRIO_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
export const sortJobs = (a: any, b: any) => (PRIO_RANK[a.priority] - PRIO_RANK[b.priority]) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || String(a.created_at).localeCompare(String(b.created_at));

export type Staff = { id: string; full_name: string; role: string; active: boolean; deleted: boolean; role_name: string; can_design: boolean; can_produce: boolean; can_qc: boolean; hint?: string };
/** Everyone, including deactivated/deleted people (so history keeps their names). */
export async function staffDirectory(sb: SupabaseClient): Promise<Staff[]> {
  const { data, error } = await sb.rpc('staff_directory_v2');
  if (error) throw new Error(`Could not load the staff directory: ${error.message}`);
  return (data || []) as Staff[];
}
/** id -> display name. People without the employee-view permission (designers, production staff) still need the
 *  names of colleagues on jobs they can already see, so for them only id and name are read on the server. */
export async function staffNames(sb: SupabaseClient, ids?: string[]): Promise<Record<string, string>> {
  const { data, error } = await sb.rpc('staff_directory_v2');
  if (!error) return Object.fromEntries((data as Staff[] || []).map(d => [d.id, d.full_name + (d.deleted ? ' (removed)' : '')]));
  if (error.code !== '42501') throw new Error(`Could not load the staff directory: ${error.message}`);
  const { createAdminClient } = await import('@/lib/supabase/admin');
  let q = createAdminClient().from('profiles').select('id,full_name,deleted_at');
  if (ids) { const list = [...new Set(ids.filter(Boolean))]; if (!list.length) return {}; q = q.in('id', list); }
  const { data: rows, error: e2 } = await q;
  if (e2) throw new Error(`Could not load staff names: ${e2.message}`);
  return Object.fromEntries((rows || []).map((r: any) => [r.id, r.full_name + (r.deleted_at ? ' (removed)' : '')]));
}

/** id -> "On leave until 5 Jan" for people who are away now or within a month, shown where work is handed out. */
export async function awayHints(sb: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await sb.rpc('staff_away');
  if (error) { console.error('Could not load leave:', error); return {}; }
  const t = todaySA(), out: Record<string, string> = {};
  for (const l of data || []) out[l.user_id] ||= l.start_date <= t ? 'On leave until ' + fmtDate(l.end_date) : `On leave ${fmtDate(l.start_date)} – ${fmtDate(l.end_date)}`;
  return out;
}

export async function loadJobBundle(sb: SupabaseClient, id: string) {
  const { data: job, error: jobError } = await sb.from('jobs').select('*').eq('id', id).maybeSingle();
  if (jobError) throw new Error(`Could not load this job: ${jobError.message}`);
  if (!job) return null;
  const [items, asg, act, notes, supplied, qc, names] = await Promise.all([
    sb.from('job_items').select('*').eq('job_id', id).order('position'), sb.from('job_assignments').select('*').eq('job_id', id).eq('active', true),
    sb.from('job_activity').select('*').eq('job_id', id).order('created_at', { ascending: false }), sb.from('job_notes').select('*').eq('job_id', id).order('created_at', { ascending: false }),
    sb.from('customer_supplied_items').select('*').eq('job_id', id).order('received_at', { ascending: false }), sb.from('qc_checks').select('*').eq('job_id', id).order('created_at', { ascending: false }), Promise.resolve(null)]);
  const queryErrors = [items.error, asg.error, act.error, notes.error, supplied.error, qc.error].filter(Boolean);
  if (queryErrors.length) throw new Error(`Could not load complete job details: ${queryErrors.map((e: any) => e.message).join('; ')}`);
  const namesMap = await staffNames(sb);
  return { job, items: items.data || [], assignments: asg.data || [], activity: act.data || [], notes: notes.data || [], supplied: supplied.data || [], qc: qc.data || [], names: namesMap };
}

/** A job is "mine to work on" while it is in a stage my permissions cover. */
export function isMine(perms: string[], status: string) {
  const d = perms.includes('jobs.work_design'), p = perms.includes('jobs.work_production'), q = perms.includes('qc.perform');
  if (d && ['design', 'design_review'].includes(status)) return true;
  if (p && ['queued', 'in_production', 'rework'].includes(status)) return true;
  if (q && status === 'qc') return true;
  return !d && !p && !q ? ['design', 'design_review', 'queued', 'in_production', 'rework', 'qc'].includes(status) : false;
}

const WORKING = ['design', 'design_review', 'queued', 'in_production', 'rework'];
/** Unfinished job items per machine, most important first, and the machines with nothing waiting. */
export async function machineQueue(sb: SupabaseClient) {
  const [itemsR, machinesR] = await Promise.all([
    sb.from('job_items').select('id,product_name,qty_ordered,qty_completed,spec,jobs!inner(id,number,title,customer_name,status,priority,due_date,created_at,design_started_at)').in('jobs.status', WORKING).is('jobs.archived_at', null).neq('status', 'completed').limit(1000),
    sb.from('machines').select('name').order('name')]);
  if (itemsR.error || machinesR.error) throw new Error('Could not load the machine queue. Please refresh and try again.');
  const queue: Record<string, any[]> = {};
  for (const it of itemsR.data as any[]) {
    const machine = (Array.isArray(it.spec) ? it.spec : []).find((r: any) => r?.label === 'Machine')?.value || '';
    // one item can go through several machines ("DTF Printer, Heat Press")
    const list = String(machine).split(',').map(m => m.trim()).filter(Boolean);
    for (const m of list.length ? list : ['No machine chosen']) (queue[m] ||= []).push(it);
  }
  for (const rows of Object.values(queue)) rows.sort((a, b) => sortJobs(a.jobs, b.jobs));
  return { queue, free: machinesR.data.map((m: any) => m.name as string).filter(m => !queue[m]) };
}
