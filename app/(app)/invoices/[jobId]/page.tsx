import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePerm } from '@/lib/session';
import { Top } from '@/components/ui';
import JobInvoicePanel, { liveInvoice, invoiceState } from '@/components/JobInvoicePanel';

export const dynamic = 'force-dynamic';

export default async function JobInvoicePage({ params: paramsPromise, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ doc?: string }> }) {
  const { jobId } = await paramsPromise;
  const { doc } = await searchParams;
  const { sb } = await requirePerm('sales.manage');
  const { data: job, error } = await sb.from('jobs').select('id,number,title,status,customer_name,customer_id,quote_id,fulfilment,fulfilled_at').eq('id', jobId).maybeSingle();
  if (error) throw new Error('Could not load this job.');
  if (!job) notFound();
  const back = <><Link href="/invoices" className="btn">← Invoices</Link><Link href={'/jobs/' + job.id} className="btn">Job {job.number}</Link>{job.customer_id && <Link href={'/customers/' + job.customer_id} className="btn">Customer account & statement</Link>}</>;

  const [snap, completion, inv, cust, quote, settings] = await Promise.all([
    sb.rpc('invoice_job_snapshot', { p_job_id: job.id }),
    sb.from('job_accounting_completions').select('completed_at').eq('job_id', job.id).maybeSingle(),
    sb.from('job_invoices').select('*, job_invoice_payments(id,amount,method,reference,note,received_at),job_invoice_credit_notes(id,credit_note_number,amount,vat_amount,reason,issued_at,issued_by,voided_at,void_reason)').eq('job_id', job.id).order('version', { ascending: false }),
    job.customer_id ? sb.from('customers').select('name,company,contact_name,email,phone,cell,address,vat_number').eq('id', job.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    job.quote_id ? sb.from('quotes').select('number,reference,quote_date,payment_terms,deposit_percent').eq('id', job.quote_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
  ]);
  if (snap.error || completion.error || inv.error || cust.error || quote.error || settings.error) throw new Error('Could not load the invoice for this job. Refresh and try again.');
  const setting = (k: string) => (settings.data || []).find((x: any) => x.key === k)?.value || {};

  const list = inv.data || [];
  const shown = [liveInvoice(list, 'deposit'), liveInvoice(list, 'final')].filter(Boolean).find((d: any) => d.id === doc) || liveInvoice(list, 'final') || liveInvoice(list, 'deposit');
  const title = shown ? (shown.kind === 'deposit' ? 'Deposit invoice ' : 'Invoice ') + shown.invoice_number : 'Invoice · ' + job.number;
  return <>
    <Top title={title} sub={<>{shown ? invoiceState(shown).label + ' · ' : ''}{job.customer_name}</>}>{back}</Top>
    <JobInvoicePanel selected={doc} snapshot={snap.data} completion={completion.data} invoices={inv.data || []} jobStatus={job.status} customer={cust.data} quote={quote.data} job={job} business={setting('business')} settings={setting('invoices')} />
  </>;
}
