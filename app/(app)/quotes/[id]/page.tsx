import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireOwner } from '@/lib/session';
import { loadQuote, quoteEditState } from '@/lib/quotes';
import { CreateDepositInvoice } from '@/components/InvoiceDocActions';
import { liveInvoice, invoiceState } from '@/components/JobInvoicePanel';
import { Top, StatusBadge } from '@/components/ui';
import ActionButton from '@/components/ActionButton';
import DeleteQuoteButton from '@/components/DeleteQuoteButton';
import QuotePdfButtons from '@/components/QuotePdfButtons';
import MaterialsPanel from '@/components/MaterialsPanel';
import { materialNeeds, stockLevels } from '@/lib/stockLink';
import Timeline from '@/components/Timeline';
import { setQuoteStatus, archiveRecord } from '@/lib/actions';
import { money, fmtDate, fmtDateTime } from '@/lib/labels';

export const dynamic = 'force-dynamic';
export default async function QuotePage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const { sb, user } = await requireOwner();
  const q = await loadQuote(sb, params.id); if (!q) notFound();
  const [{ data: ss }, { data: act }, { data: dir }, { data: job }, { data: invSet }, { data: qInv }, st] = await Promise.all([
    sb.from('system_settings').select('value').eq('key', 'business').maybeSingle(),
    sb.from('job_activity').select('*').eq('quote_id', params.id).order('created_at', { ascending: false }),
    sb.rpc('staff_directory'), q.job_id ? sb.from('jobs').select('id,number,status').eq('id', q.job_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('system_settings').select('value').eq('key', 'invoices').maybeSingle(),
    sb.from('job_invoices').select('id,kind,version,status,invoice_number,verified_total,job_invoice_payments(amount)').eq('quote_id', params.id).is('job_id', null),
    quoteEditState(sb, q)]);
  const names = Object.fromEntries((dir || []).map((d: any) => [d.id, d.full_name]));
  const business = ss?.value || {}; const t = q.totals || {}; const c = q.customers || {};
  const needs = materialNeeds(q.items.map((i: any) => i.item?.excludeInventory ? [] : (i.item?.calc?.materialUsage || [])));
  const levels = needs.length && !q.job_id ? await stockLevels(sb) : undefined;
  const deposit = liveInvoice(qInv || [], 'deposit');
  const depositPct = Number(q.deposit_percent) || Number(invSet?.value?.depositPercent) || 50;
  const payLabel = q.payment_option === 'full' ? 'Full payment' : q.payment_option === 'deposit' ? Number(q.deposit_percent) + '% deposit' : null;
  return (<>
    <Top title={'Quote ' + q.number} sub={<><StatusBadge kind="quote" status={q.status} /> · {c.name}{c.company ? ' — ' + c.company : ''}</>}>
      <Link href="/quotes" className="btn">← Quotes</Link>
      {st.editable && <Link href={'/quotes/' + q.id + '/edit'} className="btn">{st.reopen ? 'Reopen for changes' : 'Edit'}</Link>}
      <Link href={'/quotes/' + q.id + '/duplicate'} className="btn">Duplicate quote</Link>
      {user.id === 'e90cdcef-3a98-4c10-afd5-eada0129210d' && <DeleteQuoteButton id={q.id} number={q.number} />}
    </Top>
    <div className="card noprint">
      <QuotePdfButtons quote={q} business={business} />
      <p className="muted" style={{ marginBottom: 0 }}>Send the PDF to the customer on WhatsApp yourself, then record their answer below.</p>
    </div>
    <div className="card noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <b>Status</b>
      {q.status === 'draft' && <ActionButton className="btn primary" label="Mark as sent" action={setQuoteStatus} args={[q.id, 'sent']} successText="Marked as sent" />}
      {['draft', 'sent'].includes(q.status) && <>
        <ActionButton className={q.status === 'sent' ? 'btn primary' : 'btn'} label="Mark accepted" action={setQuoteStatus} args={[q.id, 'accepted']} confirmText="Mark this quote as ACCEPTED by the customer?" successText="Quote accepted" />
        <ActionButton className="btn danger" label="Mark declined" action={setQuoteStatus} args={[q.id, 'declined']} confirmText="Mark this quote as DECLINED?" successText="Quote declined" /></>}
      {q.status === 'accepted' && !q.job_id && <><Link href={'/quotes/' + q.id + '/start-job'} className="bigbtn" style={{ width: 'auto', minHeight: 44, padding: '0 22px', fontSize: 15, textDecoration: 'none', marginTop: 0 }}>Start job</Link>
        <ActionButton className="btn danger sm" label="Cancel quote" action={setQuoteStatus} args={[q.id, 'cancelled']} confirmText="Cancel this accepted quote?" /></>}
      {['declined', 'cancelled'].includes(q.status) && <ActionButton className="btn" label="Reopen as draft" action={setQuoteStatus} args={[q.id, 'draft']} />}
      {job && <Link href={'/jobs/' + job.id} className="btn">Job {job.number} →</Link>}
      {['draft', 'declined', 'cancelled'].includes(q.status) && <ActionButton className="btn ghost sm" label={q.archived_at ? 'Restore' : 'Archive'} action={archiveRecord} args={['quote', q.id, !q.archived_at]} confirmText={q.archived_at ? undefined : 'Archive this quote? It stays available under Archived.'} />}
      {q.accepted_at && <span className="muted">Accepted {fmtDateTime(q.accepted_at)}{q.accepted_by ? ' by ' + (names[q.accepted_by] || 'Owner') : ''}</span>}
      {q.declined_at && <span className="muted">Declined {fmtDateTime(q.declined_at)}</span>}
    </div>
    {(q.status === 'accepted' || q.status === 'converted' || payLabel) && <div className="card noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <b>Payment</b><span className="muted">{payLabel || 'Not set'}</span>
      {q.status === 'accepted' && !q.job_id && q.payment_option !== 'full' && (deposit
        ? <><Link href={'/quotes/' + q.id + '/invoice'} className="btn primary">Deposit invoice {deposit.invoice_number} →</Link><span className="badge">{invoiceState(deposit).label}</span></>
        : <CreateDepositInvoice quoteId={q.id} total={Number(t.total) || 0} defaultPercent={depositPct} />)}
      {q.job_id && <Link href={'/invoices/' + q.job_id} className="btn">Invoices →</Link>}
    </div>}
    <div className="noprint"><MaterialsPanel needs={needs} levels={levels} deducted={!!q.job_id} title="Materials this quote will use" showStockLink /></div>
    <div className="qdoc"><style>{`.qdoc .hdr{position:static!important;top:auto!important;z-index:auto!important;margin:0 0 22px!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:none!important;}`}</style>
      <div className="hdr"><div><img className="logo" src={business.logo || '/brand/logo.png'} alt="" /><div><b>{business.name}</b></div><div className="small">{business.address}{'\n'}{business.phone}{business.email ? ' · ' + business.email : ''}{business.vatNo ? '\nVAT No: ' + business.vatNo : ''}</div></div>
        <div style={{ textAlign: 'right' }}><h1>QUOTATION</h1><div><b>{q.number}</b></div><div className="small">Date: {fmtDate(q.quote_date)}{'\n'}Valid until: {fmtDate(q.valid_until)}{q.reference ? '\nReference: ' + q.reference : ''}</div></div></div>
      <div className="small"><b>Quote for</b></div><div><b>{c.name}</b></div>{c.company && <div>{c.company}</div>}<div className="small">{c.phone}{c.email ? '\n' + c.email : ''}</div>
      <table><thead><tr><th style={{ width: 30 }}>#</th><th>Description</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Discount</th><th className="r">Total</th></tr></thead><tbody>
        {q.items.flatMap((it: any, i: number) => { const cc = it.item?.calc || {}; const fee = Number(cc.designFeeCharge || 0); const productTotal = Number.isFinite(Number(cc.productSubtotal)) ? Number(cc.productSubtotal) : Number(it.line_total || 0) - fee; return [<tr key={it.id}><td data-label="#">{i + 1}</td><td data-label="Description"><b>{it.product_name}</b>{it.description ? <div>{it.description}</div> : null}<div className="small">{it.item?.specText}{it.item?.notes ? '\n' + it.item.notes : ''}</div></td><td className="r" data-label="Qty">{Number(it.quantity)}</td><td className="r" data-label="Unit price">{money(it.unit_price)}</td><td className="r" data-label="Discount">{cc.discountAmount > 0 ? '-' + money(cc.discountAmount) : '—'}</td><td className="r" data-label="Total">{money(productTotal)}</td></tr>, ...(fee > 0 ? [<tr key={it.id + '-design-fee'}><td></td><td colSpan={4}>Design fee (separate customer charge)</td><td className="r">{money(fee)}</td></tr>] : [])]; })}
      </tbody></table>
      <div className="tot"><div><span>Items</span><span>{money(t.gross)}</span></div>{t.lineDiscounts > 0 && <div><span>Line discounts</span><span>-{money(t.lineDiscounts)}</span></div>}{t.quoteDiscount > 0 && <div><span>Discount</span><span>-{money(t.quoteDiscount)}</span></div>}{t.minOrderAdjustment > 0 && <div><span>Minimum order adjustment</span><span>{money(t.minOrderAdjustment)}</span></div>}
        <div><span>Subtotal{t.vatEnabled ? ' (excl. VAT)' : ''}</span><span>{money(t.subtotal)}</span></div>{t.vatEnabled && <div><span>VAT {t.vatRate}%</span><span>{money(t.vat)}</span></div>}<div className="g"><span>Total{t.vatEnabled ? ' (incl. VAT)' : ''}</span><span>{money(t.total)}</span></div></div>
      {q.notes && <div style={{ marginTop: 16 }}><b>Notes</b><div className="small">{q.notes}</div></div>}{q.payment_terms && <div style={{ marginTop: 12 }}><b>Payment terms</b><div className="small">{q.payment_terms}</div></div>}{q.terms && <div style={{ marginTop: 12 }}><b>Terms & conditions</b><div className="small">{q.terms}</div></div>}
    </div>
    <div className="card noprint" style={{ marginTop: 14 }}><h2>Internal</h2><div className="grid g4"><div className="metric"><div className="k">Production cost</div><div className="v">{money(t.productionCost)}</div></div><div className="metric"><div className="k">Gross profit</div><div className="v">{money(t.grossProfit)}</div></div><div className="metric"><div className="k">Margin</div><div className="v">{t.marginPct}%</div></div><div className="metric"><div className="k">Prices saved</div><div className="v" style={{ fontSize: 13 }}>{fmtDateTime(q.created_at)}</div></div></div>
      <p className="muted" style={{ marginBottom: 0 }}>These values are frozen at the time the quote was saved — later price changes never alter this quote.</p></div>
    <div className="card noprint"><h2>History</h2><Timeline events={act || []} names={names} /></div>
  </>);
}
