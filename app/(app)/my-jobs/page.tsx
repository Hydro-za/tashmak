import Link from 'next/link';
import { requireEmployee } from '@/lib/session';
import { PrioBadge, DueFlag, Empty, Top } from '@/components/ui';
import AutoRefresh from '@/components/AutoRefresh';
import { sortJobs, isMine } from '@/lib/jobs';
import { specOf } from '@/lib/spec';
import { fmtDate, todaySA, overdueDays } from '@/lib/labels';
export const dynamic = 'force-dynamic';

/** What the viewer should do next on a job, in plain words. */
function nextStep(status: string, started: boolean, perms: string[]) {
  if (status === 'design') return started ? 'Finish the design' : 'Start the design';
  if (status === 'design_review') return 'Waiting for approval';
  if (status === 'queued') return 'Start production';
  if (status === 'rework') return 'Fix and restart';
  if (status === 'in_production') return 'Finish production';
  if (status === 'qc') return perms.includes('qc.perform') ? 'Check quality' : 'Waiting for quality check';
  return '';
}

export default async function MyJobs() {
  const me = await requireEmployee(); const sb = me.sb;
  const { data } = await sb.from('jobs').select('*, job_items(product_name,qty_ordered,spec), job_assignments(user_id,stage,active)').is('archived_at', null);
  const mine = (data || []).filter((j: any) => isMine(me.perms, j.status)).sort(sortJobs);
  const waiting = (j: any) => j.status === 'design_review' || (j.status === 'qc' && !me.perms.includes('qc.perform'));
  const now = mine.filter((j: any) => !waiting(j)); const later = mine.filter(waiting);
  const t = todaySA();
  const dueToday = now.filter((j: any) => j.due_date === t).length;
  const late = now.filter((j: any) => overdueDays(j.due_date, j.status) > 0).length;
  const card = (j: any) => {
    const machines = [...new Set((j.job_items || []).flatMap((i: any) => specOf(i).filter((r: any) => r.label === 'Machine').map((r: any) => r.value)))] as string[];
    return <Link key={j.id} href={'/my-jobs/' + j.id} className={'jobcard ' + j.priority}>
      <div className="staff-jobcard-head"><span className="t">{j.title || j.number}</span><PrioBadge p={j.priority} /></div>
      <div className="m">{j.number} · {j.customer_name}</div>
      <div className="staff-jobcard-items">{(j.job_items || []).map((i: any) => `${Number(i.qty_ordered)} × ${i.product_name}`).join(' · ')}</div>
      {!!machines.length && <div className="m">Machine: <b>{machines.join(', ')}</b></div>}
      <div className="m staff-jobcard-meta">Due {fmtDate(j.due_date)} <DueFlag due={j.due_date} status={j.status} /></div>
      <div className="nextstep">{nextStep(j.status, !!j.design_started_at, me.perms)}<span aria-hidden="true">→</span></div>
    </Link>;
  };
  return (<div className="page-staff-work">
    <AutoRefresh seconds={30} />
    <Top title="My jobs" sub={now.length ? `${now.length} to do${later.length ? ` · ${later.length} waiting` : ''}` : 'Nothing to do right now'} />
    {(dueToday > 0 || late > 0) && <div className="staffstats">
      {late > 0 && <div className="stat bad"><div className="k">Overdue</div><div className="v">{late}</div></div>}
      {dueToday > 0 && <div className="stat"><div className="k">Due today</div><div className="v">{dueToday}</div></div>}
    </div>}
    {!mine.length ? <Empty text="Nothing assigned to you right now. New jobs will appear here." /> : <>
      {now.length > 0 && <><h2 className="sectionlbl">To do</h2>{now.map(card)}</>}
      {later.length > 0 && <><h2 className="sectionlbl">Waiting on someone else</h2>{later.map(card)}</>}
    </>}
  </div>);
}
