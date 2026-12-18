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

  if (!['ready_invoice', 'job_done'].includes(job.status)) return <>
    <Top title={'Invoice · ' + job.number} sub={job.customer_name}>{back}</Top>
    <div className="card"><p style={{ margin: 0 }}>This job is not ready to invoice yet. It can be invoiced once it has been collected or delivered.</p></div>
  </>;

  const [snap, completion, inv, cust, quote] = await Promise.all([
    sb.rpc('invoice_job_snapshot', { p_job_id: job.id }),
    sb.from('job_accounting_completions').select('completed_at').eq('job_id', job.id).maybeSingle(),
    sb.from('job_invoices').select('*, job_invoice_payments(id,amount,received_at)').eq('job_id', job.id).order('version', { ascending: false }).limit(1).maybeSingle(),
    job.customer_id ? sb.from('customers').select('name,company,contact_name,email,phone,cell,address,vat_number').eq('id', job.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    job.quote_id ? sb.from('quotes').select('number,reference,quote_date,payment_terms').eq('id', job.quote_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (snap.error || completion.error || inv.error || cust.error || quote.error) throw new Error('Could not load the invoice for this job. Refresh and try again.');

  return <>
    <Top title={'Invoice · ' + job.number} sub={job.customer_name}>{back}</Top>
    <JobInvoicePanel snapshot={snap.data} completion={completion.data} invoice={inv.data} jobStatus={job.status} customer={cust.data} quote={quote.data} job={job} />
  </>;
}
