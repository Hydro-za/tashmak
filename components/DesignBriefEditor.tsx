'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateJobDetails } from '@/lib/actions';
import { buildInstructions, parseInstructions } from '@/lib/instructions';
import { toast } from './ToastHost';

/** Owner side: change the note for the designer after the job started. */
export default function DesignBriefEditor({ jobId, instructions, version }: { jobId: string; instructions: string | null; version: number }) {
  const router = useRouter(); const ins = parseInstructions(instructions);
  const [note, setNote] = useState(ins.designer || ''); const [busy, setBusy] = useState(false);
  const text = buildInstructions({ ...ins, designer: note });
  async function save() {
    setBusy(true); const r = await updateJobDetails(jobId, { instructions: text }, version).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any)); setBusy(false);
    if (r.ok) { toast('Note for the designer saved'); router.refresh(); } else toast(r.error || 'Could not save', 'bad');
  }
  return <div className="card"><h2>Note for the designer</h2>
    <div className="field"><label htmlFor="brief-des">Note for the designer</label><textarea id="brief-des" rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={1200} placeholder="e.g. Check WhatsApp message #777" /></div>
    <button className="btn primary" style={{ marginTop: 12 }} onClick={save} disabled={busy || text === buildInstructions(ins)}>{busy ? 'Saving…' : 'Save note'}</button>
  </div>;
}
