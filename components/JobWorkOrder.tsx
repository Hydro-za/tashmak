import { Spec } from './ui';
import MarkItemComplete from './MarkItemComplete';

const machine = (it: any): string => ((it.spec || []).find((r: any) => r.label === 'Machine') || {}).value || '';

/** Focused work order: item specifications, notes and one completion action per item. */
export default function JobWorkOrder({ b, canProgress, showQty = true }: { b: any; canProgress: boolean; showQty?: boolean }) {
  const { job, items } = b;
  return (
    <div>
      {job.instructions && <div className="alert info job-instructions" style={{ whiteSpace: 'pre-wrap' }}>{job.instructions.includes('DESIGN REFERENCE / CUSTOMER MESSAGE TO FIND:') ? <><b>Design reference / customer message:</b>{'\n'}{job.instructions.split('DESIGN REFERENCE / CUSTOMER MESSAGE TO FIND:')[1]?.split('\n\nJOB INSTRUCTIONS:')[0]?.trim()}{job.instructions.includes('JOB INSTRUCTIONS:') && <><hr /><b>Job instructions:</b>{'\n'}{job.instructions.split('JOB INSTRUCTIONS:')[1]?.trim().replace(/\\\\n/g, '\n')}</>}</> : <><b>Special instructions:</b> {job.instructions}</>}</div>}
      {items.map((it: any, i: number) => {
        const completed = Number(it.qty_completed) || 0;
        const rejected = Number(it.qty_rejected) || 0;
        const done = completed >= Number(it.qty_ordered);
        return <div className="card" key={it.id} style={{ borderLeft: '4px solid var(--ink)' }}>
          <div className="hd"><h2>{i + 1}. {it.product_name} <span className="muted" style={{ fontWeight: 400 }}>× {Number(it.qty_ordered)}</span></h2><span className="badge">{done ? 'completed' : it.status.replace('_', ' ')}</span></div>
          {machine(it) && <div className="machine-tag"><span>Machine</span><b>{machine(it)}</b></div>}
          <Spec rows={(it.spec || []).filter((r: any) => r.label !== 'Quantity' && r.label !== 'Machine').map((r: any) => ({ label: r.label, value: r.value }))} />
          {it.requires_qc && <div className="muted" style={{ marginTop: 6 }}>Quality check required</div>}
          {it.instructions && <div style={{ marginTop: 6 }}><b>Notes:</b> <span style={{ whiteSpace: 'pre-wrap' }}>{it.instructions}</span></div>}
          {showQty && <div className="muted" style={{ marginTop: 8 }}>Completed {completed} of {Number(it.qty_ordered)}{rejected ? ' · Rejected ' + rejected : ''}</div>}
          {canProgress && <div style={{ marginTop: 12 }}><MarkItemComplete jobId={job.id} item={it} /></div>}
        </div>;
      })}
    </div>
  );
}
