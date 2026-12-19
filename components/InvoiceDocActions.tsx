'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { buildPdf } from '@/lib/quotePdf';
import { createJobInvoice, createQuoteDepositInvoice, emailJobInvoice, updateJobInvoiceDetails } from '@/lib/actions';
import ActionButton from './ActionButton';
import { money, fmtDate, invoiceTitle } from '@/lib/labels';
import { fallbackLogo } from './QuotePdfButtons';
import { toast } from './ToastHost';

export type InvoicePdfData = { invoice: any; customer: any; quote: any; business: any; settings: any; deposits: { number: string; amount: number }[] };

/** The invoice PDF: the quote layout, filled from the figures frozen on the invoice when it was made. */
async function invoicePdf({ invoice: inv, customer: c, quote, business, settings, deposits }: InvoicePdfData): Promise<Blob> {
  const s = inv.source_snapshot || {};
  const iv = settings || {};
  const biz = business?.logo ? business : { ...business, ...(await fallbackLogo()) };
  const deposit = inv.kind === 'deposit';
  const bank = [['Bank', iv.bankName], ['Account holder', iv.accountHolder], ['Account number', iv.accountNumber], ['Branch code', iv.branchCode], ['Account type', iv.accountType]]
    .filter(([, v]) => v && String(v).trim()).map(([l, v]) => l + ': ' + v);
  if (bank.length) bank.push('Reference: ' + inv.invoice_number);
  const doc = await buildPdf({
    totals: s.quote_totals || {},
    items: Array.isArray(s.items) ? s.items : [],
    customers: { name: c?.company || c?.name || s.customer_name || inv.customer_name },
  }, biz, {
    title: invoiceTitle(business, inv),
    number: inv.invoice_number,
    detailsHeading: deposit ? 'DEPOSIT INVOICE' : 'INVOICE DETAILS',
    detailRows: [
      ['Invoice date', fmtDate(inv.prepared_at)],
      ['Due date', inv.due_date ? fmtDate(inv.due_date) : ''],
      ['Job', inv.job_number || s.job_number || ''],
      ['Quote', s.quote_number || ''],
      ['Your reference', quote?.reference || s.reference || ''],
    ],
    billTo: [
      c?.company && c?.name && c.name !== c.company ? 'Attn: ' + (c.contact_name || c.name) : c?.contact_name ? 'Attn: ' + c.contact_name : '',
      c?.address || '', c?.vat_number ? 'VAT no. ' + c.vat_number : '', c?.phone || c?.cell || '', c?.email || '',
    ],
    itemsHeading: 'Items',
    summaryHeading: 'Invoice summary',
    extraRows: deposit
      ? [['Deposit due (' + Number(inv.deposit_percent) + '%)', money(inv.verified_total)]]
      : deposits.length
        ? [...deposits.map(d => ['Less deposit (' + d.number + ')', '-' + money(d.amount)] as [string, string]), ['Balance due', money(inv.verified_total)]]
        : [],
    sections: [
      ['Banking details', bank.join('\n')],
      // a final invoice has no payment terms section: the due date is in the details above
      ['Payment terms', deposit && inv.due_date ? 'Payment due by ' + fmtDate(inv.due_date) + '.' : ''],\n      ['Notes', s.notes || ''],
    ],
  });
  return doc.output('blob');
}

const toBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });

/** Same buttons as a quote: generate the PDF, then download, preview or share it; or email it to the customer. */
export default function InvoiceDocActions({ data, canEmail }: { data: InvoicePdfData; canEmail: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'pdf' | 'email'>('');
  const [pdf, setPdf] = useState<{ blob: Blob; url: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<string>(data.invoice.recipient_email || data.invoice.emailed_to || data.customer?.email || '');
  const fileName = ('Invoice-' + data.invoice.invoice_number + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-');
  const canShare = typeof navigator !== 'undefined' && !!(navigator as any).canShare && !!(navigator as any).share;

  async function generate() {
    if (busy) return; setBusy('pdf');
    try { const blob = await invoicePdf(data); if (pdf) URL.revokeObjectURL(pdf.url); setPdf({ blob, url: URL.createObjectURL(blob) }); toast('PDF ready'); }
    catch { toast('Could not create the PDF. Please try again.', 'bad'); } finally { setBusy(''); }
  }
  async function share() {
    if (!pdf) return; const file = new File([pdf.blob], fileName, { type: 'application/pdf' });
    try { if ((navigator as any).canShare({ files: [file] })) await (navigator as any).share({ files: [file], title: 'Invoice ' + data.invoice.invoice_number }); else toast('Sharing is not supported on this device — use Download.', 'bad'); }
    catch (e: any) { if (e?.name !== 'AbortError') toast('Could not open the share sheet — use Download.', 'bad'); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy('email');
    try {
      const r = await emailJobInvoice(data.invoice.id, to.trim(), await toBase64(pdf?.blob || await invoicePdf(data)));
      if (r.ok) { toast('Invoice emailed to ' + to.trim()); setOpen(false); router.refresh(); } else toast(r.error || 'Could not send the invoice', 'bad');
    } catch { toast('Could not send the invoice. Please try again.', 'bad'); } finally { setBusy(''); }
  }

  return <div className="noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
    <button type="button" className="btn primary" onClick={generate} disabled={!!busy}>{busy === 'pdf' ? 'Generating…' : pdf ? 'Regenerate PDF' : 'Generate PDF'}</button>
    {pdf && <><a className="btn" href={pdf.url} download={fileName}>Download PDF</a><a className="btn" href={pdf.url} target="_blank" rel="noreferrer">Preview</a>{canShare && <button type="button" className="btn" onClick={share}>Share…</button>}</>}
    {canEmail && !open && <button type="button" className="btn" onClick={() => setOpen(true)} disabled={!!busy}>{data.invoice.emailed_at ? 'Email again' : 'Email to customer'}</button>}
    {canEmail && open && <form className="invoice-email" onSubmit={send}>
      <input aria-label="Customer email" type="email" required value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" autoComplete="email" />
      <button className="btn primary" disabled={!!busy}>{busy === 'email' ? 'Sending…' : 'Send'}</button>
      <button type="button" className="btn ghost" onClick={() => setOpen(false)} disabled={!!busy}>Cancel</button>
    </form>}
  </div>;
}

/** Deposit invoice with an editable percentage (default from the quote or Settings), for a job or for an accepted quote before its job. */
export function CreateDepositInvoice({ jobId, quoteId, total, defaultPercent }: { jobId?: string | null; quoteId?: string | null; total: number; defaultPercent: number }) {
  const [pct, setPct] = useState(String(defaultPercent));
  const n = Number(pct);
  const valid = Number.isFinite(n) && n >= 1 && n <= 99;
  return <div className="invoice-deposit">
    <label>Deposit %<input type="number" min={1} max={99} step="any" inputMode="decimal" value={pct} onChange={e => setPct(e.target.value)} /></label>
    <ActionButton className="btn primary" label="Create deposit invoice" pendingLabel="Creating…" action={jobId ? createJobInvoice : createQuoteDepositInvoice} args={jobId ? [jobId, 'deposit', n] : [quoteId, n]} disabled={!valid} successText="Deposit invoice created"
      confirmText={valid ? `Create a ${n}% deposit invoice for ${money(Math.round(total * n) / 100)}?` : undefined} />
  </div>;
}

/** Change the invoice number or due date (before it is sent) and the address it is emailed to. */
export function InvoiceDetailsButton({ invoice: inv }: { invoice: any }) {
  const router = useRouter();
  const sent = inv.status === 'invoice_sent';
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [v, setV] = useState({ number: '', due: '', to: '' });
  const begin = () => { setV({ number: inv.invoice_number || '', due: inv.due_date || '', to: inv.recipient_email || '' }); setErr(''); setOpen(true); };
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    try { const r = await updateJobInvoiceDetails(inv.id, v.number, v.due, v.to); if (r.ok) { setOpen(false); toast('Invoice details saved'); router.refresh(); } else setErr(r.error || 'Could not save the invoice details.'); }
    catch { setErr('Could not reach the server. Nothing was changed — please try again.'); } finally { setBusy(false); }
  }
  return <>
    <button type="button" className="btn" onClick={begin}>Edit details</button>
    {open && typeof document !== 'undefined' && createPortal(<div className="overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="invoice-details-title" onSubmit={save}>
        <header className="mh"><b id="invoice-details-title">Invoice details</b><button type="button" className="btn ghost sm" onClick={() => setOpen(false)} disabled={busy} aria-label="Close">✕</button></header>
        <div className="mb">
          <div className="field"><label htmlFor="inv-number">Invoice number</label><input id="inv-number" required maxLength={30} value={v.number} disabled={sent} onChange={e => setV({ ...v, number: e.target.value })} /></div>
          <div className="field"><label htmlFor="inv-due">Due date</label><input id="inv-due" type="date" required value={v.due} disabled={sent} onChange={e => setV({ ...v, due: e.target.value })} /></div>
          <div className="field"><label htmlFor="inv-to">Email to</label><input id="inv-to" type="email" maxLength={320} autoComplete="email" value={v.to} placeholder="Customer's email address" onChange={e => setV({ ...v, to: e.target.value })} /><div className="help">Used when you press Email to customer. Leave empty to use the customer's email.</div></div>
          {sent && <p className="muted" style={{ marginBottom: 0 }}>This invoice has been sent, so its number and due date can no longer change.</p>}
          {err && <div className="alert bad" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        </div>
        <footer className="mf"><button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></footer>
      </form>
    </div>, document.body)}
  </>;
}
