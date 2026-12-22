'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateJobDetails, assignJob } from '@/lib/actions';
import { toast } from './ToastHost';
import ActionButton from './ActionButton';
import PickMenu from './PickMenu';

type Emp = { id: string; full_name: string; role: string; hint?: string };
export default function JobManage({ job, designers, producers, designerIds, producerIds }: { job: any; designers: Emp[]; producers: Emp[]; designerIds: string[]; producerIds: string[] }) {
  const router = useRouter(); const [title, setTitle] = useState(job.title || ''); const [due, setDue] = useState(job.due_date || ''); const [prio, setPrio] = useState(job.priority); const [busy, setBusy] = useState(false);
  const [des, setDes] = useState<string[]>(designerIds); const [prod, setProd] = useState<string[]>(producerIds);
  async function save() {
    setBusy(true); const patch: any = {}; if ((title || '').trim() !== (job.title || '')) patch.title = title.trim(); if (prio !== job.priority) patch.priority = prio; if ((due || '') !== (job.due_date || '')) patch.due_date = due || '';
    if (!Object.keys(patch).length) { toast('Nothing changed'); setBusy(false); return; }
    const r = await updateJobDetails(job.id, patch, job.version).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any)); setBusy(false);
    if (r.ok) { toast('Job updated'); router.refresh(); } else toast(r.error || 'Could not update', 'bad');
  }
  const people = (list: Emp[]) => list.map(p => ({ id: p.id, label: p.full_name, hint: p.hint }));
  return (
    <div className="job-manage">
      <div className="field" style={{ marginBottom: 12 }}><label>Job name</label><input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Spring promo banners" /></div>
      <div className="grid g2" style={{ alignItems: 'end' }}>
        <div className="field"><label>Due date</label><input type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
        <div className="field"><label>Priority</label><select value={prio} onChange={e => setPrio(e.target.value)}>{['low', 'normal', 'high', 'urgent'].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select></div>
        <button className="btn primary" style={{ gridColumn: '1 / -1' }} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
      {job.design_required && <div className="manage-assign">
        <div className="field"><label>Designers</label><PickMenu multi label="Designers" options={people(designers)} value={des} onChange={setDes} placeholder="Choose designers…" searchLabel="Search designers…" /></div>
        <ActionButton className="btn" label="Save designers" action={assignJob} args={[job.id, 'design', des]} successText="Designers updated" />
      </div>}
      <div className="manage-assign">
        <div className="field"><label>Production team</label><PickMenu multi label="Production team" options={people(producers)} value={prod} onChange={setProd} placeholder="Choose employees…" searchLabel="Search employees…" /></div>
        <ActionButton className="btn" label="Save production team" action={assignJob} args={[job.id, 'production', prod]} successText="Production team updated" />
      </div>
    </div>
  );
}
