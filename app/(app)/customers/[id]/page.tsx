import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, StatusBadge, JobStatus, DueFlag } from '@/components/ui';
import CustomerForm from '@/components/CustomerForm';
import ActionButton from '@/components/ActionButton';
import DeleteCustomerButton from '@/components/DeleteCustomerButton';
import { archiveRecord } from '@/lib/actions';
import { money, fmtDate } from '@/lib/labels';
import StatementPanel from '@/components/StatementPanel';
import { loadSage, loadAppInvoices, statementTx } from '@/lib/statementData';
export const dynamic = 'force-dynamic';
export default async function CustomerPage({ params: paramsPromise, searchParams: searchParamsPromise }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [params, searchParams] = await Promise.all([paramsPromise, searchParamsPromise]);
  const me = await requirePerm('customers.view', 'customers.manage'); const sb = me.sb; const canEdit = me.can('customers.manage');
  const { data: c, error: customerError } = await sb.from('customers').select('*').eq('id', params.id).maybeSingle();
  if (customerError) throw new Error(`Could not load this customer: ${customerError.message}`);
  if (!c) notFound();
  const [quoteResult, jobResult, sageResult] = await Promise.all([
    sb.from('quotes').select('id,number,status,quote_date,total,is_test').eq('customer_id', c.id).order('created_at', { ascending: false }),
    sb.from('jobs').select('id,number,title,status,due_date,design_started_at,fulfilment,fulfilled_at,created_at,is_test,quote_id').eq('customer_id', c.id).order('created_at', { ascending: false }),
    me.can('sales.manage') ? loadSage(sb, c.id) : Promise.resolve({ data: [], error: null })]);
  if (quoteResult.error) throw new Error(`Could not load customer quotes: ${quoteResult.error.message}`);
  if (sageResult.error) throw new Error(`Could not load past invoices: ${sageResult.error.message}`);
  const sage = (sageResult.data || []) as any[];
  if (jobResult.error) throw new Error(`Could not load customer jobs: ${jobResult.error.message}`);
  const quotes = quoteResult.data, jobs = jobResult.data;
  let statement: { tx: any[]; business: any; settings: any } | null = null;
  if (me.can('sales.manage')) {
    const [app, settings] = await Promise.all([loadAppInvoices(sb, jobs || [], quotes || [], c.id), sb.from('system_settings').select('key,value').in('key', ['business', 'invoices'])]);
    if (app.error) throw new Error(`Could not load customer invoices: ${app.error.message}`);
    if (settings.error) throw new Error(`Could not load business settings: ${settings.error.message}`);
    const setting = (k: string) => (settings.data || []).find((x: any) => x.key === k)?.value || {};
    statement = { tx: statementTx(sage, app.data || []), business: setting('business'), settings: setting('invoices') };
  }
  const active = (jobs || []).filter((j: any) => !['completed', 'ready_collection', 'ready_delivery', 'collected', 'delivered', 'ready_invoice', 'cancelled'].includes(j.status));
  const done = (jobs || []).filter((j: any) => !active.includes(j));
  // opens the old quote as a new one at today's prices; nothing is saved until the new quote is
  const again = (quoteId: string | null) => me.can('sales.manage') && quoteId ? <Link href={'/quotes/' + quoteId + '/duplicate'} className="btn sm">Order again</Link> : null;
  return (<>
    <Top title={c.name} sub={c.company}><Link href="/customers" className="btn">← Customers</Link>{me.can('sales.manage') && <Link href={'/quotes/new?customer=' + c.id} className="btn primary">+ New quote</Link>}{canEdit && !searchParams.edit && <Link href={'?edit=1'} className="btn">Edit</Link>}
      {me.can('sales.manage') && <ActionButton className="btn ghost" label={c.archived_at ? 'Restore' : 'Archive'} action={archiveRecord} args={['customer', c.id, !c.archived_at]} confirmText={c.archived_at ? undefined : 'Archive this customer? Their history is kept.'} />}
      {me.can('sales.manage') && !quotes?.length && !jobs?.length && !sage.length && <DeleteCustomerButton id={c.id} name={c.name} />}</Top>
    {searchParams.edit && canEdit ? <CustomerForm c={c} /> : <div className="card customer-details">
      <dl className="cust-dl">
        <Row k="Contact person" v={c.contact_name} /><Row k="Telephone" v={c.phone && <a href={'tel:' + c.phone.replace(/\s/g, '')}>{c.phone}</a>} />
        <Row k="Cell / WhatsApp" v={c.cell && <a href={'tel:' + c.cell.replace(/\s/g, '')}>{c.cell}</a>} /><Row k="Email" v={c.email && <a href={'mailto:' + c.email}>{c.email}</a>} />
        <Row k="Postal / billing address" v={c.address} pre /><Row k="Delivery address" v={c.delivery_address} pre />
        <Row k="VAT number" v={c.vat_number} /><Row k="VAT type" v={c.vat_type} />
        {me.can('sales.manage') && <><Row k="Opening balance" v={c.opening_balance != null ? <>{money(c.opening_balance)}{c.opening_balance_date ? <span className="muted"> · {fmtDate(c.opening_balance_date)}</span> : null}</> : null} />
        <Row k="Credit limit" v={c.credit_limit != null ? money(c.credit_limit) : null} /></>}
        <Row k="Sales rep" v={c.sales_rep} /><Row k="Statements" v={c.statement_by} />
        <Row k="Electronic invoices" v={c.accepts_einvoices == null ? null : c.accepts_einvoices ? 'Accepted' : 'Not accepted'} />
      </dl>
      {c.notes && <div className="alert info" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}><b>Customer notes:</b> {c.notes}</div>}</div>}
    {me.can('sales.manage') && <div className="card"><h2>Quotes ({quotes?.length || 0})</h2>{(quotes || []).map((q: any) => <div className="linkrow" key={q.id}><Link href={'/quotes/' + q.id}><b>{q.number}</b> · {fmtDate(q.quote_date)}</Link><span className="row-end"><StatusBadge kind="quote" status={q.status} /> {money(q.total)}{again(q.id)}</span></div>) || null}{!quotes?.length && <p className="muted">No quotes yet. <Link href={'/quotes/new?customer=' + c.id}>Make the first quote</Link></p>}</div>}
    {statement && <StatementPanel customer={c} tx={statement.tx} business={statement.business} settings={statement.settings} />}
    {me.can('sales.manage') && sage.length > 0 && <SageHistory rows={sage} />}
    <div className="card"><h2>Active jobs ({active.length})</h2>{active.map((j: any) => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b> · {j.number} · due {fmtDate(j.due_date)} <DueFlag due={j.due_date} status={j.status} /></Link><span className="row-end"><JobStatus job={j} />{again(j.quote_id)}</span></div>)}{!active.length && <p className="muted">None.</p>}</div>
    <div className="card"><h2>Completed work, collection & delivery ({done.length})</h2>{done.map((j: any) => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.title || j.number}</b>{j.fulfilled_at ? ` · ${j.fulfilment === 'delivery' ? 'delivered' : 'collected'} ${fmtDate(j.fulfilled_at)}` : ''}</Link><span className="row-end"><JobStatus job={j} />{again(j.quote_id)}</span></div>)}{!done.length && <p className="muted">None yet.</p>}</div>
  </>);
}

function Row({ k, v, pre }: { k: string; v: any; pre?: boolean }) {
  return <div className="cust-row"><dt>{k}</dt><dd style={pre ? { whiteSpace: 'pre-wrap' } : undefined}>{v || <span className="muted">—</span>}</dd></div>;
}

function SageHistory({ rows }: { rows: any[] }) {
  const inv = rows.filter(r => r.kind === 'invoice' || r.kind === 'credit_note'), quotes = rows.filter(r => r.kind === 'quote'), rec = rows.filter(r => r.kind === 'receipt');
  const sum = (a: any[], k: string) => a.reduce((t, r) => t + Number(r[k] || 0), 0);
  const balance = sum(inv, 'total') - sum(rec, 'total'), unpaid = inv.filter(r => Number(r.outstanding) > 0);
  const list = (title: string, a: any[], right: (r: any) => any) => a.length > 0 && <details className="calc"><summary>{title} ({a.length})</summary>
    {a.map(r => <div className="linkrow" key={r.id}><div style={{ minWidth: 0 }}><b>{r.number}</b> · {fmtDate(r.doc_date)}{r.reference || r.description ? <span className="muted"> · {r.reference || r.description}</span> : null}</div><span>{right(r)}</span></div>)}</details>;
  return <div className="card"><h2>Past invoices</h2>
    <p className="muted" style={{ marginTop: 0 }}>Imported from your previous accounting records. Payments for these are tracked there, not in this app.</p>
    <dl className="cust-dl">
      <Row k="Past account balance" v={<b>{balance < 0 ? `${money(-balance)} in credit` : money(balance)}</b>} /><Row k="Unpaid past invoices" v={unpaid.length ? `${unpaid.length} · ${money(sum(unpaid, 'outstanding'))}` : 'None'} />
      <Row k="Invoiced (incl. credit notes)" v={money(sum(inv, 'total'))} /><Row k="Received" v={money(sum(rec, 'total'))} />
    </dl>
    {list('Unpaid invoices', unpaid, r => <>{money(r.outstanding)} owing{r.due_date ? ` · due ${fmtDate(r.due_date)}` : ''}</>)}
    {list('Invoices & credit notes', inv, r => <>{r.kind === 'credit_note' ? 'Credit note · ' : Number(r.outstanding) > 0 ? `${money(r.outstanding)} owing · ` : 'Paid · '}{money(r.total)}</>)}
    {list('Quotes', quotes, r => <>{r.status ? r.status + ' · ' : ''}{money(r.total)}</>)}
    {list('Receipts', rec, r => money(r.total))}
  </div>;
}
