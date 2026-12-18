import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireOwner } from '@/lib/session';
import { Top } from '@/components/ui';
import JobInvoicePanel from '@/components/JobInvoicePanel';

export const dynamic = 'force-dynamic';

export default async function JobInvoicePage({ params: paramsPromise }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await paramsPromise;
  const { sb } = await requireOwner();
  const { data: job, error } = await sb.from('jobs').select('id,number,title,status,customer_name,customer_id,quote_id,fulfilment,fulfilled_at').eq('id', jobId).maybeSingle();
  if (error) throw new Error('Could not load this job.');
  if (!job) notFound();
  const back = <><Link href={'/jobs/' + job.id} className="btn">← Job {job.number}</Link><Link href="/invoices" className="btn">All invoices</Link></>;

  const [snap, completion, inv, cust, quote, settings] = await Promise.all([
    sb.rpc('invoice_job_snapshot', { p_job_id: job.id }),
    sb.from('job_accounting_completions').select('completed_at').eq('job_id', job.id).maybeSingle(),
    sb.from('job_invoices').select('*, job_invoice_payments(id,amount,received_at)').eq('job_id', job.id).order('version', { ascending: false }),
    job.customer_id ? sb.from('customers').select('name,company,contact_name,email,phone,cell,address,vat_number').eq('id', job.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    job.quote_id ? sb.from('quotes').select('number,reference,quote_date,payment_terms').eq('id', job.quote_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
  ]);
  if (snap.error || completion.error || inv.error || cust.error || quote.error || settings.error) throw new Error('Could not load the invoice for this job. Refresh and try again.');
  const setting = (k: string) => (settings.data || []).find((x: any) => x.key === k)?.value || {};

  return <>
    <Top title={'Invoice · ' + job.number} sub={job.customer_name}>{back}</Top>
    <JobInvoicePanel snapshot={snap.data} completion={completion.data} invoices={inv.data || []} jobStatus={job.status} customer={cust.data} quote={quote.data} job={job} business={setting('business')} settings={setting('invoices')} />
  </>;
}
