import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { loadJobBundle, staffDirectory, awayHints } from '@/lib/jobs';
import { Top, JobStatus, QcBadge, PrioBadge, DueFlag } from '@/components/ui';
import ActionButton from '@/components/ActionButton';
import Timeline from '@/components/Timeline';
import JobWorkOrder from '@/components/JobWorkOrder';
import JobManage from '@/components/JobManage';
import NoteBox from '@/components/NoteBox';
import AutoRefresh from '@/components/AutoRefresh';
import QcPanel from '@/components/QcPanel';
import { jobAction, archiveRecord } from '@/lib/actions';
import { JOB_STATUS, fmtDate, money } from '@/lib/labels';
import MaterialsPanel from '@/components/MaterialsPanel';
import { materialNeeds, stockLevels } from '@/lib/stockLink';
import { invoiceState, liveInvoice } from '@/components/JobInvoicePanel';
import DesignBriefEditor from '@/components/DesignBriefEditor';
import { quoteProfit } from '@/lib/profit';

export const dynamic = 'force-dynamic';
export default async function JobPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const me = await requirePerm('jobs.view_all'); const sb = me.sb; const canManage = me.can('jobs.manage');
  const b = await loadJobBundle(sb, params.id); if (!b) notFound();
  const { job, items, assignments, names } = b;
  const [staff, away, { data: cust }, { data: quote }] = await Promise.all([me.can('employees.view') ? staffDirectory(sb) : Promise.resolve([]), canManage ? awayHints(sb) : Promise.resolve({} as Record<string, string>),
    me.can('customers.view') ? sb.from('customers').select('id,name,notes,phone').eq('id', job.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    me.can('sales.manage') && job.quote_id ? sb.from('quotes').select('id,number,totals,quote_items(groups:item->calc->groups)').eq('id', job.quote_id).maybeSingle() : Promise.resolve({ data: null })]);
  const live = staff.filter(e => e.active && !e.deleted).map(e => ({ ...e, hint: away[e.id] })); const designers = live.filter(e => e.can_design); const producers = live.filter(e => e.can_produce);
  const ids = (stage: string) => assignments.filter((a: any) => a.stage === stage).map((a: any) => a.user_id);
  const s = job.status; const final = ['job_done', 'cancelled'].includes(s); const reopenable = ['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', 'job_done', 'cancelled'].includes(s);
  const title = job.title || items.map((i: any) => i.product_name).slice(0, 2).join(', ') || job.number;
  const invoiceEligible = me.can('sales.manage') && s !== 'cancelled';
  const profit = quote ? quoteProfit(quote.totals, (quote.quote_items || []).map((i: any) => i.groups)) : null;
  const finalStage = ['ready_invoice', 'job_done'].includes(s);
  const { data: jobInvoices } = invoiceEligible ? await sb.from('job_invoices').select('kind,version,status,verified_total,job_invoice_payments(amount)').eq('job_id', job.id) : { data: null };
  // before collection only a deposit can exist; after it, the final invoice is what matters
  const inv = invoiceState(liveInvoice(jobInvoices || [], finalStage ? 'final' : 'deposit'));
  const needs = materialNeeds(items.map((i: any) => i.stock_usage || []));
  const levels = me.can('stock.manage') && needs.length ? await stockLevels(sb) : undefined;
  const deducted = ['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', 'job_done'].includes(s);
  const hasQc = items.some((i: any) => i.requires_qc) || job.qc_status !== 'not_checked' || s === 'qc';
  const A = (label: string, action: string, cls = 'btn', extra: any = {}) => <ActionButton key={action + label} className={cls} label={label} action={jobAction} args={[job.id, action]} {...extra} />;
  return (<>
    <AutoRefresh seconds={45} />
    <Top title={title} sub={<><b>{job.number}</b> · <JobStatus job={job} /> {s !== 'job_done' && <span className="muted">({(JOB_STATUS[s] || { label: s }).label})</span>} {hasQc && <QcBadge status={job.qc_status} />} <PrioBadge p={job.priority} /> {!final && <DueFlag due={job.due_date} status={s} />} · {cust ? <Link href={'/customers/' + job.customer_id}>{job.customer_name}</Link> : job.customer_name}{quote ? <> · <Link href={'/quotes/' + quote.id}>Quote {quote.number}</Link></> : null}</>}>
      <Link href="/jobs" className="btn">← Jobs</Link>{quote && me.can('sales.manage') && <Link href={'/quotes/' + quote.id + '/duplicate'} className="btn">Create repeat job</Link>}
    </Top>
    {cust?.notes && <div className="alert info" style={{ whiteSpace: 'pre-wrap' }}><b>Customer note:</b> {cust.notes}</div>}
    {canManage && ['queued', 'in_production', 'rework'].includes(s) && ids('production').length === 0 && <div className="alert bad" role="alert"><b>No production employee is assigned.</b> Nobody can start or complete production on this job. Choose someone under Production team and press Save production team.</div>}
    {canManage && <div className="card job-progress-actions next-steps">
      <h2>Next step</h2>
      {s === 'design_review' && <>{A('Approve design', 'design_approve', 'btn primary', { successText: 'Design approved' })}{A('Send back for changes', 'design_reject', 'btn danger', { askNote: 'What needs to change?', noteRequired: true })}</>}
      {s === 'qc' && <span className="muted">Awaiting quality check — record it in the Quality check box below.</span>}
      {['completed', 'ready_collection', 'ready_delivery'].includes(s) && <div className="handoff">
        <span className="lbl">How does the customer get it?</span>
        <div className="handoff-choice" role="group" aria-label="Collection or delivery">
          {([['ready_collection', 'Collection', 'Customer picks it up'], ['ready_delivery', 'Delivery', 'We take it to them']] as const).map(([k, l, h]) => <span key={k} className={s === k ? 'on' : ''}>{A(l, k, 'btn', { disabled: s === k, successText: 'Ready for ' + l.toLowerCase() })}<small>{h}</small></span>)}
        </div>
        {s === 'ready_collection' && A('Customer has collected it', 'collected', 'btn primary', { askNote: 'Collected by / notes (optional)', successText: 'Marked collected' })}
        {s === 'ready_delivery' && A('It has been delivered', 'delivered', 'btn primary', { askNote: 'Delivery notes (optional)', successText: 'Marked delivered' })}
      </div>}
      {['collected', 'delivered'].includes(s) && me.can('sales.manage') && A('Mark ready for invoice', 'ready_invoice', 'btn primary', { successText: 'Marked ready for invoice' })}
      {['queued', 'design', 'in_production', 'rework'].includes(s) && <span className="muted">{{ queued: 'Waiting for production to start.', design: 'With the designer.', in_production: 'Being produced.', rework: 'Being redone after a failed check.' }[s as 'queued']}</span>}
      {s === 'ready_invoice' && (me.can('sales.manage') ? <Link href={'/invoices/' + job.id} className="btn primary">{inv.step === 'none' ? 'Create final invoice →' : inv.step === 'sent' ? 'Record payment →' : 'Open invoice →'}</Link> : <span className="badge b-converted">Ready for invoice</span>)}
      {s === 'job_done' && me.can('sales.manage') && inv.step === 'sent' && <Link href={'/invoices/' + job.id} className="btn primary">Record payment →</Link>}
      {s === 'cancelled' && <span className="muted">Cancelled{job.cancel_reason ? ': ' + job.cancel_reason : ''}</span>}
      <span className="next-more">
        {reopenable && A('Reopen job', 'reopen_queued', 'btn', { askNote: 'Reason for reopening (required)', noteRequired: true, successText: 'Job reopened' })}
        {reopenable && job.design_required && A('Reopen to design', 'reopen_design', 'btn sm', { askNote: 'Reason (required)', noteRequired: true })}
        {!final && s !== 'cancelled' && A('Cancel job', 'cancel', 'btn danger sm', { askNote: 'Why is this job being cancelled?', noteRequired: true })}
        {me.can('sales.manage') && ['ready_invoice', 'cancelled', 'job_done'].includes(s) && <ActionButton className="btn ghost sm" label={job.archived_at ? 'Restore' : 'Archive'} action={archiveRecord} args={['job', job.id, !job.archived_at]} confirmText={job.archived_at ? undefined : 'Archive this job? It stays under archived records.'} />}
      </span>
    </div>}
    {invoiceEligible && <div className="card job-invoice-link"><div><span className="lbl">Invoice</span><b>{s === 'job_done' ? 'Job completed · ' + inv.label : finalStage ? inv.label : inv.step === 'none' ? 'No deposit invoice' : 'Deposit · ' + inv.label}</b></div><Link href={'/invoices/' + job.id} className="btn primary">Open invoice</Link></div>}
    <div className="split"><div>
      <div className="card"><h2>Work order</h2>
        <div className="grid g3" style={{ marginBottom: 12 }}>
          <div><div className="lbl">Due</div><b>{fmtDate(job.due_date)}</b></div><div><div className="lbl">Designer</div>{job.design_required ? (ids('design').map((i: string) => names[i]).join(', ') || <span className="overdue">not assigned</span>) : <span className="muted">no design</span>}</div>
          <div><div className="lbl">Production</div>{ids('production').map((i: string) => names[i]).join(', ') || <span className="overdue">not assigned</span>}</div></div>
        <JobWorkOrder b={b} canProgress={canManage && ['in_production', 'rework', 'qc', 'queued'].includes(s)} /></div>
      <MaterialsPanel needs={needs} levels={levels} deducted={deducted} showStockLink={me.can('stock.manage')} />
      {hasQc && <div className="card"><h2>Quality check</h2><QcPanel jobId={job.id} status={s} qcStatus={job.qc_status} checkedBy={job.qc_checked_by ? names[job.qc_checked_by] || null : null} checkedAt={job.qc_checked_at} note={job.qc_note} canCheck={me.can('qc.perform')} awaiting={s === 'qc'} /></div>}
      <div className="card"><h2>Internal notes</h2>{canManage && <NoteBox jobId={job.id} />}{b.notes.map((n: any) => <div className="linkrow" key={n.id}><span style={{ whiteSpace: 'pre-wrap', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{n.note}</span><span className="muted" style={{ whiteSpace: 'nowrap' }}>{names[n.user_id] || 'Someone'}</span></div>)}{!b.notes.length && !canManage && <p className="muted">No notes.</p>}</div>
    </div><div>
      {profit && <div className="card job-profit"><h2>Profit</h2>
        <div className="grid g2"><div><div className="lbl">Price excl. VAT</div><b>{money(profit.revenue)}</b></div><div><div className="lbl">Production cost</div><b>{money(profit.cost)}</b></div>
          <div><div className="lbl">Profit</div><b style={{ color: profit.profit < 0 ? 'var(--bad)' : 'var(--ok)' }}>{money(profit.profit)}</b></div><div><div className="lbl">Margin</div><b>{profit.margin}%</b></div></div>
        {profit.parts.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>{profit.parts.map(([k, v]) => k + ' ' + money(v)).join(' · ')}</p>}
        <p className="muted" style={{ marginBottom: 0 }}>From quote {quote.number}. Reprints and extra material are not included.</p></div>}
      {canManage && job.design_required && !final && <DesignBriefEditor jobId={job.id} instructions={job.instructions} version={job.version} />}
      {canManage && <div className="card"><h2>Manage</h2><JobManage job={job} designers={designers} producers={producers} designerIds={ids('design')} producerIds={ids('production')} /></div>}
      
      <div className="card"><h2>Timeline</h2><Timeline events={[...b.activity].reverse()} names={names} /></div>
    </div></div>
  </>);
}
