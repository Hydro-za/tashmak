'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from './ToastHost';

/** Falls back to the bundled Tashmak logo when no logo has been uploaded in Settings. */
export async function fallbackLogo(): Promise<{ logo: string; logoW: number; logoH: number } | null> {
  try {
    const blob = await (await fetch('/brand/logo.png')).blob();
    const data: string = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
    const dims: { w: number; h: number } = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.width, h: i.height }); i.onerror = rej; i.src = data; });
    return { logo: data, logoW: dims.w, logoH: dims.h };
  } catch { return null; }
}

const toBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });

/** The buttons of a quote or invoice document: generate the PDF, then download, preview or share it; or email it to the customer. */
export default function DocActions({ what, number, make, send, defaultTo, emailed, children }: { what: 'Quote' | 'Invoice'; number: string; make: () => Promise<Blob>; send?: (to: string, pdfBase64: string) => Promise<{ ok: boolean; error?: string }>; defaultTo: string; emailed?: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'pdf' | 'email'>('');
  const [pdf, setPdf] = useState<{ blob: Blob; url: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTo);
  const fileName = (what + '-' + number + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-');
  const canShare = typeof navigator !== 'undefined' && !!(navigator as any).canShare && !!(navigator as any).share;

  async function generate() {
    if (busy) return; setBusy('pdf');
    try { const blob = await make(); if (pdf) URL.revokeObjectURL(pdf.url); setPdf({ blob, url: URL.createObjectURL(blob) }); toast('PDF ready'); }
    catch { toast('Could not create the PDF. Please try again.', 'bad'); } finally { setBusy(''); }
  }
  async function share() {
    if (!pdf) return; const file = new File([pdf.blob], fileName, { type: 'application/pdf' });
    try { if ((navigator as any).canShare({ files: [file] })) await (navigator as any).share({ files: [file], title: what + ' ' + number }); else toast('Sharing is not supported on this device — use Download.', 'bad'); }
    catch (e: any) { if (e?.name !== 'AbortError') toast('Could not open the share sheet — use Download.', 'bad'); }
  }
  async function email(e: React.FormEvent) {
    e.preventDefault(); if (busy || !send) return; setBusy('email');
    try {
      const r = await send(to.trim(), await toBase64(pdf?.blob || await make()));
      if (r.ok) { toast(what + ' emailed to ' + to.trim()); setOpen(false); router.refresh(); } else toast(r.error || 'Could not send the ' + what.toLowerCase(), 'bad');
    } catch { toast('Could not send the ' + what.toLowerCase() + '. Please try again.', 'bad'); } finally { setBusy(''); }
  }

  return <div className="noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
    <button type="button" className="btn primary" onClick={generate} disabled={!!busy}>{busy === 'pdf' ? 'Generating…' : pdf ? 'Regenerate PDF' : 'Generate PDF'}</button>
    {pdf && <><a className="btn" href={pdf.url} download={fileName}>Download PDF</a><a className="btn" href={pdf.url} target="_blank" rel="noreferrer">Preview</a>{canShare && <button type="button" className="btn" onClick={share}>Share…</button>}</>}
    {send && !open && <button type="button" className="btn" onClick={() => setOpen(true)} disabled={!!busy}>{emailed ? 'Email again' : 'Email to customer'}</button>}
    {send && open && <form className="invoice-email" onSubmit={email}>
      <input aria-label="Customer email" type="email" required value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" autoComplete="email" />
      <button className="btn primary" disabled={!!busy}>{busy === 'email' ? 'Sending…' : 'Send'}</button>
      <button type="button" className="btn ghost" onClick={() => setOpen(false)} disabled={!!busy}>Cancel</button>
    </form>}
    {children}
  </div>;
}
