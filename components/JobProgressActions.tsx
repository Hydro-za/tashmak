'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ActionButton from './ActionButton';
import { assignedJobAction, saveDesignerPrintNotes } from '@/lib/assigned-job-actions';
import { toast } from './ToastHost';

type Item = { id: string; product_name: string; design_print_note?: string | null };
type Props = {
  job: any;
  canDesign: boolean;
  canProduction: boolean;
  canCompleteUnstartedDesign?: boolean;
  items?: Item[];
};

export default function JobProgressActions({ job, canDesign, canProduction, canCompleteUnstartedDesign = false, items = [] }: Props) {
  const router = useRouter();
  const status = job.status;
  const designStage = canDesign && status === 'design';
  const productionWaiting = canProduction && ['queued', 'rework'].includes(status);
  const productionActive = canProduction && status === 'in_production';
  const [showHandover, setShowHandover] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(items.map(i => [i.id, i.design_print_note || ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!designStage && !productionWaiting && !productionActive) return null;

  const action = (label: string, key: string, className: string, successText: string, askNote?: string) =>
    <ActionButton className={className} label={label} pendingLabel="Please wait…" action={assignedJobAction} args={[job.id, key]} successText={successText} askNote={askNote} />;

  async function completeDesign() {
    if (busy) return;
    setBusy(true); setError('');
    const prepared = items.map(item => ({ itemId: item.id, note: (notes[item.id] || '').trim() })).filter(item => item.note);
    if (prepared.length) {
      const saved = await saveDesignerPrintNotes(job.id, prepared).catch(() => ({ ok: false, error: 'Could not save print placement notes. Please try again.' }));
      if (!saved.ok) { setError(saved.error || 'Could not save print notes.'); setBusy(false); return; }
    }
    const result = await assignedJobAction(job.id, 'design_complete').catch(() => ({ ok: false, error: 'Could not complete design. Please try again.' }));
    if (!result.ok) { setError(result.error || 'Could not complete design.'); setBusy(false); return; }
    toast('Design completed and sent for review');
    router.refresh();
  }

  return <section className="card job-progress-actions">
    <h2>Job progress</h2>
    {designStage && <div className="grid" style={{ gap: 10 }}>
      <div><b>Design stage</b><p className="muted" style={{ margin: '4px 0 0' }}>{job.design_started_at ? 'Design is in progress. When the artwork is ready, add any print placement notes for each product before completing.' : 'Accept the assigned work by starting design.'}</p></div>
      {!job.design_started_at && action('Accept & start design', 'design_start', 'bigbtn', 'Design started')}
      {(!!job.design_started_at || canCompleteUnstartedDesign) && <>
        {!showHandover ? <button type="button" className="bigbtn ok" onClick={() => setShowHandover(true)}>Finish design</button> : <div className="design-print-handover">
          <div><b>Print placement notes</b><p className="muted" style={{ margin: '4px 0 10px' }}>Tell production exactly where each design should be printed on its product. These notes will appear directly under that product on the work order.</p></div>
          {items.map((item, index) => <div className="field" key={item.id}>
            <label htmlFor={'design-print-note-' + item.id}>{item.product_name || 'Product ' + (index + 1)}</label>
            <textarea id={'design-print-note-' + item.id} rows={2} maxLength={1000} value={notes[item.id] || ''} onChange={e => setNotes(current => ({ ...current, [item.id]: e.target.value }))} placeholder="e.g. Front left chest, centred 8 cm below the collar; large design on the back." />
          </div>)}
          {error && <div className="alert bad" role="alert">{error}</div>}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="bigbtn ok" disabled={busy} onClick={completeDesign}>{busy ? 'Saving & completing…' : 'Complete design & send to production'}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => setShowHandover(false)}>Cancel</button>
          </div>
          <p className="muted" style={{ margin: 0 }}>Notes are optional. You can leave them blank if no special placement instructions are needed.</p>
        </div>}
      </>}
    </div>}
    {productionWaiting && <div className="grid" style={{ gap: 10 }}>
      <div><b>{status === 'rework' ? 'Production rework' : 'Production stage'}</b><p className="muted" style={{ margin: '4px 0 0' }}>{status === 'rework' ? 'Accept the rework and restart production.' : 'Accept the assigned work by starting production.'}</p></div>
      {action(status === 'rework' ? 'Accept & restart production' : 'Accept & start production', 'production_start', 'bigbtn', 'Production started')}
    </div>}
    {productionActive && <div className="grid" style={{ gap: 10 }}>
      <div><b>Production in progress</b><p className="muted" style={{ margin: '4px 0 0' }}>When the work is finished, mark production complete to move the job to its next stage.</p></div>
      {action('Mark production complete', 'production_complete', 'bigbtn ok', 'Production marked complete')}
    </div>}
  </section>;
}
