'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startJob } from '@/lib/actions';
import { toast } from './ToastHost';
import PickMenu from './PickMenu';
import { buildInstructions, INSTRUCTIONS_MAX } from '@/lib/instructions';

type Emp = { id: string; full_name: string; role: string; hint?: string };
type Item = { id: string; name: string; qty: number; category: string; machine?: string };
type Props = { quoteId: string; items: Item[]; machines?: string[]; designers: Emp[]; producers: Emp[]; defaultDue: string; defaultPriority: string; defaultApproval: boolean; qcDefaults: string[]; defaultDesign?: boolean | null; defaultInstructions?: string };

export default function StartJobForm({ quoteId, items, machines = [], designers, producers, defaultDue, defaultPriority, defaultApproval, qcDefaults, defaultDesign = null, defaultInstructions = '' }: Props) {
  const router = useRouter();
  const [due, setDue] = useState(defaultDue); const [prio, setPrio] = useState(defaultPriority); const [design, setDesign] = useState<boolean | null>(defaultDesign);
  const [designerIds, setDesignerIds] = useState<string[]>([]); const [approval, setApproval] = useState(defaultApproval); const [prod, setProd] = useState<string[]>([]); const [instr, setInstr] = useState(defaultInstructions);
  const [designerMessage, setDesignerMessage] = useState('');
  const [qc, setQc] = useState<Record<string, boolean>>(Object.fromEntries(items.map(i => [i.id, qcDefaults.includes(i.category)])));
  const [machine, setMachine] = useState<Record<string, string>>(Object.fromEntries(items.map(i => [i.id, i.machine || ''])));
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const lock = useRef(false); const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (lock.current) return; setErr('');
    if (design === null) { setErr('Please say whether design is required (Yes or No).'); return; }
    if (design && !designerIds.length) { setErr('Choose a designer.'); return; }
    if (!design && !prod.length) { setErr('Choose at least one production employee.'); return; }
    lock.current = true; setBusy(true);
    const itemMeta = Object.fromEntries(items.map(i => [i.id, { machine: machine[i.id] || '', notes: notes[i.id] || '' }]));
    const jobInstructions = buildInstructions({ designer: design ? designerMessage : '', job: instr }).slice(0, INSTRUCTIONS_MAX);
    const r = await startJob({ quoteId, dueDate: due || null, priority: prio, designRequired: design, designApproval: design ? approval : false, designerIds: design ? designerIds : [], productionIds: prod, instructions: jobInstructions, qc, itemMeta })
      .catch(() => ({ ok: false, error: 'Could not reach the server. No job was created — try again.' } as any));
    if (r.ok) { if (r.data?.warning) toast(r.data.warning, 'bad'); else toast('Job ' + (r.data?.number || '') + ' started'); router.push('/jobs/' + r.data.id); router.refresh(); }
    else { setErr(r.error || 'Could not start the job'); lock.current = false; setBusy(false); }
  }
  const people = (list: Emp[]) => list.map(p => ({ id: p.id, label: p.full_name, hint: p.hint }));
  return <form onSubmit={submit} className="stack-form start-job-form">
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">1</span><div><h2>Schedule</h2><p>Set when this job is due and how urgent it is.</p></div></div>
      <div className="grid g2"><div className="field"><label htmlFor="job-due">Due date</label><input id="job-due" type="date" value={due} onChange={e => setDue(e.target.value)} /></div><div className="field"><label htmlFor="job-priority">Priority</label><select id="job-priority" value={prio} onChange={e => setPrio(e.target.value)}>{['low', 'normal', 'high', 'urgent'].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select></div></div>
    </section>
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">2</span><div><h2>Assign the team</h2><p>Choose who handles design and production.</p></div></div>
      <div className="field"><label>Is design required?</label><div className="seg start-job-choice" role="group" aria-label="Design required"><button type="button" className={design === true ? 'on' : ''} aria-pressed={design === true} onClick={() => setDesign(true)}>Yes, send to design</button><button type="button" className={design === false ? 'on' : ''} aria-pressed={design === false} onClick={() => setDesign(false)}>No, production only</button></div></div>
      <div className="start-job-assignment">
        {design && <div className="field"><label>Designers *</label><PickMenu multi label="Designers" options={people(designers)} value={designerIds} onChange={setDesignerIds} placeholder="Choose designers…" searchLabel="Search designers…" empty={designers.length ? 'No designer matches.' : 'No active designers. Add one under Employees.'} /></div>}
        <div className="field"><label>Production team{design === false ? ' *' : ''}</label><PickMenu multi label="Production team" options={people(producers)} value={prod} onChange={setProd} placeholder="Choose employees…" searchLabel="Search employees…" empty={producers.length ? 'No employee matches.' : 'No active production employees. Add one under Employees.'} /></div>
      </div>
      {design && <label className="chk start-job-approval"><input type="checkbox" checked={approval} onChange={e => setApproval(e.target.checked)} /> Require owner approval before production</label>}
    </section>
    {design && <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">3</span><div><h2>Note for the designer</h2><p>Tell the designer what to design or where to look.</p></div></div><div className="field"><label htmlFor="designer-message">Note for the designer</label><textarea id="designer-message" rows={3} value={designerMessage} onChange={e => setDesignerMessage(e.target.value)} maxLength={1200} placeholder="e.g. Check WhatsApp message #777" /><span className="help">The designer sees this at the top of their job screen.</span></div></section>}
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">{design ? '4' : '3'}</span><div><h2>Production setup</h2><p>Set equipment and checks for each item. The team will see these on the work order.</p></div></div>
      {items.map((i, n) => <div className="jobitem-setup" key={i.id}><div className="hd"><b>{n + 1}. {i.name}</b><span className="muted">× {i.qty}</span></div><div className="grid g2"><div className="field"><label>Machine / equipment</label><PickMenu allowNew label={'Machine for ' + i.name} options={machines.map(m => ({ id: m, label: m }))} value={machine[i.id] ? [machine[i.id]] : []} onChange={([m]) => setMachine({ ...machine, [i.id]: m.slice(0, 200) })} placeholder="Choose a machine…" searchLabel="Search or type a machine…" empty="Type a machine name." /></div><div className="field"><label className="chk jobitem-check"><input type="checkbox" checked={!!qc[i.id]} onChange={e => setQc({ ...qc, [i.id]: e.target.checked })} /> Quality check before it is marked ready</label></div></div><div className="field"><label htmlFor={'item-notes-' + i.id}>Notes for this item</label><textarea id={'item-notes-' + i.id} rows={2} value={notes[i.id] || ''} onChange={e => setNotes({ ...notes, [i.id]: e.target.value })} maxLength={1000} placeholder="Placement, colours, finishing or anything special" /></div></div>)}
    </section>
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">{design ? '5' : '4'}</span><div><h2>Job instructions</h2><p>Internal instructions for the team. These are not shown to the customer.</p></div></div><div className="field"><label htmlFor="job-instructions">Special instructions</label><textarea id="job-instructions" value={instr} onChange={e => setInstr(e.target.value)} maxLength={1800} placeholder="Delivery or collection details, customer preferences, rush notes…" /></div></section>
    {err && <div className="alert bad" role="alert">{err}</div>}
    <div className="start-job-submit"><button className="bigbtn" disabled={busy}>{busy ? 'Creating job…' : 'Start job'}</button><p>Check the team, due date and item setup before starting.</p></div>
  </form>;
}
