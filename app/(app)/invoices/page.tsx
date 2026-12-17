import Link from 'next/link';
import { requireOwner } from '@/lib/session';
import { Top, Empty } from '@/components/ui';
import { money, fmtDate } from '@/lib/labels';
import { invoiceState } from '@/components/JobInvoicePanel';

export const dynamic = 'force-dynamic';

const TABS = [['todo', 'To invoice'], ['created', 'Created'], ['sent', 'Sent · not paid'], ['paid', 'Paid'], ['all', 'All']] as const;
const TONE: Record<string, string> = { none: 'b-pending', review: 'b-rejected', created: 'b-converted', sent: 'b-sent', paid: 'b-accepted' };

export default async function InvoicesPage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const params = await searchParamsPromise;
  const { sb } = await requireOwner();
  const [{ data: invoices, error }, { data: ready, error: jobError }] = await Promise.all([
    sb.from('job_invoices').select('id,job_id,version,status,customer_name,job_number,job_description,invoice_total,verified_total,prepared_at,sent_at,job_invoice_payments(amount)').order('prepared_at', { ascending: false }).limit(2000),
    sb.from('jobs').select('id,number,title,customer_name,updated_at').eq('status', 'ready_invoice').order('updated_at', { ascending: true }).limit(500),
  ]);
  if (error || jobError) throw new Error('Could not load invoices. Refresh and try again.');

  // One row per job: its latest invoice version, plus jobs ready to invoice that have none yet.
  const latest = new Map<string, any>();
  for (const r of invoices || []) { const prev = latest.get(r.job_id); if (!prev || Number(r.version) > Number(prev.version)) latest.set(r.job_id, r); }
  const rows: any[] = [...latest.values()].map(r => ({ job_id: r.job_id, number: r.job_number, title: r.job_description, customer: r.customer_name, total: r.invoice_total, date: r.sent_at || r.prepared_at, ...invoiceState(r) }));
  for (const j of ready || []) if (!latest.has(j.id)) rows.push({ job_id: j.id, number: j.number, title: j.title, customer: j.customer_name, total: null, date: j.updated_at, ...invoiceState(null) });

  const tab = TABS.some(([k]) => k === params.status) ? params.status! : 'todo';
  const term = (params.q || '').trim().toLowerCase();
  const inTab = (r: any) => tab === 'all' || (tab === 'todo' ? ['none', 'review'].includes(r.step) : r.step === tab);
  const list = rows.filter(r => inTab(r) && (!term || [r.number, r.customer, r.title].join(' ').toLowerCase().includes(term)));
  const count = (k: string) => rows.filter(r => k === 'all' || (k === 'todo' ? ['none', 'review'].includes(r.step) : r.step === k)).length;
  const outstanding = rows.filter(r => r.step === 'sent').reduce((s, r) => s + r.balance, 0);

  return <div className="page-invoices">
    <Top title="Invoices" sub="Invoices are made in your accounting system. Record each step here: created, sent and paid." />
    <div className="invoice-overview">
      <div><span className="lbl">To invoice</span><b>{count('todo')}</b></div>
      <div><span className="lbl">Sent, not paid</span><b>{count('sent')}</b></div>
      <div><span className="lbl">Outstanding</span><b>{money(outstanding)}</b></div>
    </div>
    <form className="invoice-search">
      <input name="q" type="search" defaultValue={params.q || ''} placeholder="Search job or customer" aria-label="Search invoices" />
      <input type="hidden" name="status" value={tab} />
      <button className="btn">Search</button>
    </form>
    <nav className="chips" aria-label="Invoice status">{TABS.map(([k, label]) => <Link key={k} className={tab === k ? 'on' : ''} href={{ pathname: '/invoices', query: { status: k, ...(params.q ? { q: params.q } : {}) } }}>{label}<span className="muted" style={{ marginLeft: 6 }}>{count(k)}</span></Link>)}</nav>
    {!list.length ? <Empty text={tab === 'todo' ? 'Nothing to invoice. Jobs appear here once they have been collected or delivered.' : 'No invoices match.'} /> :
      <div className="card invoice-rows">{list.map(r => <Link key={r.job_id} href={'/invoices/' + r.job_id} className="invoice-row">
        <div className="invoice-row-main"><b>{r.number}</b><span className="muted">{[r.customer, r.title].filter(Boolean).join(' · ')}</span></div>
        <span className={'badge ' + (TONE[r.step] || '')}>{r.label}</span>
        <span className="invoice-row-total">{r.total == null ? <span className="muted">—</span> : money(r.total)}<small className="muted">{r.step === 'sent' ? 'Owing ' + money(r.balance) : fmtDate(r.date)}</small></span>
      </Link>)}</div>}
  </div>;
}
