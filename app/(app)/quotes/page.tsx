import Link from 'next/link';
import ClickableTableRow from '@/components/ClickableTableRow';
import { requirePerm } from '@/lib/session';
import { Top, StatusBadge, Empty } from '@/components/ui';
import { QUOTE_STATUS, money, fmtDate } from '@/lib/labels';
import { orIlike } from '@/lib/search';

export const dynamic = 'force-dynamic';
export default async function Quotes({ searchParams: searchParamsPromise }: { searchParams: Promise<{ q?: string; status?: string; archived?: string; limit?: string }> }) {
  const searchParams = await searchParamsPromise;
  const { sb } = await requirePerm('sales.manage');
  const LIMIT = Math.min(Math.max(Number(searchParams.limit) || 300, 300), 3000);
  let query = sb.from('quotes').select('id,number,status,sent_at,quote_date,valid_until,total,archived_at,customers(name,company),job_id').order('created_at', { ascending: false }).limit(LIMIT);
  if (searchParams.status && QUOTE_STATUS[searchParams.status]) query = query.eq('status', searchParams.status);
  query = searchParams.archived ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
  const custMatch = orIlike(searchParams.q || '', ['name', 'company']);
  if (custMatch) {
    const { data: cs } = await sb.from('customers').select('id').or(custMatch).limit(200);
    const numMatch = orIlike(searchParams.q || '', ['number'], (cs || []).length ? [`customer_id.in.(${(cs || []).map((c: any) => c.id).join(',')})`] : []);
    if (numMatch) query = query.or(numMatch);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Could not load quotes: ${error.message}`);
  const rows = data || [];
  const chip = (label: string, params: Record<string, string>, on: boolean) => <Link key={label} className={on ? 'on' : ''} href={{ pathname: '/quotes', query: { ...(searchParams.q ? { q: searchParams.q } : {}), ...params } }}>{label}</Link>;
  return (<div className="page-quotes">
    <Top title="Quotes"><Link href="/quotes/new" className="btn primary">New quote</Link></Top>
    <form className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input name="q" defaultValue={searchParams.q || ''} placeholder="Quote number or customer" style={{ flex: 1, minWidth: 200 }} />{searchParams.status && <input type="hidden" name="status" value={searchParams.status} />}<button className="btn">Search</button></form>
    <div className="chips">{chip('All', {}, !searchParams.status && !searchParams.archived)}{Object.entries(QUOTE_STATUS).map(([k, v]) => chip(v.label, { status: k }, searchParams.status === k))}{chip('Archived', { archived: '1' }, !!searchParams.archived)}</div>
    {!rows.length ? <Empty text="No quotes found." action={<Link className="btn primary" href="/quotes/new">Create a quote</Link>} /> :
      <div className="card"><div className="tblwrap"><table className="tbl"><thead><tr><th>Quote</th><th>Customer</th><th>Date</th><th>Valid until</th><th>Status</th><th className="r">Total</th></tr></thead><tbody>
        {rows.map((r: any) => <ClickableTableRow key={r.id} href={'/quotes/' + r.id} className="click"><td data-label="Quote"><Link href={'/quotes/' + r.id}><b>{r.number}</b></Link></td><td data-label="Customer">{r.customers?.name}{r.customers?.company ? <div className="muted">{r.customers.company}</div> : null}</td><td data-label="Date">{fmtDate(r.quote_date)}</td><td data-label="Valid until">{fmtDate(r.valid_until)}</td><td data-label="Status"><StatusBadge kind="quote" status={r.status} />{r.status === 'sent' && r.sent_at && <div className="muted">Waiting {Math.max(0, Math.floor((Date.now() - new Date(r.sent_at).getTime()) / 864e5))}d for reply</div>}</td><td className="r" data-label="Total">{money(r.total)}</td></ClickableTableRow>)}
      </tbody></table></div></div>}
    {rows.length >= LIMIT && <p className="muted">Showing the newest {rows.length}. <Link href={{ pathname: '/quotes', query: { ...searchParams, limit: String(LIMIT + 300) } }}>Show more</Link></p>}
  </div>);
}
