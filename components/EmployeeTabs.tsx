import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import ActionButton from './ActionButton';
import MonthGrid from './MonthGrid';
import { LeaveForm } from './EmployeeFile';
import { JobStatus, PrioBadge, DueFlag } from './ui';
import { staffDirectory, sortJobs } from '@/lib/jobs';
import { fmtDate, todaySA, overdueDays } from '@/lib/labels';
import { LEAVE_KIND, daysBetween, monthDays, isMonth, addDays } from '@/lib/leave';
import { removeEmployeeEntry } from '@/lib/employee-actions';

export const leaveList = (rows: any[], names?: Record<string, string>) => rows.map(l => <div className="linkrow" key={l.id}>
  <div style={{ minWidth: 0 }}><b>{names ? names[l.user_id] : LEAVE_KIND[l.kind]}</b> · {fmtDate(l.start_date)}{l.end_date !== l.start_date && <> – {fmtDate(l.end_date)}</>}<div className="muted">{names && LEAVE_KIND[l.kind] + ' · '}{Number(l.days)} day{Number(l.days) === 1 ? '' : 's'}{l.note && ' · ' + l.note}</div></div>
  <ActionButton className="btn ghost sm" label="Remove" action={removeEmployeeEntry} args={['employee_leave', l.id]} confirmText="Remove this leave?" successText="Leave removed" /></div>);

/** Annual leave used in a calendar year. An entry counts in the year it starts. */
export const annualTaken = (rows: any[], year: string) => rows.filter(l => l.kind === 'annual' && l.start_date.startsWith(year)).reduce((n, l) => n + Number(l.days), 0);

export async function LeaveTab({ sb, month: asked }: { sb: SupabaseClient; month?: string }) {
  const today = todaySA(), month = isMonth(asked) ? asked! : today.slice(0, 7), year = today.slice(0, 4), days = monthDays(month);
  const first = days[0] < year + '-01-01' ? days[0] : year + '-01-01';
  const [staff, leaveR, filesR] = await Promise.all([staffDirectory(sb), sb.from('employee_leave').select('*').gte('end_date', first).order('start_date').limit(1000), sb.from('employee_files').select('user_id,annual_leave_days')]);
  if (leaveR.error || filesR.error) throw new Error('Could not load leave. Please refresh and try again.');
  const people = staff.filter(p => p.active && !p.deleted && p.role !== 'owner'), names = Object.fromEntries(staff.map(p => [p.id, p.full_name])), leave = leaveR.data;
  const allowed = Object.fromEntries(filesR.data.map((f: any) => [f.user_id, Number(f.annual_leave_days)])), shown = new Set(days);
  const events = leave.flatMap((l: any) => daysBetween(l.start_date, l.end_date).filter(d => shown.has(d)).map(day => ({ id: l.id, day, label: names[l.user_id] || 'Unknown', sub: LEAVE_KIND[l.kind], href: '/employees/' + l.user_id + '?tab=leave', tone: l.kind === 'annual' ? 'info' : l.kind === 'sick' ? 'warn' : '' })));
  const next = leave.filter((l: any) => l.end_date >= today);
  return <>
    <MonthGrid month={month} today={today} events={events} base="/employees?tab=leave" />
    <LeaveForm people={people.map(p => ({ id: p.id, label: p.full_name }))} today={today} />
    <div className="grid g2">
      <section className="card"><h2>Now and coming up</h2>{leaveList(next, names)}{!next.length && <p className="muted">Nobody has leave booked.</p>}</section>
      <section className="card"><h2>Annual leave left in {year}</h2>{people.map(p => { const all = allowed[p.id] ?? 15, mine = annualTaken(leave.filter((l: any) => l.user_id === p.id), year); return <div className="linkrow" key={p.id}><Link href={'/employees/' + p.id + '?tab=leave'}><b>{p.full_name}</b></Link><span><b style={{ color: all - mine < 0 ? 'var(--bad)' : undefined }}>{all - mine}</b> <span className="muted">of {all} days</span></span></div>; })}{!people.length && <p className="muted">No employees yet.</p>}</section>
    </div></>;
}

const STAGES = ['design', 'design_review', 'queued', 'in_production', 'rework'];
export async function MachinesTab({ sb }: { sb: SupabaseClient }) {
  const [itemsR, machinesR] = await Promise.all([
    sb.from('job_items').select('id,product_name,qty_ordered,qty_completed,spec,jobs!inner(id,number,title,customer_name,status,priority,due_date,created_at,design_started_at)').in('jobs.status', STAGES).is('jobs.archived_at', null).neq('status', 'completed').limit(1000),
    sb.from('machines').select('name').order('name')]);
  if (itemsR.error || machinesR.error) throw new Error('Could not load the machine queue. Please refresh and try again.');
  const queue: Record<string, any[]> = {};
  for (const it of itemsR.data as any[]) {
    const machine = (Array.isArray(it.spec) ? it.spec : []).find((r: any) => r?.label === 'Machine')?.value || '';
    // one item can go through several machines ("DTF Printer, Heat Press")
    const list = String(machine).split(',').map(m => m.trim()).filter(Boolean);
    for (const m of list.length ? list : ['No machine chosen']) (queue[m] ||= []).push(it);
  }
  const rank = (m: string) => m === 'No machine chosen' ? 1 : 0;
  const busy = Object.keys(queue).sort((a, b) => rank(a) - rank(b) || queue[b].length - queue[a].length || a.localeCompare(b)), free = machinesR.data.map((m: any) => m.name).filter((m: string) => !queue[m]);
  return <>
    <p className="muted">What each machine must do next. Urgent jobs first, then the earliest due date. Items marked completed drop off.</p>
    <div className="grid g2 queue-machines">{busy.map(m => { const rows = queue[m].sort((a, b) => sortJobs(a.jobs, b.jobs)); const late = rows.filter(r => overdueDays(r.jobs.due_date, r.jobs.status) > 0).length;
      return <section className="card" key={m}><h2>{m} <span className="muted">{rows.length}</span>{late > 0 && <span className="overdue"> {late} late</span>}</h2>
        {rows.map((r, i) => <div className="linkrow" key={r.id}><div style={{ minWidth: 0 }}><Link href={'/jobs/' + r.jobs.id}><b>{i + 1}. {r.product_name}</b> × {Math.max(0, Number(r.qty_ordered) - Number(r.qty_completed))}</Link><div className="muted">{r.jobs.number} · {r.jobs.customer_name}{r.jobs.due_date && ' · due ' + fmtDate(r.jobs.due_date)}</div></div>
          <span className="queue-state">{r.jobs.priority !== 'normal' && <PrioBadge p={r.jobs.priority} />}<DueFlag due={r.jobs.due_date} status={r.jobs.status} />{['design', 'design_review'].includes(r.jobs.status) ? <span className="badge">In design</span> : <JobStatus job={r.jobs} />}</span></div>)}</section>; })}</div>
    {!busy.length && <div className="card"><p className="muted" style={{ margin: 0 }}>No work is waiting for a machine.</p></div>}
    {free.length > 0 && <p className="muted">Free now: {free.join(', ')}</p>}</>;
}

export async function ScorecardTab({ sb, days: asked }: { sb: SupabaseClient; days?: string }) {
  const days = ['30', '90', '365'].includes(asked || '') ? Number(asked) : 90, today = todaySA();
  const { data, error } = await sb.rpc('employee_scorecard', { p_from: addDays(today, -days), p_to: today });
  if (error) throw new Error('Could not load the scorecard. Please refresh and try again.');
  return <>
    <nav className="chips" aria-label="Period">{[['30', '30 days'], ['90', '90 days'], ['365', '12 months']].map(([d, l]) => <Link key={d} href={'/employees?tab=scorecard&days=' + d} className={String(days) === d ? 'on' : ''}>{l}</Link>)}</nav>
    <div className="card">{data.length ? <div className="tblwrap"><table className="tbl"><thead><tr><th>Name</th><th className="r">Active jobs</th><th className="r">Designs done</th><th className="r">Jobs produced</th><th className="r">On time</th><th className="r">Late</th><th className="r">Sent back</th><th className="r">Leave days</th></tr></thead><tbody>
      {data.map((p: any) => <tr key={p.user_id}><td data-label="Name"><Link href={'/employees/' + p.user_id}><b>{p.full_name}</b></Link></td><td className="r" data-label="Active jobs">{p.active_jobs}</td><td className="r" data-label="Designs done">{p.designs}</td><td className="r" data-label="Jobs produced">{p.produced}</td><td className="r" data-label="On time">{onTime(p)}</td><td className="r" data-label="Late">{p.late}</td><td className="r" data-label="Sent back">{p.redo}</td><td className="r" data-label="Leave days">{Number(p.leave_days)}</td></tr>)}</tbody></table></div> : <p className="muted" style={{ margin: 0 }}>No employees yet.</p>}
      <p className="muted" style={{ marginBottom: 0 }}>On time means production finished on or before the due date. Sent back counts failed quality checks and designs returned for changes. Everyone on a job shares its result.</p></div></>;
}
export const onTime = (p: any) => p.with_due ? Math.round((p.with_due - p.late) / p.with_due * 100) + '%' : '—';
