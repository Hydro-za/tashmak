import Link from 'next/link';
import ActionButton from './ActionButton';
import InvoiceDocActions, { CreateDepositInvoice, InvoiceDetailsButton } from './InvoiceDocActions';
import InvoicePayments from './InvoicePayments';
import InvoiceCreditNotes from './InvoiceCreditNotes';
import { cancelJobInvoice, completeJobAccountingEntry, createJobInvoice, createQuoteDepositInvoice, markJobInvoiceSent, recordJobInvoicePayment } from '@/lib/actions';
import { money, fmtDate, fmtDateTime, invoiceTitle } from '@/lib/labels';

// Fields that must match the quote for an invoice to still be current.
const snapshotFields = ['customer_name', 'job_number', 'job_title', 'quote_id', 'quote_number', 'sales_amount', 'vat_treatment', 'vat_amount', 'materials_cost', 'labour_cost', 'invoice_total', 'items'];
const LIVE = ['ready_for_invoice', 'needs_review', 'invoice_sent'];
const TONE: Record<string, string> = { none: 'b-pending', review: 'b-rejected', created: 'b-converted', sent: 'b-sent', paid: 'b-accepted' };

/** Invoice status, used on the job page, the invoice list and here. */
export function invoiceState(invoice: any) {
  const paid = (invoice?.job_invoice_payments || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const credited = (invoice?.job_invoice_credit_notes || []).filter((c: any) => !c.voided_at).reduce((s: number, c: any) => s + Number(c.amount || 0), 0);
  const balance = invoice ? Math.max(0, Number(invoice.verified_total || 0) - paid - credited) : 0;
  const step = !invoice || ['cancelled', 'superseded'].includes(invoice.status) ? 'none'
    : invoice.status === 'needs_review' ? 'review'
    : invoice.status === 'ready_for_invoice' ? 'created'
    : balance <= 0.01 ? 'paid' : 'sent';
  const label = step === 'paid' && credited > 0 ? (paid > 0 ? 'Settled with credit' : 'Credited in full') : { none: 'Not invoiced yet', review: 'Needs checking', created: 'Not sent yet', sent: 'Sent · not paid', paid: 'Paid' }[step];
  return { step, label, paid, credited, balance };
}

/** The live deposit or final invoice of a job (latest version, not cancelled or replaced). */
export function liveInvoice(invoices: any[], kind: 'deposit' | 'final') {
  return [...(invoices || [])].filter(i => (i.kind || 'final') === kind).sort((a, b) => b.version - a.version).find(i => LIVE.includes(i.status)) || null;
}

const bankLines = (iv: any) => [['Bank', iv?.bankName], ['Account holder', iv?.accountHolder], ['Account number', iv?.accountNumber], ['Branch code', iv?.branchCode], ['Account type', iv?.accountType]]
  .filter(([, v]) => v && String(v).trim()).map(([k, v]) => k + ': ' + v);

/** The invoice as the customer sees it: the quote page layout, the same content as the PDF. */
function InvoicePaper({ s, title, number, rows, customer: c, extra, sections, business: b }: { s: any; title: string; number: string; rows: [string, string][]; customer: any; extra: [string, string, boolean?][]; sections: [string, string][]; business: any }) {
  const t = s.quote_totals || {};
  const items = (Array.isArray(s.items) ? s.items : []).filter((l: any) => l && (l.product_name || l.description));
  const attn = c?.company && c?.name && c.name !== c.company ? c.contact_name || c.name : c?.contact_name;
  return <div className="qdoc"><style>{`.qdoc .hdr{position:static!important;top:auto!important;z-index:auto!important;margin:0 0 22px!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:none!important;}`}</style>
    <div className="hdr"><div><img className="logo" src={b.logo || '/brand/logo.png'} alt="" /><div><b>{b.name}</b></div><div className="small">{b.address}{'\n'}{b.phone}{b.email ? ' · ' + b.email : ''}{b.vatNo ? '\nVAT No: ' + b.vatNo : ''}</div></div>
      <div style={{ textAlign: 'right' }}><h1>{title}</h1><div><b>{number}</b></div><div className="small">{rows.filter(([, v]) => v).map(([k, v]) => k + ': ' + v).join('\n')}</div></div></div>
    <div className="small"><b>Bill to</b></div><div><b>{c?.company || c?.name || s.customer_name}</b></div>
    <div className="small">{[attn ? 'Attn: ' + attn : '', c?.address, c?.vat_number ? 'VAT no. ' + c.vat_number : '', c?.phone || c?.cell, c?.email].filter(Boolean).join('\n')}</div>
    <table><thead><tr><th style={{ width: 30 }}>#</th><th>Description</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Discount</th><th className="r">Total</th></tr></thead><tbody>
      {items.flatMap((it: any, i: number) => { const cc = it.item?.calc || {}; const fee = Number(cc.designFeeCharge || 0); const productTotal = Number.isFinite(Number(cc.productSubtotal)) ? Number(cc.productSubtotal) : Number(it.line_total || 0) - fee; return [<tr key={i}><td data-label="#">{i + 1}</td><td data-label="Description"><b>{it.product_name}</b>{it.description ? <div>{it.description}</div> : null}<div className="small">{it.item?.specText}</div></td><td className="r" data-label="Qty">{Number(it.quantity)}</td><td className="r" data-label="Unit price">{money(it.unit_price)}</td><td className="r" data-label="Discount">{cc.discountAmount > 0 ? '-' + money(cc.discountAmount) : '—'}</td><td className="r" data-label="Total">{money(productTotal)}</td></tr>, ...(fee > 0 ? [<tr key={i + '-fee'}><td></td><td colSpan={4}>Design fee</td><td className="r">{money(fee)}</td></tr>] : [])]; })}
    </tbody></table>
    <div className="tot"><div><span>Items</span><span>{money(t.gross)}</span></div>{t.lineDiscounts > 0 && <div><span>Line discounts</span><span>-{money(t.lineDiscounts)}</span></div>}{t.quoteDiscount > 0 && <div><span>Discount</span><span>-{money(t.quoteDiscount)}</span></div>}{t.minOrderAdjustment > 0 && <div><span>Minimum order adjustment</span><span>{money(t.minOrderAdjustment)}</span></div>}
      <div><span>Subtotal{t.vatEnabled ? ' (excl. VAT)' : ''}</span><span>{money(t.subtotal)}</span></div>{t.vatEnabled && <div><span>VAT {t.vatRate}%</span><span>{money(t.vat)}</span></div>}
      <div className={extra.length ? '' : 'g'}><span>Total{t.vatEnabled ? ' (incl. VAT)' : ''}</span><span>{money(t.total)}</span></div>
      {extra.map(([k, v, g], i) => <div key={i} className={g ? 'g' : ''}><span>{k}</span><span>{v}</span></div>)}</div>
    {sections.filter(([, v]) => v).map(([k, v]) => <div key={k} style={{ marginTop: 14 }}><b>{k}</b><div className="small">{v}</div></div>)}
  </div>;
}

/**
 * A job's invoices, laid out like a quote: PDF, status, then the invoice itself.
 * An optional deposit invoice comes first, then the final invoice with the deposit deducted.
 * Before a job exists (snapshot without job_id) it shows an accepted quote's deposit invoice only.
 */
export default function JobInvoicePanel({ snapshot, completion, invoices, jobStatus, customer, quote, job, business, settings, selected }: { snapshot: any; completion: any; invoices: any[]; jobStatus: string; customer?: any; quote?: any; job?: any; business?: any; settings?: any; selected?: string }) {
  if (!snapshot) return <section className="card"><h2>Invoice</h2><p className="muted">The quote figures for this job could not be loaded. Refresh the page and check the quote.</p></section>;

  const biz = business || {};
  const quoteStage = !snapshot.job_id; // deposit made from an accepted quote; Start job moves it onto the job
  const done = jobStatus === 'job_done';
  const cancelled = jobStatus === 'cancelled';
  const deposit = liveInvoice(invoices, 'deposit');
  const final = liveInvoice(invoices, 'final');
  const docs = [deposit, final].filter(Boolean) as any[];
  const inv = docs.find(d => d.id === selected) || final || deposit;
  const current = (i: any) => !!i && snapshotFields.every(f => JSON.stringify(i.source_snapshot?.[f] ?? null) === JSON.stringify(snapshot[f] ?? null));
  const total = Number(snapshot.invoice_total);
  // same rule create_job_invoice uses: a quote with calculation errors cannot be invoiced
  const errs = snapshot.quote_totals?.errors;
  const quoteOk = !(Array.isArray(errs) && errs.length) && snapshot.items_valid === true && Number(snapshot.item_count) > 0 && total > 0;
  const depositAmount = deposit && ['ready_for_invoice', 'invoice_sent'].includes(deposit.status) ? Number(deposit.verified_total) : 0;
  const taxTitle = invoiceTitle(biz, null);
  const canCreate = !done && !cancelled && quoteOk && !final && !(quoteStage && deposit);
  const defaultPercent = Number(quote?.deposit_percent) || Number(settings?.depositPercent) || 50;
  const quoteLink = snapshot.quote_id ? <Link href={'/quotes/' + snapshot.quote_id} className="btn">Quote {quote?.number || snapshot.quote_number} →</Link> : null;

  let body: React.ReactNode = null;
  if (inv) {
    const s = inv.source_snapshot || {};
    const st = invoiceState(inv);
    const isCurrent = current(inv);
    const made = !!inv.due_date; // invoices recorded before Tashmak made them have no due date and no PDF
    const isDeposit = inv.kind === 'deposit';
    const deducted = inv.kind === 'final' && Number(inv.deducted) > 0 && deposit ? [{ number: deposit.invoice_number, amount: Number(inv.deducted) }] : [];
    const bank = bankLines(settings);
    const canUpdate = !done && quoteOk && ['created', 'review'].includes(st.step) && (!isCurrent || st.step === 'review') && (!isDeposit || !final) && (isDeposit || jobStatus === 'ready_invoice');
    const update = quoteStage ? { action: createQuoteDepositInvoice, args: [snapshot.quote_id, Number(inv.deposit_percent) || null] } : { action: createJobInvoice, args: [snapshot.job_id, inv.kind || 'final', isDeposit ? Number(inv.deposit_percent) || null : null] };
    body = <>
      {made && (inv.status === 'invoice_sent' || (st.step === 'created' && isCurrent)) && <div className="card noprint">
        <InvoiceDocActions key={inv.id + ':' + inv.invoice_number + ':' + (inv.recipient_email || '') + ':' + inv.due_date} data={{ invoice: inv, customer, quote, business, settings, deposits: deducted }} canEmail={!done || inv.status === 'invoice_sent'} />
        <p className="muted" style={{ marginBottom: 0 }}>Send the PDF to the customer on WhatsApp or email it from here, then record payment below.</p>
      </div>}
      <div className="card noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b>Status</b><span className={'badge ' + (TONE[st.step] || '')}>{st.label}</span>
        {canUpdate && <ActionButton className="btn primary" label="Update invoice" pendingLabel="Updating…" action={update.action} args={update.args} successText="Invoice updated" />}
        {st.step === 'created' && isCurrent && <ActionButton className="btn primary" label="Mark as sent" pendingLabel="Saving…" action={markJobInvoiceSent} args={[inv.id]} successText="Invoice marked as sent" confirmText={`Mark invoice ${inv.invoice_number} as sent? Use this when you gave it to the customer another way, for example on WhatsApp.`} />}
        {st.step === 'sent' && <ActionButton className="btn primary" label={'Mark paid · ' + money(st.balance)} pendingLabel="Saving…" action={recordJobInvoicePayment} args={[inv.id, snapshot.job_id || null, st.balance, 'other', '', 'Marked paid in Tashmak']} successText="Invoice marked as paid" confirmText={`Confirm the customer has paid ${money(st.balance)} on invoice ${inv.invoice_number}.`} />}
        {!done && inv === final && final.status === 'invoice_sent' && <ActionButton className="btn" label="Complete job" pendingLabel="Completing…" action={completeJobAccountingEntry} args={[snapshot.job_id, true, true]} successText="Job completed" confirmText="Complete this job? Only do this once the work has been collected by or delivered to the customer." />}
        {made && <InvoiceDetailsButton invoice={inv} />}
        {quoteStage && st.paid <= 0 && <ActionButton className="btn danger sm" label="Cancel invoice" pendingLabel="Cancelling…" action={cancelJobInvoice} args={[inv.id]} askNote={`Cancel deposit invoice ${inv.invoice_number}?`} noteRequired successText="Invoice cancelled" />}
        {quoteLink}
        {inv.sent_at && <span className="muted">Sent {fmtDateTime(inv.sent_at)}{inv.emailed_to ? ' to ' + inv.emailed_to : ''}</span>}
        {st.step === 'paid' && <span className="muted">Paid {money(st.paid)}</span>}
        {inv.recipient_email && <span className="muted">Emails go to {inv.recipient_email}</span>}
      </div>
      {inv.status === 'invoice_sent' && <>
        <InvoicePayments invoiceId={inv.id} jobId={snapshot.job_id || null} total={Number(inv.verified_total || 0)} paid={st.paid} credited={st.credited} balance={st.balance} payments={inv.job_invoice_payments || []} />
        <InvoiceCreditNotes invoice={inv} customer={customer} quote={quote} business={business} jobId={snapshot.job_id || null} />
      </>}
      {st.step === 'created' && !isCurrent && <div className="alert warn noprint"><b>The quote changed after this invoice was made.</b> {canUpdate ? 'Press Update invoice before sending it. It keeps the same number.' : isDeposit && final ? 'The final invoice already deducts this deposit. Cancel the final invoice to change the deposit.' : 'Check the quote.'}</div>}
      {st.step === 'review' && <div className="alert warn noprint"><b>Check this invoice.</b> {inv.review_reason || 'The saved quote figures need checking.'}</div>}
      {inv.status === 'invoice_sent' && !isCurrent && <div className="alert warn noprint">The quote changed after this invoice was sent. Send the customer a corrected invoice if needed.</div>}
      {made
        ? <InvoicePaper s={s} business={biz} customer={customer} title={invoiceTitle(biz, inv)} number={inv.invoice_number}
            rows={[['Invoice date', fmtDate(inv.prepared_at)], ['Due date', fmtDate(inv.due_date)], ['Job', inv.job_number || s.job_number || ''], ['Quote', s.quote_number || ''], ['Your reference', quote?.reference || '']]}
            extra={isDeposit ? [['Deposit due (' + Number(inv.deposit_percent) + '%)', money(inv.verified_total), true]]
              : deducted.length ? [...deducted.map(d => ['Less deposit (' + d.number + ')', '-' + money(d.amount)] as [string, string]), ['Balance due', money(inv.verified_total), true]] : []}
            sections={[['Banking details', bank.length ? [...bank, 'Reference: ' + inv.invoice_number].join('\n') : ''], ['Payment terms', isDeposit ? 'Payment due by ' + fmtDate(inv.due_date) + '.' : '']]} />
        : <div className="card"><p className="muted" style={{ margin: 0 }}>Invoice {inv.invoice_number} ({money(inv.verified_total)}) was recorded before invoices were made in Tashmak, so it has no invoice document or PDF.</p></div>}
    </>;
  }

  return <>
    {done && <div className="alert ok noprint"><b>Job completed.</b>{completion?.completed_at ? ' ' + fmtDateTime(completion.completed_at) : ''}</div>}
    {cancelled && <div className="alert warn noprint">This job was cancelled.</div>}
    {!quoteOk && !done && <div className="alert warn noprint"><b>Fix the quote before invoicing.</b> Its saved figures have errors, so an invoice cannot be made from it. {snapshot.quote_id && <Link href={'/quotes/' + snapshot.quote_id}>Open quote</Link>}</div>}

    {docs.length > 1 && <div className="chips noprint" style={{ marginBottom: 14 }}>{docs.map(d => <Link key={d.id} href={'?doc=' + d.id} scroll={false} className={'chip' + (d === inv ? ' on' : '')}>{d.kind === 'deposit' ? 'Deposit ' : 'Invoice '}{d.invoice_number} · {invoiceState(d).label}</Link>)}</div>}

    {canCreate && <div className="card noprint">
      <h2 style={{ marginTop: 0 }}>{quoteStage ? 'Deposit invoice' : deposit ? 'Final invoice' : 'New invoice'}</h2>
      <div className="invoice-create">
        {!deposit && <CreateDepositInvoice jobId={snapshot.job_id || null} quoteId={snapshot.quote_id} total={total} defaultPercent={defaultPercent} />}
        {quoteStage ? <p className="muted invoice-note">The final invoice is made on the job, once the work has been collected or delivered. It deducts this deposit.</p>
        : jobStatus === 'ready_invoice'
          ? <ActionButton className="btn primary" label={deposit ? 'Create final invoice' : 'Create invoice'} pendingLabel="Creating…" action={createJobInvoice} args={[snapshot.job_id, 'final', null]} successText="Invoice created"
              confirmText={deposit ? `Create the final invoice for ${money(total - depositAmount)}? That is the quote total of ${money(total)} less deposit ${deposit.invoice_number} of ${money(depositAmount)}.` : `Create the invoice for ${money(total)} from the saved quote?`} />
          : <p className="muted invoice-note">The final invoice can be made once the job has been collected or delivered.</p>}
        {!inv && quoteLink}
      </div>
      <p className="muted invoice-note" style={{ marginTop: 10 }}>Invoices are made from the saved quote. Numbers continue from Sage; set the next number, payment days and bank details in <Link href="/settings">Settings</Link>.</p>
    </div>}

    {body}

    {!inv && quoteOk && <><p className="muted noprint" style={{ margin: '4px 0 10px' }}>Preview from the saved quote. The invoice number and dates are set when it is created.</p>
      <InvoicePaper s={snapshot} business={biz} customer={customer} title={taxTitle} number="Not created yet"
        rows={[['Job', snapshot.job_number || ''], ['Quote', snapshot.quote_number || ''], ['Your reference', quote?.reference || '']]} extra={[]}
        sections={[['Banking details', bankLines(settings).join('\n')]]} /></>}
  </>;
}
