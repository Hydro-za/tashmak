import { requirePerm } from '@/lib/session';
import AutoRefresh from '@/components/AutoRefresh';
import FullScreenButton from '@/components/FullScreenButton';
import Logo from '@/components/Logo';
import { sortJobs, staffNames } from '@/lib/jobs';
import { fmtDate, overdueDays, todaySA } from '@/lib/labels';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Job board' };

const COLS: [string, string[]][] = [['Design', ['design', 'design_review']], ['Queued', ['queued']], ['In production', ['in_production', 'rework']], ['Quality check', ['qc']], ['Ready', ['completed', 'ready_collection', 'ready_delivery']]];
const PER_COLUMN = 8;
/** The workshop wall board. Read-only, no prices. */
export default async function Tv() {
  const { sb } = await requirePerm('jobs.view_all');
  const [{ data, error }, names] = await Promise.all([sb.from('jobs').select('id,number,title,customer_name,status,priority,due_date,created_at,job_assignments(user_id,active,stage)').in('status', COLS.flatMap(c => c[1])).is('archived_at', null).limit(1000), staffNames(sb)]);
  if (error) throw new Error('Could not load the job board.');
  const today = todaySA(), jobs = [...data].sort(sortJobs), now = new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' }).format(new Date());
  const team = (j: any) => [...new Set<string>(j.job_assignments.filter((a: any) => a.active && (a.stage === 'design') === ['design', 'design_review'].includes(j.status)).map((a: any) => String(names[a.user_id] || '').split(' ')[0]).filter(Boolean))].join(', ');
  return <main className="tv"><AutoRefresh seconds={60} />
    <header><Logo width={190} /><div className="tv-time">{now}</div><FullScreenButton /></header>
    <div className="tv-cols">{COLS.map(([label, statuses]) => { const rows = jobs.filter(j => statuses.includes(j.status)); return <section key={label}><h2>{label}<b>{rows.length}</b></h2>
      {rows.slice(0, PER_COLUMN).map(j => { const late = overdueDays(j.due_date, j.status); return <article key={j.id} className={late > 0 ? 'late' : j.priority === 'urgent' ? 'urgent' : ''}><b>{j.title || j.number}</b><span>{j.customer_name}</span>
        <small><em>{late > 0 ? `${late} day${late > 1 ? 's' : ''} late` : j.due_date === today ? 'Due today' : j.due_date ? 'Due ' + fmtDate(j.due_date) : 'No due date'}</em>{j.priority === 'urgent' && <em>Urgent</em>}{team(j)}</small></article>; })}
      {rows.length > PER_COLUMN && <p>+ {rows.length - PER_COLUMN} more</p>}</section>; })}</div></main>;
}
