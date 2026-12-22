'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPaymentReminder } from '@/lib/actions';
import { fmtDate, money } from '@/lib/labels';
import { toast } from './ToastHost';

/** One late customer: open it to read the exact email, change the address if needed, then send. */
export default function LateReminder({ id, name, email, due, count, oldest, intro, rows, foot, bank, last, blocked }: { id: string; name: string; email: string; due: number; count: number; oldest: string; intro: string; rows: [string, string][]; foot: string; bank: [string, string][]; last: string | null; blocked: boolean }) {
  const router = useRouter(); const [to, setTo] = useState(email); const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true);
    const r = await sendPaymentReminder(id, to, due).catch(() => ({ ok: false, error: 'Could not reach the server. Refresh to see if it was sent.' })); setBusy(false);
    if (r.ok) { setSent(true); toast('Reminder sent to ' + to.trim()); router.refresh(); } else toast(r.error || 'Could not send the reminder', 'bad');
  }
  const done = blocked || sent;
  const list = (r: [string, string][]) => r.map(([l, v], i) => <div className="linkrow" key={i}><span className="muted">{l}</span><span>{v}</span></div>);
  return <details className="late-row">
    <summary><span><b>{name}</b><span className="muted">{count} invoice{count > 1 ? 's' : ''} · oldest due {fmtDate(oldest)}</span></span>
      <span>{money(due)}{done ? <span className="badge b-accepted">{last ? 'Reminded ' + fmtDate(last) : 'Reminded'}</span> : last ? <span className="muted">Last reminder {fmtDate(last)}</span> : !email && <span className="muted">No email saved</span>}</span></summary>
    <div className="late-body">
      <div className="late-mail"><p>Hi {name},</p><p>{intro}</p>{list(rows)}{!!bank.length && <><p style={{ margin: '14px 0 0' }}><b>Banking details</b></p>{list(bank)}</>}<p className="muted" style={{ margin: '12px 0 0' }}>{foot}</p></div>
      {done ? <p className="muted" style={{ margin: '12px 0 0' }}>A reminder went out in the last 7 days. You can send the next one after a week.</p> :
        <form className="late-send" onSubmit={send}><div className="field"><label htmlFor={'late-' + id}>Send to</label><input id={'late-' + id} type="email" required maxLength={320} value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" /></div>
          <button className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Send reminder'}</button></form>}
    </div>
  </details>;
}
