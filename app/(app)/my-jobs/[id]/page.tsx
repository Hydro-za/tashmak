import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireEmployee } from '@/lib/session';
import { loadJobBundle } from '@/lib/jobs';
import { PrioBadge, JobStatus, QcBadge, DueFlag } from '@/components/ui';
import JobWorkOrder from '@/components/JobWorkOrder';
import MaterialsPanel from '@/components/MaterialsPanel';
import { materialNeeds } from '@/lib/stockLink';
import NoteBox from '@/components/NoteBox';
import AutoRefresh from '@/components/AutoRefresh';
import QcPanel from '@/components/QcPanel';
import JobProgressActions from '@/components/JobProgressActions';
import { fmtDate, JOB_STATUS } from '@/lib/labels';
import { parseInstructions, DESIGNER_NOTE_PREFIX } from '@/lib/instructions';

export const dynamic = 'force-dynamic';
/** Staff job screen: only what this person needs for their stage. */
export default async function MyJob({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const me = await requireEmployee(); const sb = me.sb;
  const b = await loadJobBundle(sb, params.id); if (!b) notFound();
  const { job, items, names } = b; const s = job.status;
  const mine = b.assignments.filter((a: any) => a.user_id === me.user.id && a.active !== false).map((a: any) => a.stage);
  const isDes = mine.includes('design'); const isProd = mine.includes('production');
  const canQc = me.can('qc.perform'); const hasQc = items.some((i: any) => i.requires_qc) || job.qc_status !== 'not_checked' || s === 'qc';
  const title = job.title || items.map((i: any) => i.product_name).slice(0, 2).join(', ') || job.number;
  const { data: customer } = isDes && job.customer_id ? await sb.from('customers').select('name,company,phone,email,notes').eq('id', job.customer_id).maybeSingle() : { data: null };
  const ins = parseInstructions(job.instructions);
  const designerNotes = b.notes.filter((n: any) => String(n.note).startsWith(DESIGNER_NOTE_PREFIX));
  const otherNotes = b.notes.filter((n: any) => !String(n.note).startsWith(DESIGNER_NOTE_PREFIX));
  const prodStage = isProd && ['queued', 'in_production', 'rework', 'qc', 'completed'].includes(s);
  return (<>
    <AutoRefresh seconds={30} />
    <Link href="/my-jobs" className="btn ghost sm">← My Jobs</Link>
    <div className="card staff-job-head" style={{ marginTop: 8, borderLeft: '6px solid ' + (job.priority === 'urgent' ? 'var(--bad)' : job.priority === 'high' ? 'var(--warn)' : 'var(--line)') }}>
      <div className="staff-job-title"><h1>{title}</h1><span><PrioBadge p={job.priority} /> <JobStatus job={job} /></span></div>
      <dl className="staff-job-facts">
        <div><dt>Job</dt><dd>{job.number}</dd></div>
        <div><dt>Customer</dt><dd>{job.customer_name}</dd></div>
        <div><dt>Due</dt><dd>{fmtDate(job.due_date)} <DueFlag due={job.due_date} status={s} /></dd></div>
        <div><dt>Stage</dt><dd>{(JOB_STATUS[s] || { label: s }).label} {hasQc && <QcBadge status={job.qc_status} />}</dd></div>
      </dl>
      {isDes && s === 'design_review' && <div className="alert info" style={{ marginTop: 10 }}>Design sent — waiting for approval.</div>}
      {s === 'qc' && !canQc && <div className="alert info" style={{ marginTop: 10 }}>Production is complete — waiting for the quality check.</div>}
      {s === 'design' && !isDes && <div className="alert info" style={{ marginTop: 10 }}>Waiting for design to finish. You will be notified when it is ready.</div>}
    </div>
    <JobProgressActions job={job} canDesign={isDes} canProduction={isProd} items={items.map((item: any) => ({ id: item.id, product_name: item.product_name, design_print_note: item.design_print_note }))} />
    {job.qc_status === 'not_passed' && job.qc_note && ['rework', 'in_production'].includes(s) && <div className="alert bad"><b>Did not pass the quality check:</b> {job.qc_note}</div>}

    {isDes && <section className="card design-brief"><h2>Design brief</h2>
      {ins.designer ? <div className="brief-block"><span className="lbl">What to design</span><p>{ins.designer}</p></div> : <p className="muted">No message from the owner. Check the items and customer notes below.</p>}
      {ins.chat ? <div className="wa-card" aria-label="Customer WhatsApp message">
        <div className="wa-head"><span className="wa-dot" aria-hidden="true" /><b>{customer?.name || job.customer_name || 'Customer'}</b>{ins.reference && <span className="wa-ref">Ref: {ins.reference}</span>}</div>
        <div className="wa-bubble">{ins.chat}</div></div>
        : ins.reference && <div className="brief-block"><span className="lbl">Where to find the customer's message / artwork</span><p>{ins.reference}</p></div>}
      {customer && <div className="brief-block"><span className="lbl">Customer</span><p><b>{customer.name}</b>{customer.company ? ' · ' + customer.company : ''}{customer.phone && <><br /><a href={'tel:' + customer.phone}>{customer.phone}</a></>}{customer.email && <><br /><a href={'mailto:' + customer.email}>{customer.email}</a></>}</p></div>}
      {customer?.notes && <div className="brief-block"><span className="lbl">Customer notes</span><p>{customer.notes}</p></div>}
      <p className="muted" style={{ margin: 0 }}>Review everything above before you start. When finishing, you can leave a note for the production team.</p>
    </section>}

    {(isProd || canQc) && designerNotes.length > 0 && <div className="alert info designer-note"><b>Note from the designer:</b>{designerNotes.map((n: any) => <p key={n.id}>{String(n.note).slice(DESIGNER_NOTE_PREFIX.length)}</p>)}</div>}

    <JobWorkOrder b={b} canProgress={isProd && ['in_production', 'rework', 'queued'].includes(s)} showQty={!isDes || isProd} parts={['job']} />
    {prodStage && <MaterialsPanel needs={materialNeeds(items.map((i: any) => i.stock_usage || []))} deducted={['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', 'job_done'].includes(s)} title="Materials to use" />}
    {hasQc && (canQc || s === 'qc' || job.qc_status !== 'not_checked') && <div className="card"><h2>Quality check</h2><QcPanel jobId={job.id} status={s} qcStatus={job.qc_status} checkedBy={job.qc_checked_by ? names[job.qc_checked_by] || null : null} checkedAt={job.qc_checked_at} note={job.qc_note} canCheck={canQc} awaiting={s === 'qc'} /></div>}
    <div className="card"><h2>{isDes ? 'Notes (the production team sees these)' : 'Notes'}</h2><NoteBox jobId={job.id} placeholder={isDes ? 'Add a note for the production team…' : 'Add a note…'} prefix={isDes ? DESIGNER_NOTE_PREFIX : ''} />
      {[...(isProd || canQc ? [] : designerNotes), ...otherNotes].map((n: any) => <div className="linkrow" key={n.id}><span style={{ whiteSpace: 'pre-wrap', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{n.note}</span><span className="muted" style={{ whiteSpace: 'nowrap' }}>{names[n.user_id] || 'Someone'}</span></div>)}</div>
  </>);
}
