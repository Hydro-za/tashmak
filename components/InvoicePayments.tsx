'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { recordJobInvoicePayment } from '@/lib/actions';
import { fmtDate, money } from '@/lib/labels';
import { toast } from './ToastHost';

type Payment = { id: string; amount: number | string; method: string; reference?: string | null; note?: string | null; received_at: string };

const METHOD: Record<string, string> = { cash: 'Cash', eft: 'Bank transfer', card: 'Card', other: 'Other' };

export default function InvoicePayments({ invoiceId, jobId, total, paid, credited, balance, payments }: {
  invoiceId: string; jobId: string | null; total: number; paid: number; credited: number; balance: number; payments: Payment[];
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(balance > 0 ? balance.toFixed(2) : '');
  const [method, setMethod] = useState<'cash' | 'eft' | 'card' | 'other'>('eft');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || value > balance + 0.01) {
      toast('Enter an amount up to the outstanding balance.', 'bad');
      return;
    }
    setPending(true);
    try {
      const result = await recordJobInvoicePayment(invoiceId, jobId, value, method, reference.trim(), note.trim());
      if (!result.ok) {
        toast(result.error || 'Could not record the payment.', 'bad');
        return;
      }
      toast('Payment recorded');
      setReference('');
      setNote('');
      router.refresh();
    } catch {
      toast('Could not reach the server. Nothing was changed — please try again.', 'bad');
    } finally {
      setPending(false);
    }
  }

  const history = [...(payments || [])].sort((a, b) => new Date(b.received_at).getTime() - new Date(a.received_at).getTime());
  return <section className="card invoice-payments" aria-labelledby="invoice-payments-title">
    <div className="hd">
      <h2 id="invoice-payments-title">Payment tracking</h2>
      <span className={'badge ' + (balance <= 0.01 ? 'b-accepted' : 'b-sent')}>{balance <= 0.01 ? 'Paid in full' : 'Balance due'}</span>
    </div>
    <div className="invoice-payment-summary">
      <div><span className="lbl">Invoice total</span><b>{money(total)}</b></div>
      <div><span className="lbl">Paid to date</span><b>{money(paid)}</b></div>
      <div><span className="lbl">Credits issued</span><b>{money(credited)}</b></div>
      <div><span className="lbl">Outstanding</span><b>{money(balance)}</b></div>
    </div>
    {balance > 0.01 && <form className="invoice-payment-form" onSubmit={submit}>
      <h3>Record a payment</h3>
      <div className="invoice-payment-fields">
        <div className="field"><label htmlFor="invoice-payment-amount">Amount received</label><input id="invoice-payment-amount" type="number" inputMode="decimal" min="0.01" max={balance.toFixed(2)} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></div>
        <div className="field"><label htmlFor="invoice-payment-method">Method</label><select id="invoice-payment-method" value={method} onChange={e => setMethod(e.target.value as typeof method)}><option value="eft">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></div>
        <div className="field"><label htmlFor="invoice-payment-reference">Reference</label><input id="invoice-payment-reference" value={reference} onChange={e => setReference(e.target.value)} maxLength={160} placeholder="Bank or receipt reference" /></div>
        <div className="field"><label htmlFor="invoice-payment-note">Note</label><input id="invoice-payment-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Optional" /></div>
      </div>
      <button className="btn primary" type="submit" disabled={pending}>{pending ? 'Recording…' : 'Record payment'}</button>
    </form>}
    <div className="invoice-payment-history">
      <h3>Payment history</h3>
      {!history.length ? <p className="muted">No payments recorded yet.</p> : <div className="tblwrap"><table className="tbl"><thead><tr><th>Date</th><th>Method</th><th>Reference / note</th><th className="r">Amount</th></tr></thead><tbody>{history.map(payment => <tr key={payment.id}>
        <td data-label="Date">{fmtDate(payment.received_at)}</td>
        <td data-label="Method">{METHOD[payment.method] || 'Other'}</td>
        <td data-label="Reference / note">{[payment.reference, payment.note].filter(Boolean).join(' · ') || '—'}</td>
        <td data-label="Amount" className="r">{money(Number(payment.amount))}</td>
      </tr>)}</tbody></table></div>}
    </div>
  </section>;
}
