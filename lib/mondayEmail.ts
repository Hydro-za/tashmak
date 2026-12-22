import 'server-only';
import { createAdminClient } from './supabase/admin';
import { sendInvoiceEmail } from './email';
import { EMAIL_EVENTS, emailEnabled } from './emailEvents';
import { fmtDate, money, overdueDays, todaySA } from './labels';
import { addDays } from './leave';
import type { Balance } from './reminder';

const KUBEN = 'f24c4067-b7f5-44cf-bfde-3d6f4a935f2f'; // the owner who asked for this email

/** At most five lines, then how many more there are. */
const lines = (head: string, all: string[]) => [head, ...all.slice(0, 5), ...(all.length > 5 ? [`and ${all.length - 5} more`] : [])].join('\n');
const data = async <T = any>(q: PromiseLike<{ data: any; error: any }>): Promise<T[]> => { const r = await q; if (r.error) throw r.error; return r.data || []; };

/** The Monday summary for the owner. Returns what happened, for the cron log. */
export async function sendMondayEmail() {
  const sb = createAdminClient(), today = todaySA(), from = addDays(today, -7), start = (d: string) => d + 'T00:00:00+02:00';
  const [settings, owner, user] = await Promise.all([
    data(sb.from('system_settings').select('key,value').in('key', ['notifications', 'business'])),
    data(sb.from('profiles').select('full_name').eq('id', KUBEN).eq('role', 'owner').eq('active', true).is('deleted_at', null)),
    sb.auth.admin.getUserById(KUBEN),
  ]);
  const setting = (k: string) => settings.find(s => s.key === k)?.value;
  if (!emailEnabled(setting('notifications'), EMAIL_EVENTS.find(e => e.type === 'monday_summary')!)) return 'switched off';
  const to = user.data.user?.email;
  if (!owner[0] || !to) throw new Error('Monday email: the owner has no active account or email');

  const [paid, receipts, balances, jobs, stock, quotes, leave] = await Promise.all([
    data(sb.from('job_invoice_payments').select('amount,job_invoices!inner(jobs(is_test),quotes(is_test))').gte('received_at', start(from)).lt('received_at', start(today)).limit(1000)),
    data(sb.from('sage_history').select('total').eq('kind', 'receipt').gte('doc_date', from).lt('doc_date', today).limit(1000)),
    data<Balance>(sb.rpc('customer_balances')),
    data(sb.from('jobs').select('number,title,customer_name,due_date,status').lt('due_date', today).is('archived_at', null).eq('is_test', false).order('due_date').limit(1000)),
    data(sb.from('stock_items').select('name,unit,quantity,minimum_quantity').eq('active', true).order('name').limit(1000)),
    data(sb.from('quotes').select('number,total,sent_at,customers(name)').eq('status', 'sent').is('archived_at', null).eq('is_test', false).order('sent_at').limit(1000)),
    data(sb.from('employee_leave').select('start_date,end_date,profiles!employee_leave_user_id_fkey(full_name)').lte('start_date', addDays(today, 6)).gte('end_date', today).order('start_date').limit(200)),
  ]);
  const sum = (a: number[]) => a.reduce((s, n) => s + n, 0);
  const moneyIn = sum(paid.filter(p => !p.job_invoices?.jobs?.is_test && !p.job_invoices?.quotes?.is_test).map(p => Number(p.amount))) + sum(receipts.map(r => Number(r.total)));
  const owing = balances.filter(b => Number(b.balance) > 0), late = owing.filter(b => Number(b.late) > 0);
  const lateJobs = jobs.filter(j => overdueDays(j.due_date, j.status) > 0), low = stock.filter(s => Number(s.quantity) <= Number(s.minimum_quantity));
  const b = setting('business') || {};
  const rows: [string, string][] = [
    ['Money in', `${money(moneyIn)}\nfrom ${fmtDate(from)} to ${fmtDate(addDays(today, -1))}`],
    ['Money owed', `${money(sum(owing.map(x => Number(x.balance))))} by ${owing.length} customer${owing.length === 1 ? '' : 's'}\n${money(sum(late.map(x => Math.min(Number(x.late), Number(x.balance)))))} of that is late`],
    ['Late jobs', lateJobs.length ? lines(String(lateJobs.length), lateJobs.map(j => `${j.number} · ${j.customer_name || j.title || ''} · due ${fmtDate(j.due_date)}`)) : 'None'],
    ['Low stock', low.length ? lines(String(low.length), low.map(s => `${s.name} · ${Number(s.quantity)} ${s.unit} left`)) : 'None'],
    ['Quotes with no answer', quotes.length ? lines(String(quotes.length), quotes.map(q => `${q.number} · ${q.customers?.name || ''} · ${money(q.total)}${q.sent_at ? ' · sent ' + fmtDate(q.sent_at) : ''}`)) : 'None'],
    ['On leave this week', leave.map(l => `${l.profiles?.full_name || ''} · ${l.start_date === l.end_date ? fmtDate(l.start_date) : fmtDate(l.start_date) + ' to ' + fmtDate(l.end_date)}`).join('\n') || 'Nobody'],
  ];
  try {
    await sendInvoiceEmail({
      to, title: 'Monday summary', number: fmtDate(today), customer: owner[0].full_name, intro: 'Here is how the business looks this week.', rows, bank: [],
      foot: 'Only you get this email. You can switch it off in Settings under Notifications.', business: b.name || 'Tashmak Design & Print', contact: '', idempotencyKey: 'monday-summary/' + today,
    });
  } catch (e: any) { if (e?.message !== 'invoice_email_repeat') throw e; return 'already sent'; } // Vercel can call a schedule twice
  return 'sent';
}
