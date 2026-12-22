import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePerm } from '@/lib/session';
import { Top } from '@/components/ui';
import ActionButton from '@/components/ActionButton';
import DeleteInvoiceButton from '@/components/DeleteInvoiceButton';
import InvoiceDocActions, { InvoiceDetailsButton } from '@/components/InvoiceDocActions';
import InvoicePayments from '@/components/InvoicePayments';
import { cancelJobInvoice, markJobInvoiceSent, recordJobInvoicePayment } from '@/lib/actions';
import { invoiceState } from '@/components/JobInvoicePanel';
import { money, fmtDate, fmtDateTime, invoiceTitle, invoiceTerms } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function ManualInvoicePage({ params: paramsPromise }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await paramsPromise;
  const { sb, user } = await requirePerm('sales.manage');
  const [{ data: invoice, error }, { data: settings, error: settingsError }] = await Promise.all([
    sb.from('job_invoices').select('*,job_invoice_payments(id,amount,method,reference,note,received_at)').eq('id', invoiceId).eq('kind', 'manual').maybeSingle(),
    sb.from('system_settings').select('key,value').in('key', ['business','invoices']),
  ]);
  if (error || settingsError) throw new Error('Could not load this invoice. Refresh and try again.');
  if (!invoice) notFound();
  const [{ data: customer, error: customerError }] = await Promise.all([
    sb.from('customers').select('id,name,company,contact_name,email,phone,cell,address,vat_number').eq('id', invoice.customer_id).maybeSingle(),
  ]);
  if (customerError) throw new Error('Could not load the invoice customer.');
  const pick = (key: string) => (settings || []).find((row: any) => row.key === key)?.value || {};
  const business = pick('business'), invoiceSettings = pick('invoices'), snapshot = invoice.source_snapshot || {}, totals = snapshot.quote_totals || {};
  const state = invoiceState(invoice), items = Array.isArray(snapshot.items) ? snapshot.items : [];
  const title = invoiceTitle(business, invoice);
  return <div className="page-invoices">
    <Top title={'Invoice ' + invoice.invoice_number} sub={[customer?.company || customer?.name || invoice.customer_name, snapshot.reference].filter(Boolean).join(' · ')}>
      <Link href="/invoices" className="btn">← Invoices</Link>
      {customer && <Link href={'/customers/' + customer.id} className="btn">Customer statement</Link>}
    </Top>
    <section className="card noprint manual-invoice-status">
      <div><span className="muted">Status</span><br/><b>{invoice.status === 'cancelled' ? 'Cancelled' : state.label}</b></div>
      <div><span className="muted">Total</span><br/><b>{money(invoice.verified_total)}</b></div>
      <div><span className="muted">Due</span><br/><b>{invoice.due_date ? fmtDate(invoice.due_date) : '—'}</b></div>
      <div className="manual-invoice-actions">
        {invoice.status === 'ready_for_invoice' && <ActionButton className="btn primary" label="Mark as sent" pendingLabel="Saving…" action={markJobInvoiceSent} args={[invoice.id]} successText="Invoice marked as sent" confirmText={'Mark invoice ' + invoice.invoice_number + ' as sent?'} />}
        {state.step === 'sent' && <ActionButton className="btn primary" label={'Mark paid · ' + money(state.balance)} pendingLabel="Saving…" action={recordJobInvoicePayment} args={[invoice.id, null, state.balance, 'other', '', 'Marked paid in Tashmak']} successText="Invoice marked as paid" confirmText={'Confirm the customer has paid ' + money(state.balance) + '.'} />}
        {invoice.status === 'ready_for_invoice' && state.paid <= 0.01 && <ActionButton className="btn danger" label="Cancel invoice" pendingLabel="Cancelling…" action={cancelJobInvoice} args={[invoice.id]} askNote={'Cancel invoice ' + invoice.invoice_number + '?'} noteRequired successText="Invoice cancelled" />}
        {invoice.status !== 'cancelled' && <InvoiceDetailsButton invoice={invoice} />}
        {user.id === 'e90cdcef-3a98-4c10-afd5-eada0129210d' && <DeleteInvoiceButton id={invoice.id} number={invoice.invoice_number} after="/invoices" />}
        <InvoiceDocActions key={invoice.id + ':' + invoice.invoice_number + ':' + (invoice.recipient_email || '') + ':' + invoice.due_date} data={{ invoice, customer, quote: null, business, settings: invoiceSettings, deposits: [] }} canEmail={invoice.status === 'ready_for_invoice' || invoice.status === 'invoice_sent'} />
      </div>
      {invoice.sent_at && <small className="muted">Sent {fmtDateTime(invoice.sent_at)}{invoice.emailed_to ? ' · emailed to ' + invoice.emailed_to : ''}</small>}
    </section>
    {invoice.status === 'invoice_sent' && <>
      <InvoicePayments invoiceId={invoice.id} jobId={null} total={Number(invoice.verified_total || 0)} paid={state.paid} balance={state.balance} payments={invoice.job_invoice_payments || []} />
    </>}
    <article className="qdoc">
      <header className="hdr"><div><img className="logo" src={business.logo || '/brand/logo.png'} alt="" /><b>{business.name || 'Tashmak Design & Print'}</b><div className="small">{business.address}{business.phone ? '\n' + business.phone : ''}{business.email ? ' · ' + business.email : ''}{business.vatNo ? '\nVAT No: ' + business.vatNo : ''}</div></div>
        <div style={{textAlign:'right'}}><h1>{title}</h1><b>{invoice.invoice_number}</b><div className="small">Invoice date: {fmtDate(invoice.prepared_at)}{'\n'}Due date: {invoice.due_date ? fmtDate(invoice.due_date) : '—'}{snapshot.reference ? '\nReference: ' + snapshot.reference : ''}</div></div></header>
      <section><b>Bill to</b><div><b>{customer?.company || customer?.name || invoice.customer_name}</b></div><div className="small">{[customer?.contact_name ? 'Attn: ' + customer.contact_name : '', customer?.address, customer?.vat_number ? 'VAT no. ' + customer.vat_number : '', customer?.phone || customer?.cell, customer?.email].filter(Boolean).join('\n')}</div></section>
      <table><thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Total</th></tr></thead><tbody>{items.flatMap((line: any, index: number) => { const fee = Number(line.item?.calc?.designFeeCharge || 0); return [<tr key={index}><td data-label="Description"><b>{line.product_name}</b>{line.description && <div className="small">{line.description}</div>}{line.item?.specText && <div className="small">{line.item.specText}</div>}</td><td className="r" data-label="Qty">{Number(line.quantity)}</td><td className="r" data-label="Unit price">{money(line.unit_price)}</td><td className="r" data-label="Total">{money(Number(line.line_total) - fee)}</td></tr>, ...(fee > 0 ? [<tr key={index + '-fee'}><td colSpan={3}>Design fee</td><td className="r">{money(fee)}</td></tr>] : [])]; })}</tbody></table>
      <div className="tot">{totals.gross != null && <div><span>Items</span><span>{money(totals.gross)}</span></div>}{Number(totals.lineDiscounts || 0) > 0 && <div><span>Line discounts</span><span>-{money(totals.lineDiscounts)}</span></div>}{Number(totals.quoteDiscount || 0) > 0 && <div><span>Invoice discount</span><span>-{money(totals.quoteDiscount)}</span></div>}{Number(totals.minOrderAdjustment || 0) > 0 && <div><span>Minimum order adjustment</span><span>{money(totals.minOrderAdjustment)}</span></div>}<div><span>Subtotal</span><span>{money(totals.subtotal)}</span></div>{totals.vatEnabled && <div><span>VAT {totals.vatRate}% ({totals.vatMode === 'inclusive' ? 'included' : 'added'})</span><span>{money(totals.vat)}</span></div>}<div className="g"><span>Total due</span><span>{money(invoice.verified_total)}</span></div></div>
      {snapshot.notes && <section style={{marginTop:14}}><b>Notes / payment instructions</b><div className="small">{snapshot.notes}</div></section>}
      {invoiceTerms(invoiceSettings, invoice) && <section style={{marginTop:14}}><b>Payment terms</b><div className="small">{invoiceTerms(invoiceSettings, invoice)}</div></section>}
      {invoiceSettings.bankName && <section style={{marginTop:14}}><b>Banking details</b><div className="small">{[['Bank',invoiceSettings.bankName],['Account holder',invoiceSettings.accountHolder],['Account number',invoiceSettings.accountNumber],['Branch code',invoiceSettings.branchCode],['Account type',invoiceSettings.accountType]].filter(([,v])=>v).map(([k,v])=>k+': '+v).join('\n')}{'\n'}Reference: {invoice.invoice_number}</div></section>}
    </article>
  </div>;
}
