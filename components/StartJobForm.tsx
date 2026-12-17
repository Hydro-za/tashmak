'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startJob } from '@/lib/actions';
import { toast } from './ToastHost';

type Emp = { id: string; full_name: string; role: string; role_name?: string };
type Item = { id: string; name: string; qty: number; category: string; machine?: string };
type Props = { quoteId: string; items: Item[]; machines?: string[]; designers: Emp[]; producers: Emp[]; defaultDue: string; defaultPriority: string; defaultApproval: boolean; qcDefaults: string[]; defaultDesign?: boolean | null; defaultInstructions?: string };

/** Everything the team needs to do the job: schedule, who, per-item machine / checks / notes. */
export default function StartJobForm({ quoteId, items, machines = [], designers, producers, defaultDue, defaultPriority, defaultApproval, qcDefaults, defaultDesign = null, defaultInstructions = '' }: Props) {
  const router = useRouter();
  const [due, setDue] = useState(defaultDue); const [prio, setPrio] = useState(defaultPriority); const [design, setDesign] = useState<boolean | null>(defaultDesign);
  const [designer, setDesigner] = useState(''); const [approval, setApproval] = useState(defaultApproval); const [prod, setProd] = useState<string[]>([]); const [instr, setInstr] = useState(defaultInstructions); const [brief, setBrief] = useState('');
  const [qc, setQc] = useState<Record<string, boolean>>(Object.fromEntries(items.map(i => [i.id, qcDefaults.includes(i.category)])));
  const [machine, setMachine] = useState<Record<string, string>>(Object.fromEntries(items.map(i => [i.id, i.machine || ''])));
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const lock = useRef(false); const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (lock.current) return; setErr('');
    if (design === null) { setErr('Please say whether design is required (Yes or No).'); return; }
    if (design && !designer) { setErr('Choose a designer.'); return; }
    if (!design && !prod.length) { setErr('Choose at least one production employee.'); return; }
    lock.current = true; setBusy(true);
    const itemMeta = Object.fromEntries(items.map(i => [i.id, { machine: machine[i.id] || '', notes: notes[i.id] || '' }]));
    const r = await startJob({ quoteId, dueDate: due || null, priority: prio, designRequired: design, designApproval: design ? approval : false, designerId: design ? designer : null, productionIds: prod, instructions: [design && brief.trim() ? 'Design brief: ' + brief.trim() : '', instr.trim()].filter(Boolean).join('\n\n'), qc, itemMeta })
      .catch(() => ({ ok: false, error: 'Could not reach the server. No job was created — try again.' } as any));
    if (r.ok) { toast('Job ' + (r.data?.number || '') + ' started'); router.push('/jobs/' + r.data.id); router.refresh(); }
    else { setErr(r.error || 'Could not start the job'); lock.current = false; setBusy(false); }
  }
  const toggle = (id: string) => setProd(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  return (
    <form onSubmit={submit} className="stack-form">
      <section className="card"><h2>1. Schedule</h2>
        <div className="grid g2">
          <div className="field"><label>Due date</label><input type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
          <div className="field"><label>Priority</label><select value={prio} onChange={e => setPrio(e.target.value)}>{['low', 'normal', 'high', 'urgent'].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select></div>
        </div>
      </section>

      <section className="card"><h2>2. Who does the work</h2>
        <div className="field"><label>Is design required?</label>
          <div className="seg" role="group" aria-label="Design required">
            <button type="button" className={design === true ? 'on' : ''} aria-pressed={design === true} onClick={() => setDesign(true)}>Yes, send to designer</button>
            <button type="button" className={design === false ? 'on' : ''} aria-pressed={design === false} onClick={() => setDesign(false)}>No, straight to production</button>
          </div></div>
        {design && <>
          <fieldset className="field pick-field"><legend>Designer *</legend>
            <div className="pick-list">{designers.map(d => <label key={d.id} className={'pick-row' + (designer === d.id ? ' on' : '')}><input type="radio" name="designer" checked={designer === d.id} onChange={() => setDesigner(d.id)} /><span><b>{d.full_name}</b>{d.role_name && <small>{d.role_name}</small>}</span></label>)}</div>
            {!designers.length && <div className="help">No designers yet — add one under Employees.</div>}</fieldset>
          <div className="field"><label htmlFor="sj-brief">Where to find the design brief</label><input id="sj-brief" value={brief} onChange={e => setBrief(e.target.value)} maxLength={300} placeholder="e.g. WhatsApp from the customer on 16 Dec, or email subject “Hoodie logo”" /><div className="help">Shown to the designer at the top of the job instructions.</div></div>
          <label className="check-row"><input type="checkbox" checked={approval} onChange={e => setApproval(e.target.checked)} /><span><b>I must approve the design</b><small>Production only starts after you approve it</small></span></label>
        </>}
        <fieldset className="field pick-field"><legend>Production / printer{design ? ' (optional now, can be assigned later)' : ' *'}{prod.length > 0 && <span className="pick-count">{prod.length} selected</span>}</legend>
          <div className="pick-list">{producers.map(p => <label key={p.id} className={'pick-row' + (prod.includes(p.id) ? ' on' : '')}><input type="checkbox" checked={prod.includes(p.id)} onChange={() => toggle(p.id)} /><span><b>{p.full_name}</b>{p.role_name && <small>{p.role_name}</small>}</span></label>)}</div>
          {!producers.length && <div className="help">No production employees yet — add one under Employees.</div>}</fieldset>
      </section>

      <section className="card"><h2>3. What each item needs</h2>
        <p className="muted" style={{ marginTop: 0 }}>This is what the team sees on their job screen. Pick the machine and add anything they must know.</p>
        {items.map((i, n) => <div className="jobitem-setup" key={i.id}>
          <div className="hd"><b>{n + 1}. {i.name}</b><span className="muted">× {i.qty}</span></div>
          <div className="grid g2">
            <div className="field"><label>Machine / equipment</label>
              <input list={'machines-' + i.id} value={machine[i.id] || ''} onChange={e => setMachine({ ...machine, [i.id]: e.target.value })} placeholder={machines.length ? 'Choose or type a machine' : 'e.g. DTF printer'} maxLength={200} />
              <datalist id={'machines-' + i.id}>{machines.map(m => <option key={m} value={m} />)}</datalist></div>
            <label className="check-row"><input type="checkbox" checked={!!qc[i.id]} onChange={e => setQc({ ...qc, [i.id]: e.target.checked })} /><span><b>Quality check</b><small>Check this item before it is ready</small></span></label>
          </div>
          <div className="field"><label>Notes for this item</label><textarea rows={2} value={notes[i.id] || ''} onChange={e => setNotes({ ...notes, [i.id]: e.target.value })} maxLength={1000} placeholder="Placement, colours, finishing, anything special" /></div>
        </div>)}
      </section>

      <section className="card"><h2>4. Job instructions</h2>
        <div className="field"><label>Special instructions for the whole job (internal)</label><textarea value={instr} onChange={e => setInstr(e.target.value)} maxLength={2000} placeholder="Delivery or collection details, customer preferences, rush notes" /></div>
        <p className="muted" style={{ marginBottom: 0 }}>You can upload artwork and reference files on the job page once it is started.</p>
      </section>

      {err && <div className="alert bad" role="alert">{err}</div>}
      <button className="bigbtn" disabled={busy}>{busy ? 'Creating job…' : 'Start job'}</button>
    </form>
  );
}
