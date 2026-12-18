import Link from 'next/link';
import ClickableTableRow from '@/components/ClickableTableRow';
import { requirePerm } from '@/lib/session';
import { Top, Empty } from '@/components/ui';
import { orIlike } from '@/lib/search';
export const dynamic = 'force-dynamic';
export default async function Customers({ searchParams: searchParamsPromise }: { searchParams: Promise<{ q?: string; archived?: string; limit?: string }> }) {
  const searchParams = await searchParamsPromise;
  const me = await requirePerm('customers.view', 'customers.manage'); const sb = me.sb;
  const LIMIT = Math.min(Math.max(Number(searchParams.limit) || 300, 300), 3000);
  let query = sb.from('customers').select('id,name,company,contact_name,phone,cell,email,archived_at').order('name').limit(LIMIT);
  query = searchParams.archived ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
  const match = orIlike(searchParams.q || '', ['name', 'company', 'contact_name', 'phone', 'cell', 'email']);
  if (match) query = query.or(match);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load customers: ${error.message}`);
  const rows = data || [];
  return (<div className="page-customers">
    <Top title="Customers">{me.can('customers.manage') && <Link href="/customers/new" className="btn primary">New customer</Link>}</Top>
    <form className="card customer-search-form"><div className="customer-search-control"><input type="search" name="q" defaultValue={searchParams.q || ''} placeholder="Search name, contact, phone or email" aria-label="Search customers" /><button className="btn" type="submit">Search</button></div></form>
    <div className="chips"><Link className={!searchParams.archived ? 'on' : ''} href="/customers">Active</Link><Link className={searchParams.archived ? 'on' : ''} href="/customers?archived=1">Archived</Link></div>
    {!rows.length ? <Empty text="No customers found." action={<Link className="btn primary" href="/customers/new">Add a customer</Link>} /> :
      <div className="card"><div className="tblwrap"><table className="tbl"><thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Email</th></tr></thead><tbody>{rows.map((c: any) => <ClickableTableRow key={c.id} href={'/customers/' + c.id} className="click"><td data-label="Name"><Link href={'/customers/' + c.id}><b>{c.name}</b></Link></td><td data-label="Contact">{c.contact_name || c.company}</td><td data-label="Phone">{c.phone || c.cell}</td><td data-label="Email">{c.email}</td></ClickableTableRow>)}</tbody></table></div></div>}
    {rows.length >= LIMIT && <p className="muted">Showing the first {rows.length} by name. Search to narrow, or <Link href={{ pathname: '/customers', query: { ...searchParams, limit: String(LIMIT + 300) } }}>show more</Link>.</p>}
  </div>);
}
