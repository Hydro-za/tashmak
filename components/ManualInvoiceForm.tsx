'use client';
import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createManualInvoice } from '@/lib/actions';
import { money } from '@/lib/labels';
import { toast } from './ToastHost';

type Customer = { id: string; name: string; company?: string | null; email?: string | null };

export default function ManualInvoiceForm({ customers, defaultVatRate = 0, defaultVatEnabled = false, defaultDueDays = 7 }: { customers: Customer[]; defaultVatRate?: number; defaultVatEnabled?: boolean; defaultDueDays?: number }) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState('');
  const [lines, setLines] = useState([{ description: '', details: '', quantity: '1', unitPrice: '' }]);
  const [vatEnabled, setVatEnabled] = useState(defaultVatEnabled);
  const [vatRate, setVatRate] = useState(String(defaultVatRate));
  const [dueDate, setDueDate] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState(false);
  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
    const vat = vatEnabled ? Math.round(subtotal * Number(vatRate || 0)) / 100 : 0;
    return { subtotal, vat, total: subtotal + vat };
  }, [lines, vatEnabled, vatRate]);
  const setLine = (i: number, key: string, value: string) => setLines(prev => prev.map((line, n) => n === i ? { ...line, [key]: value } : line));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!customerId) { toast('Choose a customer.', 'bad'); return; }
    if (!lines.length || lines.some(l => !l.description.trim() || !(Number(l.quantity) > 0) || Number(l.unitPrice) < 0 || !Number.isFinite(Number(l.quantity)) || !Number.isFinite(Number(l.unitPrice)))) { toast('Complete each invoice line with a description, quantity and unit price.', 'bad'); return; }
    setPending(true);
    try {
      const result = await createManualInvoice({ customerId, lines: lines.map(l => ({ description: l.description.trim(), details: l.details.trim(), quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) })), vatEnabled, vatRate: vatEnabled ? Number(vatRate) : 0, dueDate, reference: reference.trim(), notes: notes.trim() });
      if (!result.ok) { toast(result.error || 'Could not create the invoice.', 'bad'); return; }
      const id = result.data?.id;
      if (!id) { toast('Invoice created, but its page could not be opened. Refresh the invoice list.', 'bad'); router.push('/invoices'); return; }
      toast('Invoice created');
      router.push('/invoices/manual/' + id);
      router.refresh();
    } catch { toast('Could not reach the server. Nothing was changed — please try again.', 'bad'); }
    finally { setPending(false); }
  }
  return <form className="card manual-invoice-form" onSubmit={submit}>
    <div className="grid g2">
      <div className="field"><label htmlFor="manual-customer">Customer *</label><select id="manual-customer" value={customerId} onChange={e => setCustomerId(e.target.value)} required><option value="">Choose a customer…</option>{customers.map(c => <option key={c.id} value={c.id}>{c.company && c.company !== c.name ? c.company + ' · ' + c.name : c.company || c.name}{c.email ? ' · ' + c.email : ''}</option>)}</select></div>
      <div className="field"><label htmlFor="manual-reference">Your reference</label><input id="manual-reference" value={reference} onChange={e => setReference(e.target.value)} maxLength={160} placeholder="Optional order or artwork reference" /></div>
      <div className="field"><label htmlFor="manual-due">Due date</label><input id="manual-due" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /><small className="muted">Leave blank to use the payment days set in Settings ({defaultDueDays} days).</small></div>
      <div className="field"><label className="manual-vat-toggle"><input type="checkbox" checked={vatEnabled} onChange={e => setVatEnabled(e.target.checked)} /> Charge VAT</label>{vatEnabled && <><label htmlFor="manual-vat-rate">VAT rate (%)</label><input id="manual-vat-rate" type="number" min="0" max="100" step="0.01" value={vatRate} onChange={e => setVatRate(e.target.value)} required /></>}</div>
    </div>
    <section className="manual-invoice-lines"><div className="hd"><h2>Invoice items</h2><button className="btn" type="button" onClick={() => setLines(prev => [...prev, { description: '', details: '', quantity: '1', unitPrice: '' }])}>Add line</button></div>
      {lines.map((line, i) => <div className="manual-invoice-line" key={i}>
        <div className="field"><label htmlFor={'manual-line-description-' + i}>Description *</label><input id={'manual-line-description-' + i} value={line.description} maxLength={240} onChange={e => setLine(i, 'description', e.target.value)} required /></div>
        <div className="field"><label htmlFor={'manual-line-details-' + i}>Details</label><input id={'manual-line-details-' + i} value={line.details} maxLength={500} onChange={e => setLine(i, 'details', e.target.value)} /></div>
        <div className="field"><label htmlFor={'manual-line-qty-' + i}>Qty</label><input id={'manual-line-qty-' + i} type="number" min="0.001" step="any" value={line.quantity} onChange={e => setLine(i, 'quantity', e.target.value)} required /></div>
        <div className="field"><label htmlFor={'manual-line-price-' + i}>{vatEnabled ? 'Unit price · excl. VAT' : 'Unit price'}</label><input id={'manual-line-price-' + i} type="number" min="0" step="0.01" value={line.unitPrice} onChange={e => setLine(i, 'unitPrice', e.target.value)} required /></div>
        <div className="manual-invoice-line-total"><span className="muted">Line total</span><b>{money((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}</b></div>
        {lines.length > 1 && <button type="button" className="btn ghost" aria-label={'Remove line ' + (i + 1)} onClick={() => setLines(prev => prev.filter((_, n) => n !== i))}>Remove</button>}
      </div>)}
    </section>
    <div className="field"><label htmlFor="manual-notes">Notes / payment instructions</label><textarea id="manual-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={3} /></div>
    <div className="manual-invoice-totals"><div><span>Subtotal</span><b>{money(totals.subtotal)}</b></div>{vatEnabled && <div><span>VAT ({Number(vatRate) || 0}%)</span><b>{money(totals.vat)}</b></div>}<div className="total"><span>Total due</span><b>{money(totals.total)}</b></div></div>
    <div style={{ display: 'flex', gap: 8, marginTop: 18 }}><button className="btn primary" disabled={pending || !customers.length}>{pending ? 'Creating invoice…' : 'Create invoice'}</button><button className="btn" type="button" onClick={() => router.push('/invoices')} disabled={pending}>Cancel</button></div>
    {!customers.length && <p className="muted">Add a customer before creating an invoice.</p>}
  </form>;
}
