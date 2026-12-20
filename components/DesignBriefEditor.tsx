'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateJobDetails } from '@/lib/actions';
import { buildInstructions, parseInstructions, INSTRUCTIONS_MAX } from '@/lib/instructions';
import { toast } from './ToastHost';

/** Owner side: change the design brief (reference, customer's WhatsApp message, message for the designer) after the job started. */
export default function DesignBriefEditor({ jobId, instructions, version }: { jobId: string; instructions: string | null; version: number }) {
  const router = useRouter(); const ins = parseInstructions(instructions);
  const [v, setV] = useState({ reference: ins.reference || '', chat: ins.chat || '', designer: ins.designer || '' }); const [busy, setBusy] = useState(false);
  const text = buildInstructions({ ...ins, ...v });
  async function save() {
    if (text.length > INSTRUCTIONS_MAX) { toast('The brief is too long. Shorten the WhatsApp message.', 'bad'); return; }
    setBusy(true); const r = await updateJobDetails(jobId, { instructions: text }, version).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any)); setBusy(false);
    if (r.ok) { toast('Design brief saved'); router.refresh(); } else toast(r.error || 'Could not save', 'bad');
  }
  const f = (k: keyof typeof v) => (e: any) => setV({ ...v, [k]: e.target.value });
  return <div className="card"><h2>Design brief</h2>
    <div className="field"><label htmlFor="brief-ref">Reference number</label><input id="brief-ref" value={v.reference} onChange={f('reference')} maxLength={300} placeholder="e.g. PO-104 or WhatsApp 15 Dec" /></div>
    <div className="field" style={{ marginTop: 12 }}><label htmlFor="brief-chat">Customer’s WhatsApp message</label><textarea id="brief-chat" rows={6} value={v.chat} onChange={f('chat')} maxLength={4000} placeholder="Paste what the customer sent" /></div>
    <div className="field" style={{ marginTop: 12 }}><label htmlFor="brief-des">Message for the designer</label><textarea id="brief-des" rows={3} value={v.designer} onChange={f('designer')} maxLength={1200} /></div>
    <button className="btn primary" style={{ marginTop: 12 }} onClick={save} disabled={busy || text === buildInstructions(ins)}>{busy ? 'Saving…' : 'Save brief'}</button>
  </div>;
}
