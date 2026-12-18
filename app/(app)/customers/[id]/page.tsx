import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, StatusBadge, JobStatus, DueFlag } from '@/components/ui';
import CustomerForm from '@/components/CustomerForm';
import ActionButton from '@/components/ActionButton';
import DeleteCustomerButton from '@/components/DeleteCustomerButton';
import { archiveRecord } from '@/lib/actions';
import { money, fmtDate } from '@/lib/labels';
export const dynamic = 'force-dynamic';
export default async function CustomerPage({ params: paramsPromise, searchParams: searchParamsPromise }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [params, searchParams] = await Promise.all([paramsPromise, searchParamsPromise]);
  const me = await requirePerm('customers.view', 'customers.manage'); const sb = me.sb; const canEdit = me.can('customers.manage');
  const { data: c, error: customerError } = await sb.from('customers').select('*').eq('id', params.id).maybeSingle();
  if (customerError) throw new Error(`Could not load this customer: ${customerError.message}`);
  if (!c) notFound();
  const [quoteResult, jobResult] = await Promise.all([
    sb.from('quotes').select('id,number,status,quote_date,total').eq('customer_id', c.id).order('created_at', { ascending: false }),
    sb.from('jobs').select('id,number,title,status,due_date,design_started_at,fulfilment,fulfilled_at,created_at').eq('customer_id', c.id).order('created_at', { ascending: false })]);
  if (quoteResult.error) throw new Error(`Could not load customer quotes: ${quoteResult.error.message}`);
  if (jobResult.error) throw new Error(`Could not load customer jobs: ${jobResult.error.message}`);
  const quotes = quoteResult.data, jobs = jobResult.data;
  const active = (jobs || []).filter((j: any) => !['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', 'cancelled'].includes(j.status));
  const done = (jobs || []).filter((j: any) => !active.includes(j));
  return (<>
    <Top title={c.name} sub={c.company}><Link href="/customers" className="btn">← Customers</Link>{me.isOwner && <Link href={'/quotes/new?customer=' + c.id} className="btn primary">+ New quote</Link>}{canEdit && !searchParams.edit && <Link href={'?edit=1'} className="btn">Edit</Link>}
      {me.isOwner && <ActionButton className="btn ghost" label={c.archived_at ? 'Restore' : 'Archive'} action={archiveRecord} args={['customer', c.id, !c.archived_at]} confirmText={c.archived_at ? undefined : 'Archive this customer? Their history is kept.'} />}
      {me.isOwner && !quotes?.length && !jobs?.length && <DeleteCustomerButton id={c.id} name={c.name} />}</Top>
    {searchParams.edit && canEdit ? <CustomerForm c={c} /> : <div className="card customer-details">
      <dl className="cust-dl">
        <Row k="Contact person" v={c.contact_name} /><Row k="Telephone" v={c.phone && <a href={'tel:' + c.phone.replace(/\s/g, '')}>{c.phone}</a>} />
        <Row k="Cell / WhatsApp" v={c.cell && <a href={'tel:' + c.cell.replace(/\s/g, '')}>{c.cell}</a>} /><Row k="Email" v={c.email && <a href={'mailto:' + c.email}>{c.email}</a>} />
        <Row k="Postal / billing address" v={c.address} pre /><Row k="Delivery address" v={c.delivery_address} pre />
        <Row k="VAT number" v={c.vat_number} /><Row k="VAT type" v={c.vat_type} />
        {me.isOwner && <><Row k="Opening balance" v={c.opening_balance != null ? <>{money(c.opening_balance)}{c.opening_balance_date ? <span className="muted"> · {fmtDate(c.opening_balance_date)}</span> : null}</> : null} />
        <Row k="Credit limit" v={c.credit_limit != null ? money(c.credit_limit) : null} /></>}
        <Row k="Sales rep" v={c.sales_rep} /><Row k="Statements" v={c.statement_by} />
        <Row k="Electronic invoices" v={c.accepts_einvoices == null ? null : c.accepts_einvoices ? 'Accepted' : 'Not accepted'} />
      </dl>
      {c.notes && <div className="alert info" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}><b>Customer notes:</b> {c.notes}</div>}</div>}
    {me.isOwner && <div className="card"><h2>Quotes ({quotes?.length || 0})</h2>{(quotes || []).map((q: any) => <div className="linkrow" key={q.id}><Link href={'/quotes/' + q.id}><b>{q.number}</b> · {fmtDate(q.quote_date)}</Link><span><StatusBadge kind="quote" status={q.status} /> {money(q.total)}</span></div>) || null}{!quotes?.length && <p className="muted">No quotes yet.</p>}</div>}
    <div className="card"><h2>Active jobs ({active.length})</h2>{active.map((j: any) => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b> · {j.number} · due {fmtDate(j.due_date)} <DueFlag due={j.due_date} status={j.status} /></Link><JobStatus job={j} /></div>)}{!active.length && <p className="muted">None.</p>}</div>
    <div className="card"><h2>Completed work, collection & delivery ({done.length})</h2>{done.map((j: any) => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b>{j.fulfilled_at ? ` · ${j.fulfilment === 'delivery' ? 'delivered' : 'collected'} ${fmtDate(j.fulfilled_at)}` : ''}</Link><JobStatus job={j} /></div>)}{!done.length && <p className="muted">None yet.</p>}</div>
  </>);
}

function Row({ k, v, pre }: { k: string; v: any; pre?: boolean }) {
  return <div className="cust-row"><dt>{k}</dt><dd style={pre ? { whiteSpace: 'pre-wrap' } : undefined}>{v || <span className="muted">—</span>}</dd></div>;
}
