import Link from 'next/link';
import ActionButton from './ActionButton';
import { completeJobAccountingEntry, markJobInvoiceSent, saveJobInvoice, recordJobInvoicePayment } from '@/lib/actions';
import { money, fmtDate, fmtDateTime } from '@/lib/labels';

// Fields that must match the quote for an invoice record to still be current.
const snapshotFields = ['customer_name', 'job_number', 'job_title', 'quote_id', 'quote_number', 'sales_amount', 'vat_treatment', 'vat_amount', 'materials_cost', 'labour_cost', 'invoice_total', 'items'];

/** Invoice status for a job, used on the job page and the invoice list. */
export function invoiceState(invoice: any) {
  const paid = (invoice?.job_invoice_payments || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const balance = invoice ? Math.max(0, Number(invoice.verified_total || 0) - paid) : 0;
  const step = !invoice || ['cancelled', 'superseded'].includes(invoice.status) ? 'none'
    : invoice.status === 'needs_review' ? 'review'
    : invoice.status === 'ready_for_invoice' ? 'created'
    : balance <= 0.01 ? 'paid' : 'sent';
  const label = { none: 'Not invoiced yet', review: 'Needs checking', created: 'Invoice created', sent: 'Invoice sent · not paid', paid: 'Paid' }[step];
  return { step, label, paid, balance };
}

/**
 * Invoicing happens in the accounting system; Tashmak only records the steps:
 * created → sent → paid, then the job is completed once it has been handed over.
 */
export default function JobInvoicePanel({ snapshot, completion, invoice, jobStatus, customer, quote, job }: { snapshot: any; completion: any; invoice: any; jobStatus: string; customer?: any; quote?: any; job?: any }) {
  if (!snapshot) return <section className="card"><h2>Invoice</h2><p className="muted">The quote figures for this job could not be loaded. Refresh the page and check the quote.</p></section>;

  const done = jobStatus === 'job_done';
  const { step, paid, balance } = invoiceState(invoice);
  const current = !!invoice && snapshotFields.every(f => JSON.stringify(invoice.source_snapshot?.[f] ?? null) === JSON.stringify(snapshot[f] ?? null));
  const changed = !!invoice && !current && ['created', 'review'].includes(step);
  const items = (Array.isArray(snapshot.items) ? snapshot.items : []).filter((l: any) => l && (l.product_name || l.description));
  const total = Number(snapshot.invoice_total);
  // same rule save_job_invoice uses: a quote with calculation errors cannot be invoiced
  const errs = snapshot.quote_totals?.errors;
  const quoteOk = !(Array.isArray(errs) && errs.length) && snapshot.items_valid === true && Number(snapshot.item_count) > 0;
  const steps: [string, string, string | null][] = [
    ['created', 'Invoice created', invoice?.prepared_at && step !== 'none' ? fmtDateTime(invoice.prepared_at) : null],
    ['sent', 'Invoice sent', invoice?.sent_at ? fmtDateTime(invoice.sent_at) : null],
    ['paid', 'Paid', step === 'paid' ? money(paid) : null],
  ];
  const reached = (k: string) => ({ none: 0, review: 0, created: 1, sent: 2, paid: 3 } as any)[step] >= ({ created: 1, sent: 2, paid: 3 } as any)[k];

  return <section className="card invoice-panel">
    <div className="invoice-steps" role="list" aria-label="Invoice progress">
      {steps.map(([k, label, when], i) => <div key={k} role="listitem" className={'invoice-step' + (reached(k) ? ' done' : '')}>
        <span className="invoice-step-dot" aria-hidden="true">{reached(k) ? '✓' : i + 1}</span>
        <div><b>{label}</b><small>{when || (reached(k) ? 'Done' : 'Not yet')}</small></div>
      </div>)}
    </div>

    {done && <div className="alert ok"><b>Job completed.</b>{completion?.completed_at ? ' ' + fmtDateTime(completion.completed_at) : ''}</div>}
    {!quoteOk && !done && <div className="alert warn"><b>Fix the quote before invoicing.</b> Its saved figures have errors, so the invoice total cannot be trusted. {snapshot.quote_id && <Link href={'/quotes/' + snapshot.quote_id}>Open quote</Link>}</div>}
    {quoteOk && step === 'review' && !changed && <div className="alert warn"><b>Check the quote first.</b> {invoice.review_reason || 'The saved quote figures need checking.'} {snapshot.quote_id && <Link href={'/quotes/' + snapshot.quote_id}>Open quote</Link>}</div>}
    {changed && <div className="alert warn"><b>The quote changed after the invoice was created.</b> Update the invoice in your accounting system, then press Invoice created again.</div>}
    {step === 'sent' && !current && <div className="alert warn">The quote changed after this invoice was sent. Send the customer an updated invoice if needed.</div>}

    {!done && <div className="invoice-actions">
      {quoteOk && (step === 'none' || changed || (step === 'review' && current)) && <ActionButton className="btn primary" label="Invoice created" pendingLabel="Saving…" action={saveJobInvoice} args={[snapshot.job_id, snapshot.job_number, total]} successText="Invoice marked as created" confirmText={`Confirm the invoice for ${money(total)} has been created in your accounting system.`} />}
      {step === 'created' && current && <ActionButton className="btn primary" label="Invoice sent" pendingLabel="Saving…" action={markJobInvoiceSent} args={[invoice.id]} successText="Invoice marked as sent" confirmText="Confirm the invoice has been sent to the customer." />}
      {step === 'sent' && <ActionButton className="btn primary" label="Mark paid" pendingLabel="Saving…" action={recordJobInvoicePayment} args={[invoice.id, snapshot.job_id, balance, 'other', '', 'Marked paid in Tashmak']} successText="Invoice marked as paid" confirmText={`Confirm the customer has paid ${money(balance)}.`} />}
      {['sent', 'paid'].includes(step) && <ActionButton className="btn" label="Complete job" pendingLabel="Completing…" action={completeJobAccountingEntry} args={[snapshot.job_id, true, true]} successText="Job completed" confirmText="Complete this job? Only do this once the work has been collected by or delivered to the customer." />}
    </div>}

    <div className="invoice-details">
      <div>
        <span className="lbl">Bill to</span>
        <b>{customer?.company || customer?.name || snapshot.customer_name || '—'}</b>
        {(customer?.contact_name || (customer?.company && customer?.name)) && <span>Attn: {customer.contact_name || customer.name}</span>}
        {customer?.address && <span className="invoice-address">{customer.address}</span>}
        {customer?.vat_number && <span>VAT no. {customer.vat_number}</span>}
        {customer?.email && <a href={'mailto:' + customer.email}>{customer.email}</a>}
        {(customer?.phone || customer?.cell) && <span>{customer.phone || customer.cell}</span>}
        {!customer?.address && !customer?.email && <span className="muted">No address or email saved for this customer</span>}
      </div>
      <dl>
        <div><dt>Invoice reference</dt><dd>{snapshot.job_number}</dd></div>
        <div><dt>Quote</dt><dd>{snapshot.quote_id ? <Link href={'/quotes/' + snapshot.quote_id}>{quote?.number || snapshot.quote_number || 'Open quote'}</Link> : '—'}{quote?.quote_date ? <span className="muted"> · {fmtDate(quote.quote_date)}</span> : null}</dd></div>
        {quote?.reference && <div><dt>Customer reference</dt><dd>{quote.reference}</dd></div>}
        <div><dt>Job</dt><dd>{snapshot.job_title || job?.title || '—'}</dd></div>
        <div><dt>{job?.fulfilment === 'delivery' ? 'Delivered' : 'Collected'}</dt><dd>{job?.fulfilled_at ? fmtDate(job.fulfilled_at) : '—'}</dd></div>
        <div><dt>Payment terms</dt><dd>{quote?.payment_terms || '—'}</dd></div>
        <div><dt>VAT</dt><dd>{snapshot.vat_treatment || '—'}</dd></div>
      </dl>
    </div>

    {items.length ? <div className="tblwrap"><table className="tbl invoice-lines">
      <thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Total</th></tr></thead>
      <tbody>{items.map((l: any, i: number) => <tr key={l.id || i}>
        <td data-label="Item"><b>{l.product_name || 'Item'}</b>{l.description && <div className="muted">{l.description}</div>}</td>
        <td className="r" data-label="Qty">{l.quantity == null ? '—' : Number(l.quantity).toLocaleString('en-ZA')}</td>
        <td className="r" data-label="Unit price">{money(l.unit_price)}</td>
        <td className="r" data-label="Total">{money(l.line_total)}</td>
      </tr>)}</tbody>
    </table></div> : <div className="alert warn">This job's quote has no saved items. Check the quote before invoicing.</div>}

    <dl className="invoice-totals">
      <div><dt>Subtotal</dt><dd>{money(snapshot.sales_amount)}</dd></div>
      <div><dt>VAT{snapshot.vat_treatment ? ' · ' + snapshot.vat_treatment : ''}</dt><dd>{money(snapshot.vat_amount)}</dd></div>
      <div className="grand"><dt>Invoice total</dt><dd>{money(total)}</dd></div>
      {['sent', 'paid'].includes(step) && <div><dt>Outstanding</dt><dd>{money(balance)}</dd></div>}
    </dl>
    <p className="muted invoice-note">Invoices are made and sent in your accounting system. Tashmak only records each step.</p>
  </section>;
}
