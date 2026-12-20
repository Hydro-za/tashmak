'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startJob } from '@/lib/actions';
import { toast } from './ToastHost';
import { buildInstructions, INSTRUCTIONS_MAX } from '@/lib/instructions';

type Emp = { id: string; full_name: string; role: string };
type Item = { id: string; name: string; qty: number; category: string; machine?: string };
type Props = { quoteId: string; items: Item[]; machines?: string[]; designers: Emp[]; producers: Emp[]; defaultDue: string; defaultPriority: string; defaultApproval: boolean; qcDefaults: string[]; defaultDesign?: boolean | null; defaultInstructions?: string; customerReference?: string };

function EmployeePicker({ people, selected, onToggle }: { people: Emp[]; selected: string[]; onToggle: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => people.filter(p => p.full_name.toLowerCase().includes(search.trim().toLowerCase())), [people, search]);
  return <div className="employee-picker">
    <div className="employee-picker-head"><b>Production team</b><span className="muted">{selected.length} selected</span></div>
    <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search employees…" aria-label="Search production employees" />
    {selected.length > 0 && <div className="employee-selected" aria-live="polite">{people.filter(p => selected.includes(p.id)).map(p => <span key={p.id}>{p.full_name}</span>)}</div>}
    <div className="employee-list">
      {filtered.map(p => { const active = selected.includes(p.id); return <button type="button" key={p.id} className={'employee-option' + (active ? ' selected' : '')} aria-pressed={active} onClick={() => onToggle(p.id)}>
        <span className="employee-avatar" aria-hidden="true">{p.full_name.trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toUpperCase()}</span>
        <span className="employee-name">{p.full_name}</span><span className={'employee-check' + (active ? ' checked' : '')} aria-hidden="true">{active ? '✓' : ''}</span>
      </button>; })}
      {!filtered.length && <p className="muted employee-empty">{people.length ? 'No employees match that search.' : 'No eligible employees found. Check Employees and role permissions.'}</p>}
    </div>
  </div>;
}

export default function StartJobForm({ quoteId, items, machines = [], designers, producers, defaultDue, defaultPriority, defaultApproval, qcDefaults, defaultDesign = null, defaultInstructions = '', customerReference = '' }: Props) {
  const router = useRouter();
  const [due, setDue] = useState(defaultDue); const [prio, setPrio] = useState(defaultPriority); const [design, setDesign] = useState<boolean | null>(defaultDesign);
  const [designer, setDesigner] = useState(''); const [approval, setApproval] = useState(defaultApproval); const [prod, setProd] = useState<string[]>([]); const [instr, setInstr] = useState(defaultInstructions);
  const [designReference, setDesignReference] = useState(customerReference); const [designerMessage, setDesignerMessage] = useState(''); const [designChat, setDesignChat] = useState('');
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
    const jobInstructions = buildInstructions({ reference: design ? designReference : '', chat: design ? designChat : '', designer: design ? designerMessage : '', job: instr }).slice(0, INSTRUCTIONS_MAX);
    const r = await startJob({ quoteId, dueDate: due || null, priority: prio, designRequired: design, designApproval: design ? approval : false, designerId: design ? designer : null, productionIds: prod, instructions: jobInstructions, qc, itemMeta })
      .catch(() => ({ ok: false, error: 'Could not reach the server. No job was created — try again.' } as any));
    if (r.ok) { toast('Job ' + (r.data?.number || '') + ' started'); router.push('/jobs/' + r.data.id); router.refresh(); }
    else { setErr(r.error || 'Could not start the job'); lock.current = false; setBusy(false); }
  }
  const toggle = (id: string) => setProd(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  return <form onSubmit={submit} className="stack-form start-job-form">
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">1</span><div><h2>Schedule</h2><p>Set when this job is due and how urgent it is.</p></div></div>
      <div className="grid g2"><div className="field"><label htmlFor="job-due">Due date</label><input id="job-due" type="date" value={due} onChange={e => setDue(e.target.value)} /></div><div className="field"><label htmlFor="job-priority">Priority</label><select id="job-priority" value={prio} onChange={e => setPrio(e.target.value)}>{['low', 'normal', 'high', 'urgent'].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select></div></div>
    </section>
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">2</span><div><h2>Assign the team</h2><p>Choose who handles design and production.</p></div></div>
      <div className="field"><label>Is design required?</label><div className="seg start-job-choice" role="group" aria-label="Design required"><button type="button" className={design === true ? 'on' : ''} aria-pressed={design === true} onClick={() => setDesign(true)}>Yes, send to design</button><button type="button" className={design === false ? 'on' : ''} aria-pressed={design === false} onClick={() => setDesign(false)}>No, production only</button></div></div>
      {design && <div className="start-job-assignment"><div className="field"><label htmlFor="job-designer">Designer *</label><select id="job-designer" value={designer} onChange={e => setDesigner(e.target.value)}><option value="">Choose a designer…</option>{designers.map(d => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select>{!designers.length && <div className="help">No active designers are available. Add or enable one under Employees.</div>}</div><label className="chk start-job-approval"><input type="checkbox" checked={approval} onChange={e => setApproval(e.target.checked)} /> Require owner approval before production</label></div>}
      <div className="start-job-team"><EmployeePicker people={producers} selected={prod} onToggle={toggle} />{!design && !producers.length && <div className="help">No active production employees are available. Add or enable one under Employees.</div>}</div>
    </section>
    {design && <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">3</span><div><h2>Design brief</h2><p>Where to find the customer's artwork and what the designer must do.</p></div></div><div className="field"><label htmlFor="design-reference">Reference number or message to look for</label><input id="design-reference" value={designReference} onChange={e => setDesignReference(e.target.value)} maxLength={300} placeholder="e.g. WhatsApp message from 15 Dec, reference ABC-104" /><span className="help">Use a PO/reference number, message date, sender or other clear identifier.</span></div><div className="field" style={{ marginTop: 12 }}><label htmlFor="design-chat">Customer’s WhatsApp message</label><textarea id="design-chat" rows={6} value={designChat} onChange={e => setDesignChat(e.target.value)} maxLength={4000} placeholder="Paste what the customer sent: wording, sizes, colours, logo, anything they asked for" /><span className="help">The designer sees it as a WhatsApp message with the reference number on top.</span></div><div className="field" style={{ marginTop: 12 }}><label htmlFor="designer-message">Message for the designer</label><textarea id="designer-message" rows={4} value={designerMessage} onChange={e => setDesignerMessage(e.target.value)} maxLength={1200} placeholder="What to design: wording, colours, logo placement, size, style, anything the customer asked for" /><span className="help">The designer sees this at the top of their job screen.</span></div></section>}
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">{design ? '4' : '3'}</span><div><h2>Production setup</h2><p>Set equipment and checks for each item. The team will see these on the work order.</p></div></div>
      {items.map((i, n) => <div className="jobitem-setup" key={i.id}><div className="hd"><b>{n + 1}. {i.name}</b><span className="muted">× {i.qty}</span></div><div className="grid g2"><div className="field"><label htmlFor={'machine-' + i.id}>Machine / equipment</label><input id={'machine-' + i.id} list={'machines-' + i.id} value={machine[i.id] || ''} onChange={e => setMachine({ ...machine, [i.id]: e.target.value })} placeholder={machines.length ? 'Choose or type a machine' : 'e.g. DTF printer'} maxLength={200} /><datalist id={'machines-' + i.id}>{machines.map(m => <option key={m} value={m} />)}</datalist></div><div className="field"><label>Quality check</label><label className="chk"><input type="checkbox" checked={!!qc[i.id]} onChange={e => setQc({ ...qc, [i.id]: e.target.checked })} /> Check before this item is marked ready</label></div></div><div className="field"><label htmlFor={'item-notes-' + i.id}>Notes for this item</label><textarea id={'item-notes-' + i.id} rows={2} value={notes[i.id] || ''} onChange={e => setNotes({ ...notes, [i.id]: e.target.value })} maxLength={1000} placeholder="Placement, colours, finishing or anything special" /></div></div>)}
    </section>
    <section className="card start-job-section"><div className="start-job-section-title"><span className="start-job-step">{design ? '5' : '4'}</span><div><h2>Job instructions</h2><p>Internal instructions for the team. These are not shown to the customer.</p></div></div><div className="field"><label htmlFor="job-instructions">Special instructions</label><textarea id="job-instructions" value={instr} onChange={e => setInstr(e.target.value)} maxLength={1800} placeholder="Delivery or collection details, customer preferences, rush notes…" /></div></section>
    {err && <div className="alert bad" role="alert">{err}</div>}
    <div className="start-job-submit"><button className="bigbtn" disabled={busy}>{busy ? 'Creating job…' : 'Start job'}</button><p>Check the team, due date and item setup before starting.</p></div>
  </form>;
}
