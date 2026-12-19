'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createJobInvoiceCreditNote, voidJobInvoiceCreditNote } from '@/lib/actions';
import { buildPdf } from '@/lib/quotePdf';
import { money, fmtDate } from '@/lib/labels';
import { toast } from './ToastHost';
import ActionButton from './ActionButton';
import { fallbackLogo } from './QuotePdfButtons';

type CreditNote = {
  id: string; credit_note_number: string; amount: number | string; vat_amount: number | string;
  reason: string; issued_at: string; voided_at?: string | null; void_reason?: string | null;
};

export default function InvoiceCreditNotes({ invoice, customer, quote, business, jobId }: {
  invoice: any; customer: any; quote: any; business: any; jobId: string | null;
}) {
  const router = useRouter();
  const notes = [...(invoice.job_invoice_credit_notes || [])] as CreditNote[];
  const active = notes.filter(n => !n.voided_at);
  const credited = active.reduce((sum, n) => sum + Number(n.amount || 0), 0);
  const creditedVat = active.reduce((sum, n) => sum + Number(n.vat_amount || 0), 0);
  const available = Math.max(0, Number(invoice.verified_total || 0) - credited);
  const vatAvailable = Math.max(0, Number(invoice.vat_amount || 0) - creditedVat);
  const [amount, setAmount] = useState('');
  const [vatAmount, setVatAmount] = useState('0.00');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [downloading, setDownloading] = useState('');

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const gross = Number(amount), vat = Number(vatAmount);
    if (!Number.isFinite(gross) || gross <= 0 || gross > available + 0.01) {
      toast('Enter a credit amount up to the amount still available to credit.', 'bad');
      return;
    }
    if (!Number.isFinite(vat) || vat < 0 || vat > gross || vat > vatAvailable + 0.01) {
      toast('Enter the correct VAT amount for this credit.', 'bad');
      return;
    }
    if (reason.trim().length < 3) {
      toast('Enter a reason for the credit note.', 'bad');
      return;
    }
    setPending(true);
    try {
      const result = await createJobInvoiceCreditNote(invoice.id, jobId, gross, vat, reason.trim());
      if (!result.ok) {
        toast(result.error || 'Could not issue the credit note.', 'bad');
        return;
      }
      toast('Credit note issued');
      setAmount('');
      setVatAmount('0.00');
      setReason('');
      router.refresh();
    } catch {
      toast('Could not reach the server. Nothing was changed — please try again.', 'bad');
    } finally {
      setPending(false);
    }
  }

  async function download(note: CreditNote) {
    if (downloading) return;
    setDownloading(note.id);
    try {
      const s = invoice.source_snapshot || {};
      const amount = Number(note.amount || 0);
      const vat = Number(note.vat_amount || 0);
      const net = Math.max(0, amount - vat);
      const biz = business?.logo ? business : { ...business, ...(await fallbackLogo()) };
      const pdf = await buildPdf({
        totals: { gross: amount, subtotal: net, vat, vatEnabled: vat > 0 || /VAT/i.test(invoice.vat_treatment || ''), vatRate: net > 0 ? vat / net : 0, total: amount, lineDiscounts: 0, quoteDiscount: 0, minOrderAdjustment: 0 },
        items: [{ product_name: 'Credit against invoice ' + invoice.invoice_number, description: note.reason, quantity: 1, unit_price: net, line_total: net, item: { calc: { productSubtotal: net } } }],
        customers: { name: customer?.company || customer?.name || invoice.customer_name },
      }, biz, {
        title: 'CREDIT NOTE',
        number: note.credit_note_number,
        detailsHeading: 'CREDIT NOTE DETAILS',
        detailRows: [['Issue date', fmtDate(note.issued_at)], ['Original invoice', invoice.invoice_number], ['Quote', s.quote_number || quote?.number || ''], ['Reference', quote?.reference || '']],
        billTo: [customer?.contact_name ? 'Attn: ' + customer.contact_name : '', customer?.address || '', customer?.vat_number ? 'VAT no. ' + customer.vat_number : '', customer?.phone || customer?.cell || '', customer?.email || ''],
        itemsHeading: 'Credit details',
        summaryHeading: 'Credit summary',
        sections: [['Reason', note.reason], ['Original invoice', invoice.invoice_number]],
        extraRows: [],
      });
      pdf.save(('Credit-note-' + note.credit_note_number + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-'));
    } catch {
      toast('Could not create the credit note PDF.', 'bad');
    } finally {
      setDownloading('');
    }
  }

  return <section className="card invoice-credit-notes" aria-labelledby="invoice-credit-notes-title">
    <div className="hd"><h2 id="invoice-credit-notes-title">Credit notes</h2><span className="badge b-pending">{money(credited)} applied</span></div>
    <p className="muted">Credits are linked to this invoice and appear on the customer statement. Issued notes stay in the history; void a note with a reason if it was entered incorrectly.</p>
    {available > 0.01 && <form className="invoice-credit-form" onSubmit={issue}>
      <h3>Issue a credit note</h3>
      <div className="invoice-credit-fields">
        <div className="field"><label htmlFor="credit-amount">Credit amount · incl. VAT</label><input id="credit-amount" type="number" inputMode="decimal" min="0.01" max={available.toFixed(2)} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /><small className="muted">Available to credit: {money(available)}</small></div>
        <div className="field"><label htmlFor="credit-vat">VAT amount included</label><input id="credit-vat" type="number" inputMode="decimal" min="0" max={Math.min(available, vatAvailable).toFixed(2)} step="0.01" value={vatAmount} onChange={e => setVatAmount(e.target.value)} required /><small className="muted">VAT still available: {money(vatAvailable)}</small></div>
        <div className="field invoice-credit-reason"><label htmlFor="credit-reason">Reason *</label><input id="credit-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Explain what is being credited" required /></div>
      </div>
      <button type="submit" className="btn primary" disabled={pending}>{pending ? 'Issuing…' : 'Issue credit note'}</button>
    </form>}
    {!notes.length ? <p className="muted">No credit notes have been issued for this invoice.</p> :
      <div className="invoice-credit-list">{[...notes].sort((a, b) => new Date(b.issued_at).getTime() - new Date(a.issued_at).getTime()).map(note =>
        <div className="invoice-credit-row" key={note.id}>
          <div className="invoice-credit-main"><b>{note.credit_note_number}</b><span className="muted">{fmtDate(note.issued_at)} · {note.reason}</span>{note.void_reason && <small className="muted">Voided: {note.void_reason}</small>}</div>
          <div className="invoice-credit-amount"><b>{money(Number(note.amount))}</b><small className="muted">VAT {money(Number(note.vat_amount))}{note.voided_at ? ' · Voided' : ''}</small></div>
          <div className="invoice-credit-actions">
            <button type="button" className="btn sm" onClick={() => void download(note)} disabled={!!downloading}>{downloading === note.id ? 'PDF…' : 'Download PDF'}</button>
            {!note.voided_at && <ActionButton className="btn sm danger" label="Void" pendingLabel="Voiding…" action={voidJobInvoiceCreditNote} args={[note.id, invoice.id, jobId]} askNote={'Void credit note ' + note.credit_note_number + '?'} noteRequired successText="Credit note voided" />}
          </div>
        </div>)}</div>}
  </section>;
}
