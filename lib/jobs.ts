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
  const [items, asg, act, notes, files, supplied, qc, names] = await Promise.all([
    sb.from('job_items').select('*').eq('job_id', id).order('position'), sb.from('job_assignments').select('*').eq('job_id', id).eq('active', true),
    sb.from('job_activity').select('*').eq('job_id', id).order('created_at', { ascending: false }), sb.from('job_notes').select('*').eq('job_id', id).order('created_at', { ascending: false }),
    sb.from('file_attachments').select('*').eq('job_id', id).is('archived_at', null).order('created_at', { ascending: false }),
    sb.from('customer_supplied_items').select('*').eq('job_id', id).order('received_at', { ascending: false }), sb.from('qc_checks').select('*').eq('job_id', id).order('created_at', { ascending: false }), Promise.resolve(null)]);
  const queryErrors = [items.error, asg.error, act.error, notes.error, files.error, supplied.error, qc.error].filter(Boolean);
  if (queryErrors.length) throw new Error(`Could not load complete job details: ${queryErrors.map((e: any) => e.message).join('; ')}`);
  const namesMap = await staffNames(sb);
  const fl = files.data || []; const urls: Record<string, string> = {};
  if (fl.length) {
    const { data: signed, error: signedError } = await sb.storage.from('job-files').createSignedUrls(fl.map((f: any) => f.storage_path), 3600);
    if (signedError) throw new Error(`Could not load job attachments: ${signedError.message}`);
    (signed || []).forEach((s: any, i: number) => { if (s.signedUrl) urls[fl[i].id] = s.signedUrl; });
  }
  return { job, items: items.data || [], assignments: asg.data || [], activity: act.data || [], notes: notes.data || [], files: fl, urls, supplied: supplied.data || [], qc: qc.data || [], names: namesMap };
}

/** A job is "mine to work on" while it is in a stage my permissions cover. */
export function isMine(perms: string[], status: string) {
  const d = perms.includes('jobs.work_design'), p = perms.includes('jobs.work_production'), q = perms.includes('qc.perform');
  if (d && ['design', 'design_review'].includes(status)) return true;
  if (p && ['queued', 'in_production', 'rework'].includes(status)) return true;
  if (q && status === 'qc') return true;
  return !d && !p && !q ? ['design', 'design_review', 'queued', 'in_production', 'rework', 'qc'].includes(status) : false;
}
