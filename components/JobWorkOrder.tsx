import { Spec } from './ui';
import MarkItemComplete from './MarkItemComplete';
import { parseInstructions, type JobInstructions } from '@/lib/instructions';
import { specOf } from '@/lib/spec';

const LABEL: Record<keyof JobInstructions, string> = { reference: 'Design reference / customer message', chat: 'Customer WhatsApp message', designer: 'Message for the designer', job: 'Job instructions' };

const machine = (it: any): string => (specOf(it).find((r: any) => r.label === 'Machine') || {}).value || '';

/** Focused work order: item specifications, notes and one completion action per item. */
export default function JobWorkOrder({ b, canProgress, showQty = true, parts = ['reference', 'chat', 'designer', 'job'] }: { b: any; canProgress: boolean; showQty?: boolean; parts?: (keyof JobInstructions)[] }) {
  const { job, items } = b;
  const ins = parseInstructions(job.instructions);
  const shown = parts.filter(k => ins[k]).map(k => [k, ins[k]!] as const);
  return (
    <div>
      {shown.length > 0 && <div className="alert info job-instructions">{shown.map(([k, v], n) => <div key={k} style={{ whiteSpace: 'pre-wrap' }}>{n > 0 && <hr />}<b>{LABEL[k]}:</b>{'\n'}{v}</div>)}</div>}
      {items.map((it: any, i: number) => {
        const completed = Number(it.qty_completed) || 0;
        const rejected = Number(it.qty_rejected) || 0;
        const done = completed >= Number(it.qty_ordered);
        return <div className="card" key={it.id} style={{ borderLeft: '4px solid var(--ink)' }}>
          <div className="hd"><h2>{i + 1}. {it.product_name} <span className="muted" style={{ fontWeight: 400 }}>× {Number(it.qty_ordered)}</span></h2><span className="badge">{done ? 'completed' : it.status.replace('_', ' ')}</span></div>
          {machine(it) && <div className="machine-tag"><span>Machine</span><b>{machine(it)}</b></div>}
          <Spec rows={specOf(it).filter((r: any) => r.label !== 'Quantity' && r.label !== 'Machine').map((r: any) => ({ label: r.label, value: String(r.value ?? '') }))} />
          {it.requires_qc && <div className="muted" style={{ marginTop: 6 }}>Quality check required</div>}
          {it.instructions && <div style={{ marginTop: 6 }}><b>Notes:</b> <span style={{ whiteSpace: 'pre-wrap' }}>{it.instructions}</span></div>}
          {it.design_print_note && <div className="alert info" style={{ marginTop: 10, marginBottom: 0 }}><b>Print placement from designer</b><div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{it.design_print_note}</div></div>}
          {showQty && <div className="muted" style={{ marginTop: 8 }}>Completed {completed} of {Number(it.qty_ordered)}{rejected ? ' · Rejected ' + rejected : ''}</div>}
          {canProgress && <div style={{ marginTop: 12 }}><MarkItemComplete jobId={job.id} item={it} /></div>}
        </div>;
      })}
    </div>
  );
}
