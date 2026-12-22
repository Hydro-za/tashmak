import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top, Empty } from '@/components/ui';
import { money, fmtDate } from '@/lib/labels';
import { invoiceState } from '@/components/JobInvoicePanel';
import LateReminder from '@/components/LateReminder';
import { bankRows, buildReminder } from '@/lib/reminder';

export const dynamic = 'force-dynamic';

const TABS = [['todo', 'To invoice'], ['sent', 'Sent · not paid'], ['late', 'Late'], ['paid', 'Paid'], ['all', 'All']] as const;
const TONE: Record<string, string> = { none: 'b-pending', review: 'b-rejected', created: 'b-converted', sent: 'b-sent', paid: 'b-accepted' };

export default async function InvoicesPage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const params = await searchParamsPromise;
  const { sb } = await requirePerm('sales.manage');
  const [{ data: invoices, error }, { data: ready, error: jobError }, { data: balances, error: balanceError }, { data: bankSetting }] = await Promise.all([
    sb.from('job_invoices').select('id,job_id,quote_id,quote_number,version,kind,status,invoice_number,due_date,customer_name,job_number,job_description,invoice_total,verified_total,prepared_at,sent_at,job_invoice_payments(amount)').order('prepared_at', { ascending: false }).limit(2000),
    sb.from('jobs').select('id,number,title,customer_name,updated_at').eq('status', 'ready_invoice').order('updated_at', { ascending: true }).limit(500),
    sb.rpc('customer_balances').gt('late', 0),
    sb.from('system_settings').select('value').eq('key', 'invoices').maybeSingle(),
  ]);
  if (error || jobError || balanceError) throw new Error('Could not load invoices. Refresh and try again.');

  // One row per invoice (a job's deposit and final are separate rows, latest version of each), plus jobs ready to invoice with no final yet.
  const latest = new Map<string, any>();
  // a deposit made from a quote before its job exists has no job yet: keyed and linked by its quote
  for (const r of invoices || []) { const k = r.kind === 'manual' ? 'manual-' + r.id : (r.job_id || 'quote-' + r.quote_id) + ':' + (r.kind || 'final'); const prev = latest.get(k); if (!prev || Number(r.version) > Number(prev.version)) latest.set(k, r); }
  const rows: any[] = [...latest.values()].filter(r => !['superseded', 'cancelled'].includes(r.status)).map(r => ({ key: r.id, job_id: r.job_id, href: r.kind === 'manual' ? '/invoices/manual/' + r.id : r.job_id ? '/invoices/' + r.job_id : '/quotes/' + r.quote_id + '/invoice', number: r.kind === 'manual' ? 'Manual invoice' : r.job_number || 'Quote ' + r.quote_number, invoice: r.invoice_number, deposit: r.kind === 'deposit', title: r.job_description, customer: r.customer_name, total: r.verified_total, due: r.due_date, date: r.sent_at || r.prepared_at, ...invoiceState(r) }));
  const hasFinal = new Set([...latest.values()].filter(r => (r.kind || 'final') === 'final' && r.status !== 'cancelled' && r.status !== 'superseded').map(r => r.job_id));
  for (const j of ready || []) if (!hasFinal.has(j.id)) rows.push({ key: j.id, job_id: j.id, href: '/invoices/' + j.id, number: j.number, title: j.title, customer: j.customer_name, total: null, date: j.updated_at, ...invoiceState(null) });

  const tab = TABS.some(([k]) => k === params.status) ? params.status! : 'todo';
  const term = (params.q || '').trim().toLowerCase();
  // To invoice holds everything the customer has not been sent yet
  const inTab = (r: any) => tab === 'all' || (tab === 'todo' ? ['none', 'review', 'created'].includes(r.step) : r.step === tab);
  const list = rows.filter(r => inTab(r) && (!term || [r.number, r.invoice, r.customer, r.title].join(' ').toLowerCase().includes(term)));
  const late = ((balances || []) as any[]).filter(a => !term || [a.name, ...a.invoices.map((i: any) => i.number)].join(' ').toLowerCase().includes(term)).map(a => ({ ...a, ...buildReminder(a) }));
  const bank = bankRows(bankSetting?.value);
  const count = (k: string) => k === 'late' ? balances?.length || 0 : rows.filter(r => k === 'all' || (k === 'todo' ? ['none', 'review', 'created'].includes(r.step) : r.step === k)).length;
  const outstanding = rows.filter(r => r.step === 'sent').reduce((s, r) => s + r.balance, 0);

  return <div className="page-invoices">
    <Top title="Invoices" sub="Create invoices directly or from saved quotes and jobs, then track payments."><Link href="/invoices/new" className="btn primary">New manual invoice</Link></Top>
    <div className="invoice-overview">
      <div><span className="lbl">To invoice</span><b>{count('todo')}</b></div>
      <div><span className="lbl">Sent, not paid</span><b>{count('sent')}</b></div>
      <div><span className="lbl">Outstanding</span><b>{money(outstanding)}</b></div>
    </div>
    <form className="invoice-search">
      <input name="q" type="search" defaultValue={params.q || ''} placeholder="Search invoice, job or customer" aria-label="Search invoices" />
      <input type="hidden" name="status" value={tab} />
      <button className="btn">Search</button>
    </form>
    <nav className="chips" aria-label="Invoice status">{TABS.map(([k, label]) => <Link key={k} className={tab === k ? 'on' : ''} href={{ pathname: '/invoices', query: { status: k, ...(params.q ? { q: params.q } : {}) } }}>{label}<span className="muted" style={{ marginLeft: 6 }}>{count(k)}</span></Link>)}</nav>
    {tab === 'late' ? <>
      <p className="muted">{late.length ? `${late.length} customer${late.length > 1 ? 's' : ''} · ${money(late.reduce((s, a) => s + a.due, 0))} late. Open one, check the email, then send it. Each customer can get one reminder a week.` : ''}</p>
      {!!late.length && !bank.length && <div className="alert warn">Your bank details are not saved, so they will be missing from the email. <Link href="/settings#invoices">Add them in Settings</Link></div>}
      {!late.length ? <Empty text={term ? 'No late customers match.' : 'No late invoices.'} /> : <div className="card invoice-rows">{late.map(a => <LateReminder key={a.customer_id} id={a.customer_id} name={a.name} email={a.email || ''} due={a.due} count={a.invoices.length} oldest={a.invoices[0].due} intro={a.intro} rows={a.rows} foot={a.foot} bank={bank} last={a.reminded_at} blocked={a.blocked} />)}</div>}
    </> : !list.length ? <Empty text={tab === 'todo' ? 'Nothing to invoice. Jobs appear here once collected or delivered, and invoices stay here until they are sent.' : 'No invoices match.'} action={tab === 'todo' ? <Link className="btn primary" href="/invoices/new">New manual invoice</Link> : <Link className="btn" href="/invoices?status=all">Show all invoices</Link>} /> :
      <div className="card invoice-rows">{list.map(r => <Link key={r.key} href={r.href} className="invoice-row">
        <div className="invoice-row-main"><b>{r.invoice ? (r.deposit ? 'Deposit ' : 'Invoice ') + r.invoice + ' · ' + r.number : r.number}</b><span className="muted">{[r.customer, r.title].filter(Boolean).join(' · ')}</span></div>
        <span className={'badge ' + (TONE[r.step] || '')}>{r.label}</span>
        <span className="invoice-row-total">{r.total == null ? <span className="muted">—</span> : money(r.total)}<small className="muted">{r.step === 'sent' ? 'Owing ' + money(r.balance) + (r.due ? ' · due ' + fmtDate(r.due) : '') : fmtDate(r.date)}</small></span>
      </Link>)}</div>}
  </div>;
}
