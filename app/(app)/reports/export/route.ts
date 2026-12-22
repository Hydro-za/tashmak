import { requireOwner } from '@/lib/session';
import { buildXlsx, type Sheet } from '@/lib/xlsx';
import { isDay, addDays } from '@/lib/leave';
import { todaySA, JOB_STATUS, QUOTE_STATUS } from '@/lib/labels';
import { saDay } from '@/lib/charts';
export const dynamic = 'force-dynamic';

const KIND: Record<string, string> = { deposit: 'Deposit', final: 'Final', manual: 'Manual', invoice: 'Invoice', credit_note: 'Credit note' };
/** The report period as an Excel workbook, for the owner or their accountant. */
export async function GET(request: Request) {
  const { sb } = await requireOwner();
  const q = new URL(request.url).searchParams, today = todaySA();
  const to = isDay(q.get('to')) ? q.get('to')! : today, from = isDay(q.get('from')) ? q.get('from')! : addDays(to, -30);
  // timestamps are UTC; a South African day starts at 22:00 UTC the day before
  const start = from + 'T00:00:00+02:00', end = addDays(to, 1) + 'T00:00:00+02:00';
  const all = async (query: () => any) => { const rows: any[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await query().order('id').range(i, i + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) return rows; } };
  try {
    const [invoices, payments, past, quotes, jobs, customers] = await Promise.all([
      all(() => sb.from('job_invoices').select('id,invoice_number,kind,version,job_id,quote_id,customer_name,job_number,quote_number,sent_at,due_date,sales_amount,vat_amount,verified_total,job_invoice_payments(amount)').eq('status', 'invoice_sent').gte('sent_at', start).lt('sent_at', end)),
      all(() => sb.from('job_invoice_payments').select('id,amount,method,reference,note,received_at,job_invoices(invoice_number,customer_name)').gte('received_at', start).lt('received_at', end)),
      all(() => sb.from('sage_history').select('kind,number,doc_date,due_date,customer_name,reference,exclusive,vat,total,outstanding').in('kind', ['invoice', 'credit_note', 'receipt']).gte('doc_date', from).lte('doc_date', to)),
      all(() => sb.from('quotes').select('number,quote_date,valid_until,status,total,reference,customers(name)').gte('quote_date', from).lte('quote_date', to)),
      all(() => sb.from('jobs').select('number,title,customer_name,status,created_at,due_date,completed_at').gte('created_at', start).lt('created_at', end)),
      all(() => sb.from('customers').select('name,company,contact_name,phone,cell,email,vat_number,address').is('archived_at', null)),
    ]);
    const day = (v: string | null) => v ? saDay(v) : null;
    // like the Reports page: only the newest version of each job or quote invoice
    const latest = new Map<string, any>();
    for (const i of invoices) { const k = i.kind === 'manual' ? i.id : (i.job_id || 'quote-' + i.quote_id) + ':' + i.kind; if (!latest.has(k) || latest.get(k).version < i.version) latest.set(k, i); }
    const by = (k: string) => (a: any, b: any) => String(a[k] ?? '').localeCompare(String(b[k] ?? ''), undefined, { numeric: true });
    const pastInvoices = past.filter(p => p.kind !== 'receipt').sort(by('doc_date')), receipts = past.filter(p => p.kind === 'receipt').sort(by('doc_date'));
    const sheets: Sheet[] = [
      { name: 'Invoices', columns: [['Invoice', 'text', 14], ['Type', 'text', 10], ['Customer', 'text', 30], ['Job', 'text', 12], ['Quote', 'text', 12], ['Sent', 'date', 12], ['Due', 'date', 12], ['Excl. VAT', 'money', 14], ['VAT', 'money', 12], ['Total', 'money', 14], ['Paid', 'money', 14], ['Outstanding', 'money', 14]],
        rows: [...latest.values()].sort(by('sent_at')).map(i => { const paid = (i.job_invoice_payments || []).reduce((n: number, p: any) => n + Number(p.amount || 0), 0); return [i.invoice_number, KIND[i.kind] || i.kind, i.customer_name, i.job_number, i.quote_number, day(i.sent_at), i.due_date, i.sales_amount, i.vat_amount, i.verified_total, paid, Math.max(0, Math.round((Number(i.verified_total) - paid) * 100) / 100)]; }) },
      { name: 'Payments', columns: [['Received', 'date', 12], ['Invoice', 'text', 14], ['Customer', 'text', 30], ['Method', 'text', 16], ['Reference', 'text', 24], ['Note', 'text', 30], ['Amount', 'money', 14]],
        rows: payments.sort(by('received_at')).map(p => [day(p.received_at), p.job_invoices?.invoice_number, p.job_invoices?.customer_name, p.method, p.reference, p.note, p.amount]) },
      { name: 'Past invoices', columns: [['Number', 'text', 14], ['Type', 'text', 12], ['Date', 'date', 12], ['Due', 'date', 12], ['Customer', 'text', 30], ['Reference', 'text', 24], ['Excl. VAT', 'money', 14], ['VAT', 'money', 12], ['Total', 'money', 14], ['Outstanding', 'money', 14]],
        rows: pastInvoices.map(p => [p.number, KIND[p.kind], p.doc_date, p.due_date, p.customer_name, p.reference, p.exclusive, p.vat, p.total, p.outstanding]) },
      { name: 'Past payments', columns: [['Number', 'text', 14], ['Date', 'date', 12], ['Customer', 'text', 30], ['Reference', 'text', 24], ['Amount', 'money', 14]], rows: receipts.map(p => [p.number, p.doc_date, p.customer_name, p.reference, p.total]) },
      { name: 'Quotes', columns: [['Quote', 'text', 12], ['Date', 'date', 12], ['Valid until', 'date', 12], ['Customer', 'text', 30], ['Reference', 'text', 24], ['Status', 'text', 18], ['Total', 'money', 14]], rows: quotes.sort(by('number')).map(x => [x.number, x.quote_date, x.valid_until, x.customers?.name, x.reference, QUOTE_STATUS[x.status]?.label || x.status, x.total]) },
      { name: 'Jobs', columns: [['Job', 'text', 12], ['Name', 'text', 30], ['Customer', 'text', 30], ['Status', 'text', 22], ['Created', 'date', 12], ['Due', 'date', 12], ['Completed', 'date', 12]], rows: jobs.sort(by('number')).map(j => [j.number, j.title, j.customer_name, JOB_STATUS[j.status]?.label || j.status, day(j.created_at), j.due_date, day(j.completed_at)]) },
      { name: 'Customers', columns: [['Name', 'text', 30], ['Company', 'text', 30], ['Contact', 'text', 24], ['Phone', 'text', 16], ['Cell', 'text', 16], ['Email', 'text', 30], ['VAT number', 'text', 16], ['Address', 'text', 40]], rows: customers.sort(by('name')).map(c => [c.name, c.company, c.contact_name, c.phone, c.cell, c.email, c.vat_number, c.address]) },
    ];
    return new Response(buildXlsx(sheets) as BodyInit, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="Tashmak-${from}-to-${to}.xlsx"`, 'Cache-Control': 'private, no-store' } });
  } catch (e) { console.error('Excel export failed:', e); return new Response('The export could not be made. Go back and try again.', { status: 500 }); }
}
