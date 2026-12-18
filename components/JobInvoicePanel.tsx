import Link from 'next/link';
import ActionButton from './ActionButton';
import InvoiceDocActions, { CreateDepositInvoice } from './InvoiceDocActions';
import { completeJobAccountingEntry, createJobInvoice, markJobInvoiceSent, recordJobInvoicePayment } from '@/lib/actions';
import { money, fmtDate, fmtDateTime } from '@/lib/labels';

// Fields that must match the quote for an invoice to still be current.
const snapshotFields = ['customer_name', 'job_number', 'job_title', 'quote_id', 'quote_number', 'sales_amount', 'vat_treatment', 'vat_amount', 'materials_cost', 'labour_cost', 'invoice_total', 'items'];
const LIVE = ['ready_for_invoice', 'needs_review', 'invoice_sent'];
const TONE: Record<string, string> = { none: 'b-pending', review: 'b-rejected', created: 'b-converted', sent: 'b-sent', paid: 'b-accepted' };

/** Invoice status, used on the job page, the invoice list and here. */
export function invoiceState(invoice: any) {
  const paid = (invoice?.job_invoice_payments || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const balance = invoice ? Math.max(0, Number(invoice.verified_total || 0) - paid) : 0;
  const step = !invoice || ['cancelled', 'superseded'].includes(invoice.status) ? 'none'
    : invoice.status === 'needs_review' ? 'review'
    : invoice.status === 'ready_for_invoice' ? 'created'
    : balance <= 0.01 ? 'paid' : 'sent';
  const label = { none: 'Not invoiced yet', review: 'Needs checking', created: 'Not sent yet', sent: 'Sent · not paid', paid: 'Paid' }[step];
  return { step, label, paid, balance };
}

/** The live deposit or final invoice of a job (latest version, not cancelled or replaced). */
export function liveInvoice(invoices: any[], kind: 'deposit' | 'final') {
  return [...(invoices || [])].filter(i => (i.kind || 'final') === kind).sort((a, b) => b.version - a.version).find(i => LIVE.includes(i.status)) || null;
}

/**
 * Invoices are made here from the saved quote: an optional deposit invoice, then the final
 * invoice with the deposit deducted. Each can be downloaded as a PDF or emailed to the customer.
 */
export default function JobInvoicePanel({ snapshot, completion, invoices, jobStatus, customer, quote, job, business, settings }: { snapshot: any; completion: any; invoices: any[]; jobStatus: string; customer?: any; quote?: any; job?: any; business?: any; settings?: any }) {
  if (!snapshot) return <section className="card"><h2>Invoice</h2><p className="muted">The quote figures for this job could not be loaded. Refresh the page and check the quote.</p></section>;

  const done = jobStatus === 'job_done';
  const cancelled = jobStatus === 'cancelled';
  const deposit = liveInvoice(invoices, 'deposit');
  const final = liveInvoice(invoices, 'final');
  const current = (inv: any) => !!inv && snapshotFields.every(f => JSON.stringify(inv.source_snapshot?.[f] ?? null) === JSON.stringify(snapshot[f] ?? null));
  const items = (Array.isArray(snapshot.items) ? snapshot.items : []).filter((l: any) => l && (l.product_name || l.description));
  const total = Number(snapshot.invoice_total);
  // same rule create_job_invoice uses: a quote with calculation errors cannot be invoiced
  const errs = snapshot.quote_totals?.errors;
  const quoteOk = !(Array.isArray(errs) && errs.length) && snapshot.items_valid === true && Number(snapshot.item_count) > 0 && total > 0;
  const depositAmount = deposit && ['ready_for_invoice', 'invoice_sent'].includes(deposit.status) ? Number(deposit.verified_total) : 0;
  const outstanding = [deposit, final].filter(i => i?.status === 'invoice_sent').reduce((s, i) => s + invoiceState(i).balance, 0);
  const pdfData = (inv: any) => ({
    invoice: inv, customer, quote, business, settings,
    deposits: inv.kind === 'final' && Number(inv.deducted) > 0 && deposit ? [{ number: deposit.invoice_number, amount: Number(inv.deducted) }] : [],
  });

  const doc = (inv: any) => {
    const st = invoiceState(inv);
    const isCurrent = current(inv);
    const made = !!inv.due_date; // invoices recorded before Tashmak made them have no due date and no PDF
    const isDeposit = inv.kind === 'deposit';
    const canUpdate = !done && quoteOk && ['created', 'review'].includes(st.step) && (!isCurrent || st.step === 'review') && (!isDeposit || !final) && (isDeposit || jobStatus === 'ready_invoice');
    return <div className="invoice-doc" key={inv.id}>
      <div className="invoice-doc-head">
        <div><span className="lbl">{isDeposit ? 'Deposit invoice' : 'Invoice'}</span><b>{inv.invoice_number}</b></div>
        <span className={'badge ' + (TONE[st.step] || '')}>{st.label}</span>
      </div>
      <dl className="invoice-doc-figs">
        <div><dt>{isDeposit ? 'Deposit' + (inv.deposit_percent ? ' · ' + Number(inv.deposit_percent) + '%' : '') : Number(inv.deducted) > 0 ? 'Balance after deposit' : 'Amount'}</dt><dd>{money(inv.verified_total)}</dd></div>
        <div><dt>Due</dt><dd>{inv.due_date ? fmtDate(inv.due_date) : '—'}</dd></div>
        <div><dt>Sent</dt><dd>{inv.sent_at ? fmtDateTime(inv.sent_at) : 'Not yet'}{inv.emailed_to && <small className="muted">Emailed to {inv.emailed_to}</small>}</dd></div>
        <div><dt>{st.step === 'paid' ? 'Paid' : 'Owing'}</dt><dd>{money(st.step === 'paid' ? st.paid : inv.status === 'invoice_sent' ? st.balance : inv.verified_total)}</dd></div>
      </dl>
      {st.step === 'created' && !isCurrent && <div className="alert warn"><b>The quote changed after this invoice was made.</b> {canUpdate ? 'Press Update invoice before sending it. It keeps the same number.' : isDeposit && final ? 'The final invoice already deducts this deposit. Cancel the final invoice to change the deposit.' : 'Check the quote.'}</div>}
      {st.step === 'review' && <div className="alert warn"><b>Check this invoice.</b> {inv.review_reason || 'The saved quote figures need checking.'}</div>}
      {inv.status === 'invoice_sent' && !isCurrent && <div className="alert warn">The quote changed after this invoice was sent. Send the customer a corrected invoice if needed.</div>}
      {!made && <p className="muted invoice-note">Recorded before invoices were made in Tashmak, so there is no PDF.</p>}
      <div className="invoice-actions">
        {made && (inv.status === 'invoice_sent' || (st.step === 'created' && isCurrent)) && <InvoiceDocActions data={pdfData(inv)} canEmail={!done || inv.status === 'invoice_sent'} />}
        {canUpdate && <ActionButton className="btn primary" label="Update invoice" pendingLabel="Updating…" action={createJobInvoice} args={[snapshot.job_id, inv.kind || 'final', isDeposit ? Number(inv.deposit_percent) || null : null]} successText="Invoice updated" />}
        {st.step === 'created' && isCurrent && <ActionButton className="btn" label="Mark as sent" pendingLabel="Saving…" action={markJobInvoiceSent} args={[inv.id]} successText="Invoice marked as sent" confirmText={`Mark invoice ${inv.invoice_number} as sent? Use this when you gave it to the customer another way, for example on WhatsApp.`} />}
        {st.step === 'sent' && <ActionButton className="btn primary" label="Mark paid" pendingLabel="Saving…" action={recordJobInvoicePayment} args={[inv.id, snapshot.job_id, st.balance, 'other', '', 'Marked paid in Tashmak']} successText="Invoice marked as paid" confirmText={`Confirm the customer has paid ${money(st.balance)} on invoice ${inv.invoice_number}.`} />}
      </div>
    </div>;
  };

  return <section className="card invoice-panel">
    {done && <div className="alert ok"><b>Job completed.</b>{completion?.completed_at ? ' ' + fmtDateTime(completion.completed_at) : ''}</div>}
    {cancelled && <div className="alert warn">This job was cancelled.</div>}
    {!quoteOk && !done && <div className="alert warn"><b>Fix the quote before invoicing.</b> Its saved figures have errors, so an invoice cannot be made from it. {snapshot.quote_id && <Link href={'/quotes/' + snapshot.quote_id}>Open quote</Link>}</div>}

    {(deposit || final) && <div className="invoice-docs">{deposit && doc(deposit)}{final && doc(final)}</div>}

    {!done && !cancelled && quoteOk && !final && <div className="invoice-create">
      {!deposit && <CreateDepositInvoice jobId={snapshot.job_id} total={total} defaultPercent={Number(settings?.depositPercent) || 50} />}
      {jobStatus === 'ready_invoice'
        ? <ActionButton className="btn primary" label={deposit ? 'Create final invoice' : 'Create invoice'} pendingLabel="Creating…" action={createJobInvoice} args={[snapshot.job_id, 'final', null]} successText="Invoice created"
            confirmText={deposit ? `Create the final invoice for ${money(total - depositAmount)}? That is the quote total of ${money(total)} less deposit ${deposit.invoice_number} of ${money(depositAmount)}.` : `Create the invoice for ${money(total)} from the saved quote?`} />
        : <p className="muted invoice-note">The final invoice can be made once the job has been collected or delivered.</p>}
    </div>}

    {!done && final?.status === 'invoice_sent' && <div className="invoice-actions">
      <ActionButton className="btn" label="Complete job" pendingLabel="Completing…" action={completeJobAccountingEntry} args={[snapshot.job_id, true, true]} successText="Job completed" confirmText="Complete this job? Only do this once the work has been collected by or delivered to the customer." />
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
        <div><dt>Job</dt><dd>{snapshot.job_number}{(snapshot.job_title || job?.title) ? ' · ' + (snapshot.job_title || job?.title) : ''}</dd></div>
        <div><dt>Quote</dt><dd>{snapshot.quote_id ? <Link href={'/quotes/' + snapshot.quote_id}>{quote?.number || snapshot.quote_number || 'Open quote'}</Link> : '—'}{quote?.quote_date ? <span className="muted"> · {fmtDate(quote.quote_date)}</span> : null}</dd></div>
        {quote?.reference && <div><dt>Customer reference</dt><dd>{quote.reference}</dd></div>}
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
      <div className="grand"><dt>Quote total</dt><dd>{money(total)}</dd></div>
      {depositAmount > 0 && <div><dt>Deposit {deposit.invoice_number}</dt><dd>-{money(depositAmount)}</dd></div>}
      {depositAmount > 0 && <div><dt>Balance to invoice</dt><dd>{money(Math.max(0, total - depositAmount))}</dd></div>}
      {outstanding > 0.01 && <div><dt>Outstanding</dt><dd>{money(outstanding)}</dd></div>}
    </dl>
    <p className="muted invoice-note">Invoice numbers continue from Sage. Set the next number, payment days and bank details in <Link href="/settings">Settings</Link>.</p>
  </section>;
}
