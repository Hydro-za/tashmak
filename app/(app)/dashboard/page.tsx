import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, PrioBadge } from '@/components/ui';
import AutoRefresh from '@/components/AutoRefresh';
import { FINAL_JOB, fmtDate, todaySA, money } from '@/lib/labels';
import { sortJobs } from '@/lib/jobs';
import { weeklyTotals, saDay } from '@/lib/charts';
import { TrendChart, PipelineBar } from '@/components/Charts';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const me = await requirePerm('jobs.view_all'); const sb = me.sb;
  const t = todaySA();
  const since = new Date(Date.now() - 13 * 7 * 864e5).toISOString();
  const [countsResult, attentionResult, workloadResult, acceptedResult, sentQuotesResult, sentInvoicesResult, invoicedResult] = await Promise.all([
    sb.rpc('dashboard_counts'),
    sb.from('jobs').select('id,title,number,customer_name,priority,status,due_date,created_at').is('archived_at', null)
      .or(`due_date.eq.${t},status.eq.qc`).order('created_at', { ascending: false }).limit(1000),
    me.can('employees.view') ? sb.rpc('employee_workload') : Promise.resolve({ data: [], error: null }),
    sb.from('quotes').select('id', { count: 'exact', head: true }).eq('status', 'accepted').is('job_id', null).is('archived_at', null),
    me.can('sales.manage') ? sb.from('quotes').select('id,number,sent_at,total,customers(name)').eq('status', 'sent').is('archived_at', null).order('sent_at', { ascending: true }).limit(100) : Promise.resolve({ data: [], error: null }),
    me.can('sales.manage') ? sb.from('job_invoices').select('id,job_id,quote_id,kind,invoice_number,customer_name,verified_total,sent_at,job_invoice_payments(amount),job_invoice_credit_notes(amount,voided_at)').eq('status', 'invoice_sent').order('sent_at', { ascending: true }).limit(300) : Promise.resolve({ data: [], error: null }),
    me.can('sales.manage') ? sb.from('job_invoices').select('verified_total,sent_at,job_invoice_credit_notes(amount,issued_at,voided_at)').eq('status', 'invoice_sent').gte('sent_at', since).limit(5000) : Promise.resolve({ data: [], error: null })
  ]);

  if (countsResult.error) throw new Error('Could not load dashboard totals. Please refresh and try again.');
  if (attentionResult.error) throw new Error('Could not load jobs needing attention. Please refresh and try again.');
  if (workloadResult.error) throw new Error('Could not load team workload. Please refresh and try again.');
  if (acceptedResult.error) throw new Error('Could not load accepted quotes. Please refresh and try again.');

  if (sentQuotesResult.error || sentInvoicesResult.error || invoicedResult.error) throw new Error('Could not load follow-ups. Please refresh and try again.');
  const days = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
  const waitingQuotes = (sentQuotesResult.data || []) as any[];
  const unpaid = ((sentInvoicesResult.data || []) as any[]).map(i => ({ ...i, balance: Math.max(0, Number(i.verified_total || 0) - (i.job_invoice_payments || []).reduce((a: number, p: any) => a + Number(p.amount || 0), 0) - (i.job_invoice_credit_notes || []).filter((c: any) => !c.voided_at).reduce((a: number, c: any) => a + Number(c.amount || 0), 0)) })).filter(i => i.balance > 0.01);
  const unpaidTotal = unpaid.reduce((a, i) => a + i.balance, 0);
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
  const weeks = weeklyTotals(((invoicedResult.data || []) as any[]).flatMap(i => [
    { day: saDay(i.sent_at), value: Number(i.verified_total || 0) },
    ...(i.job_invoice_credit_notes || []).filter((c: any) => !c.voided_at).map((c: any) => ({ day: saDay(c.issued_at), value: -Number(c.amount || 0) }))
  ]), 12, t);
  const sum = (a: typeof weeks) => a.reduce((x, w) => x + w.value, 0);
  const last4 = sum(weeks.slice(-4)), prev4 = sum(weeks.slice(-8, -4));
  const delta = prev4 ? Math.round(((last4 - prev4) / prev4) * 100) : null;
  const stages = [
    { label: 'Design', value: Number(counts.design || 0), href: '/jobs?status=design' },
    { label: 'Queued', value: Number(counts.waiting || 0), href: '/jobs?status=queued' },
    { label: 'Production', value: Number(counts.in_production || 0), href: '/jobs?status=in_production' },
    { label: 'QC', value: awaitingQc, href: '/jobs?status=qc' },
    { label: 'Ready', value: readyForHandoff, href: '/jobs?status=ready_handoff' },
    { label: 'To invoice', value: readyForInvoice, href: '/jobs?status=ready_invoice' },
  ];
  const stat = (label: string, value: number, href: string, danger = false) => <Link href={href} className="stat" style={{ textDecoration: 'none', borderColor: danger && value ? 'var(--bad)' : undefined }}><div className="k">{label}</div><div className="v" style={{ color: danger && value ? 'var(--bad)' : undefined }}>{value}</div></Link>;

  return <div className="page-dashboard">
    <AutoRefresh seconds={60} />
    <Top title="Dashboard" sub={fmtDate(t)}>
      {me.can('sales.manage') && <Link href="/quotes/new" className="btn primary">New quote</Link>}
      {me.can('customers.manage') && <Link href="/customers/new" className="btn">New customer</Link>}
      <Link href="/jobs" className="btn">All jobs</Link>
    </Top>

    {me.can('sales.manage') && !!acceptedResult.count && <div className="alert info"><Link href="/quotes?status=accepted"><b>{acceptedResult.count} accepted quote{acceptedResult.count > 1 ? 's' : ''}</b> waiting for a job to be started →</Link></div>}

    <div className="stats">
      {stat('Due today', dueToday, '/jobs?due=today')}
      {stat('Active work', production, '/jobs?status=active')}
      {stat('Awaiting QC', awaitingQc, '/jobs?status=qc')}
      {stat('Ready for handoff', readyForHandoff, '/jobs?status=ready_handoff')}
      {stat('Ready for invoice', readyForInvoice, '/jobs?status=ready_invoice')}
    </div>

    <div className={'dash-hero' + (me.can('sales.manage') ? '' : ' single')}>
      {me.can('sales.manage') && <section className="card dash-trend">
        <div className="dash-figure"><span className="lbl">Invoiced · last 12 weeks</span><b>{money(sum(weeks))}</b>
          <span className="muted">{money(last4)} in the last 4 weeks{delta !== null && <> · <span className={delta >= 0 ? 'up' : 'down'}>{delta >= 0 ? '+' : ''}{delta}%</span> vs the 4 before</>}</span></div>
        <TrendChart points={weeks} format={money} label="Invoiced per week" />
      </section>}
      <section className="card dash-pipeline"><h2>Jobs by stage</h2><PipelineBar stages={stages} /></section>
    </div>

    {me.can('sales.manage') && (!!waitingQuotes.length || !!unpaid.length) && <div className="grid g2 dashboard-panels">
      <div className="card">
        <h2>Quotes waiting for a reply <span className="muted" style={{ fontWeight: 400 }}>({waitingQuotes.length})</span></h2>
        {waitingQuotes.slice(0, 5).map(q => <div className="linkrow" key={q.id}><Link href={'/quotes/' + q.id}><b>{q.number}</b> · {q.customers?.name}</Link><span className="muted">{money(q.total)} · {q.sent_at ? days(q.sent_at) + 'd' : '—'}</span></div>)}
        {!waitingQuotes.length && <p className="muted">No quotes waiting.</p>}
        {waitingQuotes.length > 5 && <p className="muted">Oldest 5 of {waitingQuotes.length}. <Link href="/quotes?status=sent">See all sent quotes</Link></p>}
      </div>
      <div className="card">
        <h2>Unpaid invoices <span className="muted" style={{ fontWeight: 400 }}>({unpaid.length} · {money(unpaidTotal)})</span></h2>
        {unpaid.slice(0, 5).map(i => <div className="linkrow" key={i.id}><Link href={i.kind === 'manual' ? '/invoices/manual/' + i.id : i.job_id ? '/jobs/' + i.job_id : '/quotes/' + i.quote_id + '/invoice'}><b>{i.invoice_number}</b> · {i.customer_name}</Link><span className="muted">{money(i.balance)} · {i.sent_at ? days(i.sent_at) + 'd' : '—'}</span></div>)}
        {!unpaid.length && <p className="muted">Nothing outstanding.</p>}
        {unpaid.length > 5 && <p className="muted">Oldest 5 of {unpaid.length}. <Link href="/invoices?status=sent">See all unpaid</Link></p>}
      </div>
    </div>}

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
        {[...workload].sort((x: any, y: any) => y.active_jobs - x.active_jobs).slice(0, 8).map((w: any) => <div className="linkrow" key={w.user_id}>
          {me.isOwner ? <Link href={'/employees/' + w.user_id}><b>{w.full_name}</b></Link> : <b>{w.full_name}</b>}
          <span className="muted">{w.active_jobs} active</span>
        </div>)}
        {!workload.length && <p className="muted">No team workload to show.</p>}
        {workload.length > 8 && <p className="muted">Busiest 8 of {workload.length}.{me.isOwner && <> <Link href="/employees">All employees</Link></>}</p>}
      </div>}
    </div>
  </div>;
}
