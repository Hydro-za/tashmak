import 'server-only';
import { saDay } from './charts';
import type { StatementTx } from './statement';

// The API returns at most 1000 rows per request; big customers have more Sage rows than that.
export async function loadSage(sb: any, customerId: string) {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('sage_history').select('id,kind,number,doc_date,due_date,reference,total,outstanding,status,description')
      .eq('customer_id', customerId).order('doc_date', { ascending: false }).order('number', { ascending: false }).order('id').range(from, from + 999);
    if (error) return { data: null, error };
    all.push(...(data || []));
    if (!data || data.length < 1000) return { data: all, error: null };
  }
}

/** Sent app invoices (and their payments) for these jobs/quotes, leaving out test data. */
export async function loadAppInvoices(sb: any, jobs: { id: string; is_test?: boolean }[], quotes: { id: string; is_test?: boolean }[], customerId: string) {
  const j = jobs.filter(x => !x.is_test).map(x => x.id), q = quotes.filter(x => !x.is_test).map(x => x.id);
  if (!customerId) return { data: [] as any[], error: null };
  const or = [j.length && `job_id.in.(${j.join(',')})`, q.length && `quote_id.in.(${q.join(',')})`, `customer_id.eq.${customerId}`].filter(Boolean).join(',');
  const { data, error } = await sb.from('job_invoices')
    .select('id,invoice_number,kind,verified_total,sent_at,prepared_at,job_id,customer_id,job_number,quote_number,job_description,source_snapshot,job_invoice_payments(amount,received_at,method,reference),job_invoice_credit_notes(credit_note_number,amount,reason,issued_at,voided_at)')
    .eq('status', 'invoice_sent').or(or);
  if (error) return { data: null, error };
  // a test job's invoice can carry the quote id of a real quote; drop anything linked to a test job
  const testJobs = new Set(jobs.filter(x => x.is_test).map(x => x.id));
  return { data: (data || []).filter((i: any) => !i.job_id || !testJobs.has(i.job_id)), error: null };
}

export function statementTx(sage: any[], appInvoices: any[]): StatementTx[] {
  const out: StatementTx[] = [];
  for (const r of sage) {
    if (r.kind === 'invoice') out.push({ date: r.doc_date, type: 'Invoice', ref: r.number.replace(/^TMD INVOICE /i, ''), detail: r.reference || r.description || '', amount: Number(r.total) });
    else if (r.kind === 'credit_note') out.push({ date: r.doc_date, type: 'Credit note', ref: r.number, detail: r.reference || r.description || '', amount: Number(r.total) });
    else if (r.kind === 'receipt') out.push({ date: r.doc_date, type: 'Payment', ref: r.number, detail: r.description || r.reference || '', amount: -Number(r.total) });
  }
  for (const i of appInvoices) {
    out.push({ date: saDay(i.sent_at || i.prepared_at), type: 'Invoice', ref: i.invoice_number, detail: [i.kind === 'deposit' ? 'Deposit' : '', i.kind === 'manual' ? 'Manual invoice' : i.job_number ? 'Job ' + i.job_number : i.quote_number ? 'Quote ' + i.quote_number : '', i.kind === 'manual' ? i.source_snapshot?.reference : i.job_description || ''].filter(Boolean).join(' · '), amount: Number(i.verified_total) });
    for (const p of i.job_invoice_payments || []) out.push({ date: saDay(p.received_at), type: 'Payment', ref: p.reference || i.invoice_number, detail: 'Payment for ' + i.invoice_number + (p.method ? ' (' + String(p.method).toUpperCase() + ')' : ''), amount: -Number(p.amount) });
    for (const c of i.job_invoice_credit_notes || []) if (!c.voided_at) out.push({ date: saDay(c.issued_at), type: 'Credit note', ref: c.credit_note_number, detail: 'Credit on ' + i.invoice_number + (c.reason ? ' · ' + c.reason : ''), amount: -Number(c.amount) });
  }
  return out;
}

/** Everything a statement needs for one customer, loaded fresh (used by the email action, so nothing is taken from the browser). */
export async function loadStatementTx(sb: any, customerId: string) {
  const [sage, jobs, quotes] = await Promise.all([
    loadSage(sb, customerId),
    sb.from('jobs').select('id,is_test').eq('customer_id', customerId),
    sb.from('quotes').select('id,is_test').eq('customer_id', customerId),
  ]);
  const err = sage.error || jobs.error || quotes.error;
  if (err) throw err;
  const app = await loadAppInvoices(sb, jobs.data || [], quotes.data || [], customerId);
  if (app.error) throw app.error;
  return statementTx(sage.data || [], app.data || []);
}
