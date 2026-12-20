import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requirePerm } from '@/lib/session';
import { Top } from '@/components/ui';
import JobInvoicePanel, { liveInvoice, invoiceState } from '@/components/JobInvoicePanel';

export const dynamic = 'force-dynamic';

/** Deposit invoice of an accepted quote, before its job is started. Afterwards it lives on the job's invoice page. */
export default async function QuoteInvoicePage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const { id } = await paramsPromise;
  const { sb } = await requirePerm('sales.manage');
  const { data: q, error } = await sb.from('quotes').select('id,number,status,job_id,customer_id,reference,quote_date,payment_terms,payment_option,deposit_percent').eq('id', id).maybeSingle();
  if (error) throw new Error('Could not load this quote.');
  if (!q) notFound();
  if (q.job_id) redirect('/invoices/' + q.job_id);

  const [snap, inv, cust, settings] = await Promise.all([
    sb.rpc('invoice_quote_snapshot', { p_quote_id: q.id }),
    sb.from('job_invoices').select('*, job_invoice_payments(id,amount,method,reference,note,received_at),job_invoice_credit_notes(id,credit_note_number,amount,vat_amount,reason,issued_at,issued_by,voided_at,void_reason)').eq('quote_id', q.id).is('job_id', null).order('version', { ascending: false }),
    sb.from('customers').select('name,company,contact_name,email,phone,cell,address,vat_number').eq('id', q.customer_id).maybeSingle(),
    sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
  ]);
  if (snap.error || inv.error || cust.error || settings.error) throw new Error('Could not load the invoice for this quote. Refresh and try again.');
  const setting = (k: string) => (settings.data || []).find((x: any) => x.key === k)?.value || {};
  const list = inv.data || [];
  const shown = liveInvoice(list, 'deposit');
  const back = <><Link href="/invoices" className="btn">← Invoices</Link><Link href={'/quotes/' + q.id} className="btn">Quote {q.number}</Link>{q.customer_id && <Link href={'/customers/' + q.customer_id} className="btn">Customer account & statement</Link>}</>;

  if (!shown && q.status !== 'accepted') return <>
    <Top title={'Invoice · ' + q.number}>{back}</Top>
    <div className="alert warn">A deposit invoice can be made once the quote is accepted.</div>
  </>;
  return <>
    <Top title={shown ? 'Deposit invoice ' + shown.invoice_number : 'Deposit invoice · ' + q.number} sub={<>{shown ? invoiceState(shown).label + ' · ' : ''}{cust.data?.company || cust.data?.name}</>}>{back}</Top>
    <JobInvoicePanel snapshot={snap.data} completion={null} invoices={list} jobStatus="quote" customer={cust.data} quote={q} business={setting('business')} settings={setting('invoices')} />
  </>;
}
