import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top } from '@/components/ui';
import MonthGrid from '@/components/MonthGrid';
import { todaySA, overdueDays, JOB_STATUS } from '@/lib/labels';
import { isMonth, monthDays } from '@/lib/leave';
import { sortJobs } from '@/lib/jobs';
export const dynamic = 'force-dynamic';
export default async function JobCalendar({ searchParams: searchParamsPromise }: { searchParams: Promise<{ month?: string }> }) {
  const searchParams = await searchParamsPromise;
  const me = await requirePerm('jobs.view_all'), today = todaySA(), month = isMonth(searchParams.month) ? searchParams.month! : today.slice(0, 7), days = monthDays(month);
  const open = () => me.sb.from('jobs').select('id,number,title,customer_name,status,priority,due_date,created_at,version', { count: 'exact' }).is('archived_at', null).not('status', 'in', '(job_done,cancelled)');
  const [jobsR, undated] = await Promise.all([open().gte('due_date', days[0]).lte('due_date', days[days.length - 1]).limit(1000), open().is('due_date', null).order('created_at', { ascending: false }).limit(20)]);
  if (jobsR.error || undated.error) throw new Error('Could not load the calendar. Please refresh and try again.');
  const events = [...jobsR.data].sort(sortJobs).map(j => ({ id: j.id, day: j.due_date, label: j.title || j.number, sub: (j.customer_name || '') + ' · ' + (JOB_STATUS[j.status]?.label || j.status), href: '/jobs/' + j.id, version: j.version,
    tone: overdueDays(j.due_date, j.status) > 0 ? 'bad' : j.priority === 'urgent' || j.priority === 'high' ? 'warn' : ['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice'].includes(j.status) ? 'ok' : 'info' }));
  const canMove = me.can('jobs.manage');
  return <div className="page-jobs"><Top title="Job calendar" sub="Open jobs on the day they are due."><Link href="/jobs" className="btn">← Job list</Link></Top>
    <MonthGrid month={month} today={today} events={events} base="/jobs/calendar" jobs={canMove} />
    <p className="muted cal-key"><span className="cal-dot bad" /> Overdue <span className="cal-dot warn" /> Urgent or high <span className="cal-dot info" /> Open <span className="cal-dot ok" /> Made, waiting for handover{canMove && <span className="cal-tip"> · Drag a job to change its due date.</span>}</p>
    {undated.data.length > 0 && <div className="card"><h2>No due date ({undated.count})</h2>{undated.data.map(j => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b> · {j.customer_name}</Link><span className="muted">{j.number}</span></div>)}</div>}
  </div>;
}
