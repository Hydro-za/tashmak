'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { answerQuote } from '@/lib/quote-link-actions';

export default function QuoteAnswer({ token, version }: { token: string; version: number }) {
  const router = useRouter(); const [pick, setPick] = useState<'accepted' | 'declined' | ''>(''); const [name, setName] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy || !pick) return; setBusy(true); setErr('');
    const r = await answerQuote(token, version, pick, name, note).catch(() => ({ ok: false, error: 'Could not reach us. Check your connection and try again.' }));
    if (r.ok) router.refresh(); else { setErr(r.error || 'Could not send your answer.'); setBusy(false); }
  }
  if (!pick) return <div className="cq-actions"><button type="button" className="btn primary" onClick={() => setPick('accepted')}>Accept quote</button><button type="button" className="btn" onClick={() => setPick('declined')}>Decline</button></div>;
  return <form className="cq-form" onSubmit={send}>
    <div className="field"><label htmlFor="cq-name">Your name *</label><input id="cq-name" autoFocus required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></div>
    <div className="field"><label htmlFor="cq-note">Message (optional)</label><textarea id="cq-note" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></div>
    {err && <div className="alert bad" role="alert">{err}</div>}
    <div className="cq-actions"><button className={'btn ' + (pick === 'accepted' ? 'primary' : 'danger')} disabled={busy}>{busy ? 'Sending…' : pick === 'accepted' ? 'Confirm: accept' : 'Confirm: decline'}</button><button type="button" className="btn ghost" onClick={() => setPick('')} disabled={busy}>Back</button></div>
  </form>;
}
