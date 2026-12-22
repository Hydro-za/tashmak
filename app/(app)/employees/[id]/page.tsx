import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireOwner } from '@/lib/session';
import { Top, StatusBadge, PrioBadge, Overdue } from '@/components/ui';
import { EmployeeAdmin } from '@/components/EmployeeForms';
import Timeline from '@/components/Timeline';
import { staffNames } from '@/lib/jobs';
import { FINAL_JOB, fmtDate, todaySA } from '@/lib/labels';
import { EmployeeFileForm, LeaveForm, RecordForm } from '@/components/EmployeeFile';
import { leaveList, annualTaken, onTime } from '@/components/EmployeeTabs';
import ActionButton from '@/components/ActionButton';
import { removeEmployeeEntry } from '@/lib/employee-actions';
import { RECORD_KIND, addDays } from '@/lib/leave';
export const dynamic = 'force-dynamic';
const TABS = [['file', 'File'], ['leave', 'Leave'], ['records', 'Records'], ['jobs', 'Jobs'], ['account', 'Account']];
const RECORD_TONE: Record<string, string> = { praise: 'accepted', warning: 'rejected', training: 'sent', note: 'draft' };
export default async function EmployeePage({ params: paramsPromise, searchParams: searchParamsPromise }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [params, searchParams] = await Promise.all([paramsPromise, searchParamsPromise]);
  const tab = TABS.some(t => t[0] === searchParams.tab) ? searchParams.tab! : 'file', today = todaySA(), year = today.slice(0, 4);
  const { sb } = await requireOwner();
  const { data: e } = await sb.from('profiles').select('*').eq('id', params.id).maybeSingle(); if (!e || e.role === 'owner') notFound();
  const [{ data: roles }, { data: assignedRoles }, fileR, leaveR, scoreR] = await Promise.all([sb.from('roles').select('id,name').eq('is_owner', false).order('name'), sb.from('profile_roles').select('role_id').eq('user_id', e.id),
    sb.from('employee_files').select('*').eq('user_id', e.id).maybeSingle(), sb.from('employee_leave').select('*').eq('user_id', e.id).order('start_date', { ascending: false }), sb.rpc('employee_scorecard', { p_from: addDays(today, -90), p_to: today })]);
  if (fileR.error || leaveR.error || scoreR.error) throw new Error('Could not load this employee’s file. Please refresh and try again.');
  const file = fileR.data, leave = leaveR.data, score = scoreR.data.find((p: any) => p.user_id === e.id);
  const assignedRoleNames = (assignedRoles || []).map((x: any) => (roles || []).find((r: any) => r.id === x.role_id)?.name).filter(Boolean);
  const allowed = Number(file?.annual_leave_days ?? 15), used = annualTaken(leave, year), sick = leave.filter((l: any) => l.kind === 'sick' && l.start_date.startsWith(year)).reduce((n: number, l: any) => n + Number(l.days), 0);
  const away = leave.find((l: any) => l.start_date <= today && l.end_date >= today);
  const stat = (k: string, v: React.ReactNode, note: string) => <div className="stat"><div className="k">{k}</div><div className="v">{v}</div><div className="stat-note">{note}</div></div>;
  return (<div className="page-employees"><Top title={e.full_name} sub={<>{[file?.job_title || assignedRoleNames.join(', ') || e.role, e.username, file?.start_date && 'since ' + fmtDate(file.start_date)].filter(Boolean).join(' · ')}{away && <> · <span className="badge b-expired">On leave until {fmtDate(away.end_date)}</span></>}</>}><Link href="/employees" className="btn">← Employees</Link></Top>
    <nav className="workspace-tabs" aria-label="Employee file">{TABS.map(([id, l]) => <Link key={id} href={'/employees/' + e.id + (id === 'file' ? '' : '?tab=' + id)} className={tab === id ? 'active' : ''}>{l}</Link>)}</nav>
    {tab === 'file' && <><div className="stats">{stat('Leave left', allowed - used, `of ${allowed} days in ${year}`)}{stat('Sick days', sick, 'in ' + year)}{stat('Active jobs', score?.active_jobs ?? 0, 'right now')}{stat('On time', score ? onTime(score) : '—', 'last 90 days')}</div>
      <EmployeeFileForm userId={e.id} file={file} /></>}
    {tab === 'leave' && <><div className="stats">{stat('Leave left', allowed - used, `of ${allowed} days in ${year}`)}{stat('Annual leave used', used, 'in ' + year)}{stat('Sick days', sick, 'in ' + year)}{stat('Entries', leave.length, 'all time')}</div>
      <LeaveForm userId={e.id} today={today} /><div className="card"><h2>Leave history</h2>{leaveList(leave)}{!leave.length && <p className="muted">No leave recorded.</p>}</div></>}
    {tab === 'records' && <><RecordForm userId={e.id} today={today} /><Records id={e.id} /></>}
    {tab === 'jobs' && <Jobs id={e.id} />}
    {tab === 'account' && <Account e={e} roles={roles || []} roleIds={(assignedRoles || []).map((x: any) => x.role_id)} />}
  </div>);
}

async function Records({ id }: { id: string }) {
  const { sb } = await requireOwner();
  const { data, error } = await sb.from('employee_records').select('*').eq('user_id', id).order('record_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw new Error('Could not load the records. Please refresh and try again.');
  return <div className="card"><h2>Records ({data.length})</h2>{data.map((r: any) => <div className="linkrow" key={r.id}><div style={{ minWidth: 0 }}><span className={'badge b-' + RECORD_TONE[r.kind]}>{RECORD_KIND[r.kind]}</span> <span className="muted">{fmtDate(r.record_date)}</span><div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{r.body}</div></div>
    <ActionButton className="btn ghost sm" label="Remove" action={removeEmployeeEntry} args={['employee_records', r.id]} confirmText="Remove this record? It cannot be brought back." successText="Record removed" /></div>)}{!data.length && <p className="muted">Nothing recorded yet.</p>}</div>;
}

async function Jobs({ id }: { id: string }) {
  const { sb } = await requireOwner();
  const [{ data: asg }, { data: act }, names] = await Promise.all([sb.from('job_assignments').select('stage, jobs(id,number,customer_name,status,priority,due_date)').eq('user_id', id).eq('active', true),
    sb.from('job_activity').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(40), staffNames(sb)]);
  const jobs = (asg || []).map((a: any) => ({ ...a.jobs, stage: a.stage })).filter((j: any) => j.id);
  const active = jobs.filter((j: any) => !FINAL_JOB.includes(j.status)); const done = jobs.filter((j: any) => j.status === 'job_done'); const cancelled = jobs.filter((j: any) => j.status === 'cancelled');
  const row = (j: any) => <div className="linkrow" key={j.id + j.stage}><Link href={'/jobs/' + j.id}><b>{j.number}</b> · {j.customer_name} <Overdue due={j.due_date} status={j.status} /></Link><span><PrioBadge p={j.priority} /> <StatusBadge status={j.status} /> {fmtDate(j.due_date)}</span></div>;
  return <><div className="card"><h2>Assigned jobs ({active.length})</h2>{active.map(row)}{!active.length && <p className="muted">Nothing active.</p>}</div>
    <div className="card"><h2>Completed jobs ({done.length})</h2>{done.map(row)}{!done.length && <p className="muted">None yet.</p>}</div><div className="card"><h2>Cancelled jobs ({cancelled.length})</h2>{cancelled.map(row)}{!cancelled.length && <p className="muted">None.</p>}</div>
    <div className="card"><h2>Recent activity</h2><Timeline events={act || []} names={names} /></div></>;
}

async function Account({ e, roles, roleIds }: { e: any; roles: any[]; roleIds: string[] }) {
  const { sb } = await requireOwner();
  const { data: recovery, error } = await sb.from('employee_recovery').select('email').eq('user_id', e.id).maybeSingle();
  if (error) throw new Error('Could not load this employee’s recovery email. Please refresh and try again.');
  return <EmployeeAdmin e={{ ...e, recovery_email: recovery?.email || '' }} roles={roles} assignedRoleIds={roleIds} />;
}
