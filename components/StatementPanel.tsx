'use client';
import { useMemo, useState } from 'react';
import { buildStatement, AGEING_LABELS, type StatementTx } from '@/lib/statement';
import { buildStatementPdf } from '@/lib/statementPdf';
import { emailStatement } from '@/lib/actions';
import { money, fmtDate, todaySA } from '@/lib/labels';
import { fallbackLogo } from './QuotePdfButtons';
import { toast } from './ToastHost';

const monthStart = (d: string, back = 0) => { const [y, m] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 - back, 1)); return t.toISOString().slice(0, 10); };
const monthEnd = (d: string, back = 0) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m - back, 0)).toISOString().slice(0, 10); };
const toBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });

/** Account statement for one customer: pick a period, see the balance and ageing, then download or email the PDF. */
export default function StatementPanel({ customer, tx, business, settings }: { customer: any; tx: StatementTx[]; business: any; settings: any }) {
  const today = todaySA();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState<'' | 'pdf' | 'email'>('');
  const [pdf, setPdf] = useState<{ blob: Blob; url: string; key: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string>(customer.email || '');
  const valid = !!from && !!to && from <= to;
  const s = useMemo(() => valid ? buildStatement(tx, from, to) : null, [tx, from, to, valid]);
  const key = from + '|' + to;
  const current = pdf && pdf.key === key ? pdf : null;
  const fileName = ('Statement-' + (customer.company || customer.name || 'customer') + '-' + to + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-');
  const iv = settings || {};
  const bank = [['Bank', iv.bankName], ['Account holder', iv.accountHolder], ['Account number', iv.accountNumber], ['Branch code', iv.branchCode], ['Account type', iv.accountType]]
    .filter(([, v]) => v && String(v).trim()).map(([l, v]) => l + ': ' + v);

  async function make() {
    const biz = business?.logo ? business : { ...business, ...(await fallbackLogo()) };
    return buildStatementPdf(s!, customer, biz, bank);
  }
  async function generate() {
    if (busy || !s) return; setBusy('pdf');
    try { const blob = await make(); if (pdf) URL.revokeObjectURL(pdf.url); setPdf({ blob, url: URL.createObjectURL(blob), key }); toast('PDF ready'); }
    catch { toast('Could not create the PDF. Please try again.', 'bad'); } finally { setBusy(''); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy || !s) return; setBusy('email');
    try {
      const r = await emailStatement(customer.id, email.trim(), from, to, await toBase64(current?.blob || await make()));
      if (r.ok) { toast('Statement emailed to ' + email.trim()); setOpen(false); } else toast(r.error || 'Could not send the statement', 'bad');
    } catch { toast('Could not send the statement. Please try again.', 'bad'); } finally { setBusy(''); }
  }
  const preset = (f: string, t: string) => { setFrom(f); setTo(t); };

  return <div className="card statement">
    <h2>Statement</h2>
    <div className="statement-period">
      <label>From<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
      <label>To<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
      <div className="statement-presets">
        <button type="button" className="btn sm" onClick={() => preset(monthStart(today), today)}>This month</button>
        <button type="button" className="btn sm" onClick={() => preset(monthStart(today, 1), monthEnd(today, 1))}>Last month</button>
        <button type="button" className="btn sm" onClick={() => preset(monthStart(today, 2), today)}>Last 3 months</button>
      </div>
    </div>
    {!valid ? <p className="muted">Choose a start date on or before the end date.</p> : s && <>
      <dl className="cust-dl">
        <div className="cust-row"><dt>Opening balance · {fmtDate(from)}</dt><dd>{money(s.opening)}</dd></div>
        <div className="cust-row"><dt>Invoiced in period</dt><dd>{money(s.debits)}</dd></div>
        <div className="cust-row"><dt>Payments & credits in period</dt><dd>{money(s.credits)}</dd></div>
        <div className="cust-row"><dt>Closing balance · {fmtDate(to)}</dt><dd><b>{s.closing < 0 ? `${money(-s.closing)} in credit` : money(s.closing)}</b></dd></div>
      </dl>
      <div className="statement-ageing" role="table" aria-label="Ageing">
        {AGEING_LABELS.map((l, i) => <div key={l} role="cell"><span>{l}</span><b>{money(s.ageing[i])}</b></div>)}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>{s.lines.length} transaction{s.lines.length === 1 ? '' : 's'} in this period. Ageing is by invoice date, with payments applied to the oldest invoices first.</p>
      <div className="noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn primary" onClick={generate} disabled={!!busy}>{busy === 'pdf' ? 'Generating…' : current ? 'Regenerate PDF' : 'Generate PDF'}</button>
        {current && <><a className="btn" href={current.url} download={fileName}>Download PDF</a><a className="btn" href={current.url} target="_blank" rel="noreferrer">Preview</a></>}
        {!open && <button type="button" className="btn" onClick={() => setOpen(true)} disabled={!!busy}>Email to customer</button>}
        {open && <form className="invoice-email" onSubmit={send}>
          <input aria-label="Customer email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="customer@example.com" autoComplete="email" />
          <button className="btn primary" disabled={!!busy}>{busy === 'email' ? 'Sending…' : 'Send'}</button>
          <button type="button" className="btn ghost" onClick={() => setOpen(false)} disabled={!!busy}>Cancel</button>
        </form>}
      </div>
    </>}
  </div>;
}
