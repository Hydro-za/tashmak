import Link from 'next/link';
import { requirePerm } from '@/lib/session';
import { Top } from '@/components/ui';
import { staffNames } from '@/lib/jobs';
import { JOB_STATUS, overdueDays, fmtDate, todaySA, money } from '@/lib/labels';
import { weeklyTotals, weeksBetween, saDay, monthlyTotals } from '@/lib/charts';
import { TrendChart, BarList } from '@/components/Charts';
import { quoteProfit } from '@/lib/profit';
export const dynamic = 'force-dynamic';
export default async function Reports({ searchParams: searchParamsPromise }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const searchParams = await searchParamsPromise;
  const me = await requirePerm('reports.view'); const sb = me.sb;
  const t = todaySA(); const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 30);
  const from = searchParams.from || d.toISOString().slice(0, 10), to = searchParams.to || t;
  const [jobsResult, names, invoiceResult] = await Promise.all([sb.from('jobs').select('id,number,title,customer_name,status,priority,due_date,created_at,completed_at,job_items(product_name,category_name),job_assignments(user_id,active),quote:quotes!jobs_quote_id_fkey(totals)').is('archived_at', null).limit(2000), staffNames(sb), me.isOwner ? sb.from('job_invoices').select('id,job_id,quote_id,kind,version,status,customer_name,verified_total,sales_amount,materials_cost,labour_cost,sent_at,source_snapshot,job_invoice_payments(amount),job_invoice_credit_notes(amount,vat_amount,issued_at,voided_at)').order('version', { ascending: false }).limit(1000) : Promise.resolve({ data: [], error: null })]);
  if (jobsResult.error) throw new Error(`Could not load report jobs: ${jobsResult.error.message}`);
  if (invoiceResult.error) throw new Error(`Could not load invoice report data: ${invoiceResult.error.message}`);
  // PostgREST caps a response at 1000 rows, so read the Sage tables page by page
  const allPages = async (query: () => any, what: string) => { const rows: any[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await query().range(i, i + 999); if (error) throw new Error(`Could not load ${what}: ${error.message}`); rows.push(...(data || [])); if (!data || data.length < 1000) return rows; } };
  const [sageDocs, sageLines] = me.isOwner ? await Promise.all([
    allPages(() => sb.from('sage_history').select('kind,doc_date,customer_name,total').in('kind', ['invoice', 'credit_note']).gte('doc_date', from).lte('doc_date', to).order('id'), 'past invoices'),
    allPages(() => sb.from('sage_sales_lines').select('item_code,description,total').gte('doc_date', from).lte('doc_date', to).order('id'), 'past product lines'),
  ]) : [[], []];
  const jobs = jobsResult.data;
  const all = jobs || []; const inRange = all.filter((j: any) => j.created_at.slice(0, 10) >= from && j.created_at.slice(0, 10) <= to);
  const completed = all.filter((j: any) => j.status === 'job_done' && j.completed_at && j.completed_at.slice(0, 10) >= from && j.completed_at.slice(0, 10) <= to);
  const days = completed.length ? completed.reduce((a: number, j: any) => a + (new Date(j.completed_at).getTime() - new Date(j.created_at).getTime()) / 86400000, 0) / completed.length : 0;
  const tally = (fn: (j: any) => string[]) => { const m: Record<string, number> = {}; inRange.forEach((j: any) => fn(j).forEach(k => { m[k] = (m[k] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const byStatus = tally(j => [JOB_STATUS[j.status]?.label || j.status]);
  const byProduct = tally(j => [...new Set<string>(j.job_items.map((i: any) => i.product_name))]);
  const byCat = tally(j => [...new Set<string>(j.job_items.map((i: any) => i.category_name || 'Other'))]);
  const byEmp = tally(j => [...new Set<string>(j.job_assignments.filter((a: any) => a.active).map((a: any) => names[a.user_id] || 'Unknown'))]);
  // jobs made in the period that are not cancelled, with the profit their quote saved, best first
  const jobProfits = inRange.filter((j: any) => j.status !== 'cancelled').map((j: any) => ({ j, p: quoteProfit(j.quote?.totals, []) })).filter((x: any) => x.p).sort((a: any, b: any) => b.p.profit - a.p.profit);
  const profitSum = jobProfits.reduce((a: number, x: any) => a + x.p.profit, 0), profitRevenue = jobProfits.reduce((a: number, x: any) => a + x.p.revenue, 0);
  const overdue = all.filter((j: any) => overdueDays(j.due_date, j.status) > 0);
  const latestInvoices = new Map<string, any>();
  // latest version of each job's deposit and final invoice (rows arrive newest version first)
  for (const invoice of invoiceResult.data || []) { const key = invoice.kind === 'manual' ? 'manual-' + invoice.id : (invoice.job_id || 'quote-' + invoice.quote_id) + ':' + (invoice.kind || 'final'); if (!latestInvoices.has(key)) latestInvoices.set(key, invoice); }
  const sentDateSA = (value: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  const sentInvoices = [...latestInvoices.values()].filter((invoice: any) => invoice.status === 'invoice_sent' && invoice.sent_at && sentDateSA(invoice.sent_at) >= from && sentDateSA(invoice.sent_at) <= to);
  const activeCredits = (invoice: any) => (invoice.job_invoice_credit_notes || []).filter((c: any) => !c.voided_at);
  const creditTotal = (invoice: any) => activeCredits(invoice).reduce((sum: number, c: any) => sum + Number(c.amount || 0), 0);
  const creditVat = (invoice: any) => activeCredits(invoice).reduce((sum: number, c: any) => sum + Number(c.vat_amount || 0), 0);
  const creditNotesInRange = [...latestInvoices.values()].filter((i: any) => i.status === 'invoice_sent').flatMap((i: any) =>
    activeCredits(i).filter((c: any) => sentDateSA(c.issued_at) >= from && sentDateSA(c.issued_at) <= to).map((c: any) => ({ invoice: i, credit: c })));
  const periodCreditTotal = creditNotesInRange.reduce((sum: number, x: any) => sum + Number(x.credit.amount || 0), 0);
  const invoicedTotal = sentInvoices.reduce((sum: number, invoice: any) => sum + Number(invoice.verified_total || 0), 0) - periodCreditTotal;
  const outstandingBalance = sentInvoices.reduce((sum: number, invoice: any) => sum + Math.max(0, Number(invoice.verified_total || 0) - (invoice.job_invoice_payments || []).reduce((paid: number, payment: any) => paid + Number(payment.amount || 0), 0) - creditTotal(invoice)), 0);
  const recordedCosts = sentInvoices.reduce((sum: number, invoice: any) => sum + Number(invoice.materials_cost || 0) + Number(invoice.labour_cost || 0), 0);
  const periodCreditNet = creditNotesInRange.reduce((sum: number, x: any) => sum + Number(x.credit.amount || 0) - Number(x.credit.vat_amount || 0), 0);
  const estimatedGrossProfit = sentInvoices.reduce((sum: number, invoice: any) => sum + Number(invoice.sales_amount || 0) - Number(invoice.materials_cost || 0) - Number(invoice.labour_cost || 0), 0) - periodCreditNet;
  const weeks = weeklyTotals([...sentInvoices.map((i: any) => ({ day: saDay(i.sent_at), value: Number(i.verified_total || 0) })), ...creditNotesInRange.map((x: any) => ({ day: saDay(x.credit.issued_at), value: -Number(x.credit.amount || 0) }))], Math.min(weeksBetween(from, to), 104), to);
  const salesRows = [...sageDocs.map((d: any) => ({ day: d.doc_date, value: Number(d.total) })), ...sentInvoices.map((i: any) => ({ day: sentDateSA(i.sent_at), value: Number(i.verified_total || 0) })), ...creditNotesInRange.map((x: any) => ({ day: sentDateSA(x.credit.issued_at), value: -Number(x.credit.amount || 0) }))];
  const salesTotal = salesRows.reduce((sum, r) => sum + r.value, 0);
  const months = monthlyTotals(salesRows, from, to);
  const sum = (pairs: [string, number][]) => { const m = new Map<string, [string, number]>(); for (const [name, v] of pairs) { const k = name.trim().toLowerCase(); const cur = m.get(k); m.set(k, [cur ? cur[0] : name.trim(), (cur ? cur[1] : 0) + v]); } return [...m.values()].filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10); };
  const topCustomers = sum([...sageDocs.map((d: any): [string, number] => [d.customer_name || 'Unknown', Number(d.total)]), ...sentInvoices.map((i: any): [string, number] => [i.customer_name || 'Unknown', Number(i.verified_total || 0)]), ...creditNotesInRange.map((x: any): [string, number] => [x.invoice.customer_name || 'Unknown', -Number(x.credit.amount || 0)])]);
  const topProducts = sum([...sageLines.map((l: any): [string, number] => [[l.item_code, l.description].filter(Boolean).join(' · '), Number(l.total)]), ...sentInvoices.flatMap((i: any) => i.kind === 'manual' ? (i.source_snapshot?.items || []).map((line: any): [string, number] => [line.product_name || 'Manual item', Number(line.line_total || 0)]) : [])]);
  const sageInvoiceCount = sageDocs.filter((d: any) => d.kind === 'invoice').length, creditCount = sageDocs.length - sageInvoiceCount;
  const ranked = (title: string, rows: [string, number][]) => <section className="card"><h2>{title}</h2><BarList rows={rows.slice(0, 8)} /></section>;
  const preset = (label: string, days: number) => { const f = new Date(t + 'T12:00:00Z'); f.setUTCDate(f.getUTCDate() - days); const fs = f.toISOString().slice(0, 10); return <Link key={label} href={{ pathname: '/reports', query: { from: fs, to: t } }} className={from === fs && to === t ? 'on' : ''}>{label}</Link>; };
  const follow: [string, any[]][] = [['Overdue', overdue], ['In production', all.filter((j: any) => ['in_production', 'rework', 'qc'].includes(j.status))], ['Ready for collection', all.filter((j: any) => j.status === 'ready_collection')], ['Ready for delivery', all.filter((j: any) => j.status === 'ready_delivery')], ['Ready to invoice', all.filter((j: any) => j.status === 'ready_invoice')]];
  const figure = (k: string, v: string, note?: string) => <div className="stat"><div className="k">{k}</div><div className="v">{v}</div>{note && <div className="stat-note">{note}</div>}</div>;
  return (<div className="page-reports"><Top title="Reports" sub={fmtDate(from) + ' – ' + fmtDate(to)} />
    <div className="reports-range">
      <nav className="chips" aria-label="Quick ranges">{preset('7 days', 7)}{preset('30 days', 30)}{preset('90 days', 90)}{preset('12 months', 365)}<Link href={{ pathname: '/reports', query: { from: '2019-08-01', to: t } }} className={from === '2019-08-01' && to === t ? 'on' : ''}>All time</Link></nav>
      <form className="reports-range-form"><div className="field"><label htmlFor="report-from">From</label><input id="report-from" type="date" name="from" defaultValue={from} /></div><div className="field"><label htmlFor="report-to">To</label><input id="report-to" type="date" name="to" defaultValue={to} /></div><button className="btn" type="submit">Apply</button></form>
    </div>
    {me.isOwner && <section className="card reports-money">
      <div className="reports-money-main"><div className="dash-figure"><span className="lbl">Invoiced</span><b>{money(invoicedTotal)}</b><span className="muted">{sentInvoices.length} invoice{sentInvoices.length === 1 ? '' : 's'} sent in this period</span></div>
        <TrendChart points={weeks} format={money} label="Invoiced per week" /></div>
      <dl className="reports-money-side">
        <div><dt>Outstanding</dt><dd>{money(outstandingBalance)}</dd></div>
        <div><dt>Estimated gross profit</dt><dd>{money(estimatedGrossProfit)}</dd></div>
        <div><dt>Direct costs from quotes</dt><dd>{money(recordedCosts)}</dd></div>
      </dl>
    </section>}
    {me.isOwner && <section className="card reports-money reports-sales">
      <div className="reports-money-main"><div className="dash-figure"><span className="lbl">Sales incl. past invoices</span><b>{money(salesTotal)}</b><span className="muted">Incl. VAT, credit notes subtracted</span></div>
        <TrendChart points={months} format={money} label="Sales per month" tip="" /></div>
      <dl className="reports-money-side">
        <div><dt>Past invoices</dt><dd>{sageInvoiceCount}</dd></div>
        <div><dt>Past credit notes</dt><dd>{creditCount}</dd></div>
        <div><dt>App invoices sent</dt><dd>{sentInvoices.length}</dd></div>
      </dl>
    </section>}
    {me.isOwner && <div className="grid g2 reports-breakdown">
      <section className="card"><h2>Top customers</h2><p className="muted reports-card-note">Past and app invoices, incl. VAT</p><BarList rows={topCustomers} format={money} /></section>
      <section className="card"><h2>Top products</h2><p className="muted reports-card-note">From past and manual app invoices, excl. VAT</p><BarList rows={topProducts} format={money} empty="No product lines in this period." /></section>
    </div>}
    {me.isOwner && <section className="card reports-profit"><h2>Profit by job</h2><p className="muted reports-card-note">Jobs created in this period · price excl. VAT less the production cost saved on the quote</p>
      {jobProfits.length ? <><div className="stats">{figure('Profit', money(profitSum))}{figure('Margin', profitRevenue > 0 ? (Math.round(profitSum / profitRevenue * 1000) / 10) + '%' : '—')}{figure('Jobs', String(jobProfits.length))}</div>
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Job</th><th>Customer</th><th className="r">Price</th><th className="r">Cost</th><th className="r">Profit</th><th className="r">Margin</th></tr></thead><tbody>
          {jobProfits.slice(0, 15).map(({ j, p }: any) => <tr key={j.id}><td data-label="Job"><Link href={'/jobs/' + j.id}>{j.number}</Link> <span className="muted">{j.title}</span></td><td data-label="Customer">{j.customer_name}</td><td className="r" data-label="Price">{money(p.revenue)}</td><td className="r" data-label="Cost">{money(p.cost)}</td><td className="r" data-label="Profit" style={{ color: p.profit < 0 ? 'var(--bad)' : undefined }}><b>{money(p.profit)}</b></td><td className="r" data-label="Margin">{p.margin}%</td></tr>)}
        </tbody></table></div>{jobProfits.length > 15 && <p className="muted">Top 15 of {jobProfits.length} jobs.</p>}</> : <p className="muted">No jobs with saved quote costs in this period.</p>}
    </section>}
    <div className="stats reports-jobs">{figure('Jobs created', String(inRange.length))}{figure('Jobs completed', String(completed.length))}{figure('Average time to complete', completed.length ? days.toFixed(1) + ' days' : '—')}{figure('Overdue now', String(overdue.length))}</div>
    <div className="grid g2 reports-breakdown">{ranked('Jobs by status', byStatus)}{ranked('Jobs by product', byProduct)}{ranked('Jobs by employee', byEmp)}{ranked('Jobs by category', byCat)}</div>
    <section className="card reports-follow"><h2>Follow up</h2><div className="reports-follow-grid">{follow.map(([title, rows]) => <div key={title}><h3>{title} <span className="muted">{rows.length}</span></h3>{rows.slice(0, 6).map((j: any) => <div className="linkrow" key={j.id}><Link href={'/jobs/' + j.id}><b>{j.number}</b> · {j.customer_name}</Link><span className="muted">{fmtDate(j.due_date)}</span></div>)}{!rows.length && <p className="muted">None</p>}{rows.length > 6 && <p className="muted"><Link href="/jobs">{rows.length - 6} more</Link></p>}</div>)}</div></section>
    {me.isOwner && <p className="muted reports-note">Money figures use invoices marked sent in this period. Costs are the materials and labour saved on the quote, not measured stock use.</p>}
  </div>);
}
