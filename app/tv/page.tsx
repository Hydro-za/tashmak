import { redirect } from 'next/navigation';
import { requirePerm } from '@/lib/session';
import AutoRefresh from '@/components/AutoRefresh';
import TvBoard from '@/components/TvBoard';
import { machineQueue, sortJobs, staffNames } from '@/lib/jobs';
import { JOB_STATUS, fmtDate, overdueDays, todaySA } from '@/lib/labels';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Job board' };

const DESIGN = ['design', 'design_review'], TODO = [...DESIGN, 'queued', 'in_production', 'rework', 'qc'], READY = ['completed', 'ready_collection', 'ready_delivery'];
/** The workshop wall board, for owners and designers. Read-only, no prices. */
export default async function Tv() {
  const me = await requirePerm('jobs.view_all'); const sb = me.sb;
  if (!me.can('jobs.work_design')) redirect('/dashboard');
  const [{ data, error }, names, { queue, free }, away] = await Promise.all([
    sb.from('jobs').select('id,number,title,customer_name,status,priority,due_date,created_at,job_assignments(user_id,active,stage)').in('status', [...TODO, ...READY]).is('archived_at', null).limit(1000),
    staffNames(sb), machineQueue(sb), sb.rpc('staff_away')]);
  if (error) throw new Error('Could not load the job board.');
  const today = todaySA(), late = (j: any) => overdueDays(j.due_date, j.status), first = (id: string) => String(names[id] || '').split(' ')[0];
  const team = (j: any) => [...new Set<string>(j.job_assignments.filter((a: any) => a.active && (a.stage === 'design') === DESIGN.includes(j.status)).map((a: any) => first(a.user_id)).filter(Boolean))].join(', ');
  const todo = data.filter(j => TODO.includes(j.status)).sort((a, b) => Number(late(b) > 0) - Number(late(a) > 0) || sortJobs(a, b));
  const count = (...s: string[]) => data.filter(j => s.includes(j.status)).length;
  return <main className="tv"><AutoRefresh seconds={60} />
    <TvBoard now={new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' }).format(new Date())}
      counts={[['Late', todo.filter(j => late(j) > 0).length, 'bad'], ['Due today', todo.filter(j => j.due_date === today).length, 'warn'], ['Design', count(...DESIGN), ''], ['Queued', count('queued'), ''], ['Production', count('in_production', 'rework'), ''], ['Quality check', count('qc'), ''], ['Ready', count(...READY), '']]}
      jobs={todo.map(j => { const d = late(j); return { id: j.id, title: j.title || j.number, sub: [j.number, j.customer_name].filter(Boolean).join(' · '), stage: [JOB_STATUS[j.status]?.label || j.status, team(j)].filter(Boolean).join(' · '), due: d > 0 ? `${d} day${d > 1 ? 's' : ''} late` : j.due_date === today ? 'Due today' : j.due_date ? 'Due ' + fmtDate(j.due_date) : 'No due date', late: d > 0, urgent: j.priority === 'urgent' }; })}
      machines={[...Object.entries(queue).sort(([a], [b]) => a.localeCompare(b)).map(([name, rows]) => { const now = rows.find(r => ['in_production', 'rework'].includes(r.jobs.status)); return { name, now: now ? now.product_name : 'Next: ' + rows[0].product_name, more: rows.length - 1 }; }), ...free.map(name => ({ name, now: 'Free', more: 0 }))]}
      ready={data.filter(j => READY.includes(j.status)).sort(sortJobs).map(j => ({ id: j.id, title: j.title || j.number, customer: j.customer_name || '' }))}
      away={(away.data || []).filter((l: any) => l.start_date <= today).map((l: any) => ({ name: names[l.user_id] || 'Someone', until: fmtDate(l.end_date) }))} />
  </main>;
}
