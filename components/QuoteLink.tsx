'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getQuoteLink, removeQuoteLink } from '@/lib/quote-link-actions';
import { toast } from './ToastHost';
import ActionButton from './ActionButton';

/** The customer's link: they see the PDF and accept or decline, without signing in. */
export default function QuoteLink({ quoteId, number }: { quoteId: string; number: string }) {
  const router = useRouter(); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false);
  const copy = async (u: string) => { try { await navigator.clipboard.writeText(u); toast('Link copied'); } catch { toast('Select the link and copy it'); } };
  async function open() {
    setBusy(true); const r = await getQuoteLink(quoteId).catch(() => ({ ok: false, error: 'Could not reach the server.' } as any)); setBusy(false);
    if (!r.ok) { toast(r.error || 'Could not make the link', 'bad'); return; }
    const u = window.location.origin + '/q/' + r.data; setUrl(u); await copy(u); router.refresh();
  }
  if (!url) return <button type="button" className="btn" onClick={open} disabled={busy}>{busy ? 'Working…' : 'Customer link'}</button>;
  return <div className="quote-link"><input readOnly value={url} aria-label="Customer link" onFocus={e => e.target.select()} />
    <button type="button" className="btn primary" onClick={() => copy(url)}>Copy</button>
    {typeof navigator.share === 'function' && <button type="button" className="btn" onClick={() => navigator.share({ title: 'Quote ' + number, url }).catch(() => {})}>Share…</button>}
    <a className="btn" href={url} target="_blank" rel="noreferrer">Open</a>
    <ActionButton className="btn ghost" label="Turn off link" action={removeQuoteLink} args={[quoteId]} confirmText="Turn off this link? The customer can no longer open it. You can make a new one." successText="Link turned off" onDone={() => setUrl('')} /></div>;
}
