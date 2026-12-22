'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveEmployeeFile, addLeave, addRecord, type EmployeeFile } from '@/lib/employee-actions';
import { LEAVE_KIND, RECORD_KIND, workdays } from '@/lib/leave';
import { toast } from './ToastHost';
import PickMenu, { type PickOption } from './PickMenu';

/** Runs a save, shows the result and refreshes the page. */
function useSave() {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  return { busy, save: async (run: () => Promise<{ ok: boolean; error?: string }>, okText: string, after?: () => void) => {
    if (busy) return; setBusy(true);
    const r = await run().catch(() => ({ ok: false, error: 'Could not reach the server. Nothing was saved.' })); setBusy(false);
    if (r.ok) { toast(okText); after?.(); router.refresh(); } else toast(r.error || 'Could not save', 'bad');
  } };
}

export function EmployeeFileForm({ userId, file }: { userId: string; file: any }) {
  const text = (k: string) => file?.[k] == null ? '' : String(file[k]);
  const [f, setF] = useState<EmployeeFile>({ job_title: text('job_title'), start_date: text('start_date'), birthday: text('birthday'), id_number: text('id_number'), address: text('address'), emergency_name: text('emergency_name'), emergency_phone: text('emergency_phone'), annual_leave_days: String(Number(file?.annual_leave_days ?? 15)) });
  const { busy, save } = useSave();
  const field = (k: keyof EmployeeFile, label: string, extra: any = {}) => <div className="field"><label htmlFor={'file-' + k}>{label}</label><input id={'file-' + k} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} autoComplete="off" {...extra} /></div>;
  return <form className="card" onSubmit={e => { e.preventDefault(); save(() => saveEmployeeFile(userId, f), 'Employee file saved'); }}>
    <h2>Employee file</h2><p className="muted">Only owners can see this.</p>
    <div className="grid g2">
      {field('job_title', 'Job title', { maxLength: 120, placeholder: 'e.g. Print operator' })}{field('start_date', 'Started on', { type: 'date' })}
      {field('birthday', 'Birthday', { type: 'date' })}{field('id_number', 'ID or passport number', { maxLength: 40 })}
      {field('emergency_name', 'Emergency contact', { maxLength: 120 })}{field('emergency_phone', 'Emergency number', { maxLength: 40, type: 'tel' })}
      {field('address', 'Home address', { maxLength: 500 })}{field('annual_leave_days', 'Annual leave days per year', { type: 'number', min: 0, max: 100, step: 0.5, inputMode: 'decimal', required: true })}
    </div>
    <button className="btn primary" style={{ marginTop: 14 }} disabled={busy}>{busy ? 'Saving…' : 'Save file'}</button>
  </form>;
}

/** Books leave for one employee, or lets you choose the employee when a list is given. */
export function LeaveForm({ userId, people, today }: { userId?: string; people?: PickOption[]; today: string }) {
  const [who, setWho] = useState(userId || ''); const [kind, setKind] = useState('annual'); const [from, setFrom] = useState(today); const [to, setTo] = useState(today); const [own, setOwn] = useState<string | null>(null); const [note, setNote] = useState('');
  const { busy, save } = useSave();
  const days = own ?? String(workdays(from, to));
  return <form className="card" onSubmit={e => { e.preventDefault(); save(() => addLeave(who, kind, from, to, Number(days), note), 'Leave saved', () => { setNote(''); setOwn(null); if (people) setWho(''); }); }}>
    <h2>Add leave</h2>
    <div className="grid g3">
      {people && <div className="field"><label>Employee *</label><PickMenu label="Employee" options={people} value={who ? [who] : []} onChange={([id]) => setWho(id)} placeholder="Choose an employee…" searchLabel="Search employees…" /></div>}
      <div className="field"><label htmlFor="leave-kind">Kind</label><select id="leave-kind" value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor="leave-from">First day</label><input id="leave-from" type="date" required value={from} onChange={e => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); setOwn(null); }} /></div>
      <div className="field"><label htmlFor="leave-to">Last day</label><input id="leave-to" type="date" required min={from} value={to} onChange={e => { setTo(e.target.value); setOwn(null); }} /></div>
      <div className="field"><label htmlFor="leave-days">Leave days</label><input id="leave-days" type="number" required min="0.5" step="0.5" inputMode="decimal" value={days} onChange={e => setOwn(e.target.value)} /><div className="help">Weekdays are counted, public holidays are skipped. Change it for half days or Saturdays.</div></div>
      <div className="field"><label htmlFor="leave-note">Note</label><input id="leave-note" maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" /></div>
    </div>
    <button className="btn primary" style={{ marginTop: 14 }} disabled={busy || !who}>{busy ? 'Saving…' : 'Save leave'}</button>
  </form>;
}

export function RecordForm({ userId, today }: { userId: string; today: string }) {
  const [kind, setKind] = useState('note'); const [date, setDate] = useState(today); const [body, setBody] = useState('');
  const { busy, save } = useSave();
  return <form className="card" onSubmit={e => { e.preventDefault(); save(() => addRecord(userId, kind, date, body), 'Record saved', () => setBody('')); }}>
    <h2>Add a record</h2><p className="muted">Only owners can see this. Keep warnings, training and good work in one place.</p>
    <div className="grid g2">
      <div className="field"><label htmlFor="rec-kind">Kind</label><select id="rec-kind" value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(RECORD_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor="rec-date">Date</label><input id="rec-date" type="date" required value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="rec-body">What happened</label><textarea id="rec-body" rows={3} required maxLength={2000} value={body} onChange={e => setBody(e.target.value)} /></div>
    </div>
    <button className="btn primary" style={{ marginTop: 14 }} disabled={busy || !body.trim()}>{busy ? 'Saving…' : 'Save record'}</button>
  </form>;
}
