'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { buildPdf } from '@/lib/quotePdf';
import { createJobInvoice, emailJobInvoice } from '@/lib/actions';
import ActionButton from './ActionButton';
import { money, fmtDate } from '@/lib/labels';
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
    title: business?.vatNo ? 'TAX INVOICE' : 'INVOICE',
    number: inv.invoice_number,
    detailsHeading: deposit ? 'DEPOSIT INVOICE' : 'INVOICE DETAILS',
    detailRows: [
      ['Invoice date', fmtDate(inv.prepared_at)],
      ['Due date', inv.due_date ? fmtDate(inv.due_date) : ''],
      ['Job', inv.job_number || s.job_number || ''],
      ['Quote', s.quote_number || ''],
      ['Your reference', quote?.reference || ''],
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
      ['Payment terms', [inv.due_date ? 'Payment due by ' + fmtDate(inv.due_date) + '.' : '', deposit ? '' : quote?.payment_terms].filter(Boolean).join('\n')],
    ],
  });
  return doc.output('blob');
}

const toBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });

/** Download the invoice PDF, or email it to the customer (which marks a new invoice as sent). */
export default function InvoiceDocActions({ data, canEmail }: { data: InvoicePdfData; canEmail: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'pdf' | 'email'>('');
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<string>(data.invoice.emailed_to || data.customer?.email || '');
  const fileName = ('Invoice-' + data.invoice.invoice_number + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-');

  async function download() {
    if (busy) return; setBusy('pdf');
    try {
      const url = URL.createObjectURL(await invoicePdf(data));
      const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { toast('Could not create the PDF. Please try again.', 'bad'); } finally { setBusy(''); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy('email');
    try {
      const r = await emailJobInvoice(data.invoice.id, to.trim(), await toBase64(await invoicePdf(data)));
      if (r.ok) { toast('Invoice emailed to ' + to.trim()); setOpen(false); router.refresh(); } else toast(r.error || 'Could not send the invoice', 'bad');
    } catch { toast('Could not send the invoice. Please try again.', 'bad'); } finally { setBusy(''); }
  }

  return <>
    <button type="button" className="btn" onClick={download} disabled={!!busy}>{busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}</button>
    {canEmail && !open && <button type="button" className="btn" onClick={() => setOpen(true)} disabled={!!busy}>{data.invoice.emailed_at ? 'Email again' : 'Email to customer'}</button>}
    {canEmail && open && <form className="invoice-email" onSubmit={send}>
      <input aria-label="Customer email" type="email" required value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" autoComplete="email" />
      <button className="btn primary" disabled={!!busy}>{busy === 'email' ? 'Sending…' : 'Send'}</button>
      <button type="button" className="btn ghost" onClick={() => setOpen(false)} disabled={!!busy}>Cancel</button>
    </form>}
  </>;
}

/** Deposit invoice with an editable percentage (default from Settings). */
export function CreateDepositInvoice({ jobId, total, defaultPercent }: { jobId: string; total: number; defaultPercent: number }) {
  const [pct, setPct] = useState(String(defaultPercent));
  const n = Number(pct);
  const valid = Number.isFinite(n) && n >= 1 && n <= 99;
  return <div className="invoice-deposit">
    <label>Deposit %<input type="number" min={1} max={99} step="any" inputMode="decimal" value={pct} onChange={e => setPct(e.target.value)} /></label>
    <ActionButton className="btn" label="Create deposit invoice" pendingLabel="Creating…" action={createJobInvoice} args={[jobId, 'deposit', n]} disabled={!valid} successText="Deposit invoice created"
      confirmText={valid ? `Create a ${n}% deposit invoice for ${money(Math.round(total * n) / 100)}?` : undefined} />
  </div>;
}
