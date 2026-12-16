import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, PrioBadge } from '@/components/ui';
import AutoRefresh from '@/components/AutoRefresh';
import { FINAL_JOB, fmtDate, todaySA } from '@/lib/labels';
import { sortJobs } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const me = await requirePerm('jobs.view_all'); const sb = me.sb;
  const t = todaySA();
  const [countsResult, attentionResult, workloadResult, acceptedResult] = await Promise.all([
    sb.rpc('dashboard_counts'),
    sb.from('jobs').select('id,title,number,customer_name,priority,status,due_date,created_at').is('archived_at', null)
      .or(`due_date.eq.${t},status.eq.qc`).order('created_at', { ascending: false }).limit(1000),
    me.can('employees.view') ? sb.rpc('employee_workload') : Promise.resolve({ data: [], error: null }),
    sb.from('quotes').select('id', { count: 'exact', head: true }).eq('status', 'accepted').is('job_id', null).is('archived_at', null)
  ]);

  if (countsResult.error) throw new Error('Could not load dashboard totals. Please refresh and try again.');
  if (attentionResult.error) throw new Error('Could not load jobs needing attention. Please refresh and try again.');
  if (workloadResult.error) throw new Error('Could not load team workload. Please refresh and try again.');
  if (acceptedResult.error) throw new Error('Could not load accepted quotes. Please refresh and try again.');

  const counts = countsResult.data || {};
  const attentionJobs = attentionResult.data || [];
  const dueTodayJobs = attentionJobs.filter((j: any) => j.due_date === t && !FINAL_JOB.includes(j.status));
  const qcJobs = attentionJobs.filter((j: any) => j.status === 'qc');
  const attention = [...new Map([...dueTodayJobs, ...qcJobs].map(j => [j.id, j])).values()].sort(sortJobs);
  const workload = workloadResult.data || [];
  const dueToday = Number(counts.due_today || 0);
  const production = Number(counts.waiting || 0) + Number(counts.design || 0) + Number(counts.in_production || 0) + Number(counts.qc || 0);
  const awaitingQc = Number(counts.qc || 0);
  const readyForHandoff = Number(counts.ready_collection || 0) + Number(counts.ready_delivery || 0);
  const readyForInvoice = Number(counts.ready_invoice || 0);
  const showTeam = me.can('employees.view');
  const stat = (label: string, value: number, href: string, danger = false) => <Link href={href} className="stat" style={{ textDecoration: 'none', borderColor: danger && value ? 'var(--bad)' : undefined }}><div className="k">{label}</div><div className="v" style={{ color: danger && value ? 'var(--bad)' : undefined }}>{value}</div></Link>;

  return <div className="page-dashboard">
    <AutoRefresh seconds={60} />
    <Top title="Dashboard" sub={fmtDate(t)}>
      {me.isOwner && <Link href="/quotes/new" className="btn primary">New quote</Link>}
      {me.can('jobs.manage') && <Link href="/jobs/new" className="btn">New job</Link>}
      {me.can('customers.manage') && <Link href="/customers/new" className="btn">New customer</Link>}
      <Link href="/jobs" className="btn">All jobs</Link>
    </Top>

    {me.isOwner && !!acceptedResult.count && <div className="alert info"><Link href="/quotes?status=accepted"><b>{acceptedResult.count} accepted quote{acceptedResult.count > 1 ? 's' : ''}</b> waiting for a job to be started →</Link></div>}

    <div className="stats">
      {stat('Due today', dueToday, '/jobs?due=today')}
      {stat('Active work', production, '/jobs?status=active')}
      {stat('Awaiting QC', awaitingQc, '/jobs?status=qc')}
      {stat('Ready for handoff', readyForHandoff, '/jobs?status=ready_handoff')}
      {stat('Ready for invoice', readyForInvoice, '/jobs?status=ready_invoice')}
    </div>

    <div className={`grid g2 dashboard-panels${showTeam ? '' : ' single'}`}>
      <div className="card">
        <h2>Needs attention <span className="muted" style={{ fontWeight: 400 }}>({attention.length})</span></h2>
        {attention.slice(0, 8).map((j: any) => <div className="linkrow" key={j.id}>
          <Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b> · {j.customer_name}</Link>
          <span><PrioBadge p={j.priority} /> {j.status === 'qc' ? 'Awaiting QC' : fmtDate(j.due_date)}</span>
        </div>)}
        {!attention.length && <p className="muted">No due today or QC jobs. You’re up to date.</p>}
        {attention.length > 8 && <p className="muted">Showing 8 of {attention.length}. <Link href="/jobs">View all jobs</Link></p>}
      </div>

      {showTeam && <div className="card">
        <h2>Team workload</h2>
        {workload.length ? <div className="tblwrap"><table className="tbl"><thead><tr><th>Employee</th><th className="r">Active jobs</th></tr></thead><tbody>
          {workload.map((w: any) => <tr key={w.user_id}><td data-label="Employee">{me.isOwner ? <Link href={'/employees/' + w.user_id}><b>{w.full_name}</b></Link> : <b>{w.full_name}</b>}</td><td className="r" data-label="Active jobs">{w.active_jobs}</td></tr>)}
        </tbody></table></div> : <p className="muted">No team workload to show.</p>}
      </div>}
    </div>
  </div>;
}
