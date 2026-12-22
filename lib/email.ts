import 'server-only';
import { EMAIL_EVENTS, emailEnabled } from '@/lib/emailEvents';

const FROM = 'Tashmak System <no.reply@flowlinestudio.co.za>';
/* Resend templates, referenced by alias. The older templates (job-assignment-notification,
   job-completion-notice, password-reset) are left in Resend untouched as a fallback. */
const TEMPLATES = { notification: 'tashmak-notification', resetCode: 'tashmak-reset-code' } as const;
const APP_URL = () => (process.env.NEXT_PUBLIC_APP_URL || 'https://tashmak-system.vercel.app').replace(/\/$/, '');
const MAX_VAR = 2000; // Resend's limit for one template variable

async function sendTemplate(to: string, template: string, variables: Record<string, string>, opts: { subject?: string; idempotencyKey?: string } = {}) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not configured');
  const headers: Record<string, string> = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'tashmak-system/1.0' };
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  const body = JSON.stringify({ from: FROM, to: [to], ...(opts.subject ? { subject: opts.subject } : {}), template: { id: template, variables } });
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers, body });
    if (response.ok) return;
    // one retry on rate limit; the idempotency key stops a double send
    if (response.status === 429 && attempt === 0) { await new Promise(r => setTimeout(r, 1100)); continue; }
    throw new Error('Resend email failed (' + response.status + '): ' + (await response.text()).slice(0, 300));
  }
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
// kept compact: the whole details block must fit in one 2000-character template variable
const row = (label: string, value: string) =>
  `<tr><td width="34%" valign="top" style="padding:10px 12px 10px 0;border-top:1px solid #e4e4e7;font-family:Arial,sans-serif;font-size:13px;line-height:20px;color:#71717a">${esc(label)}</td>` +
  `<td valign="top" style="padding:10px 0;border-top:1px solid #e4e4e7;font-family:Arial,sans-serif;font-size:14px;line-height:20px;color:#18181b">${value}</td></tr>`;
const note = (label: string, text: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;"><tr><td bgcolor="#f4f4f5" style="background-color:#f4f4f5;border-left:3px solid #0d1214;padding-top:12px;padding-right:14px;padding-bottom:12px;padding-left:14px;">` +
  `<p style="margin-top:0;margin-right:0;margin-bottom:4px;margin-left:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#71717a;">${esc(label)}</p>` +
  `<p style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#18181b;">${esc(cut(text, 700)).replace(/\n/g, '<br>')}</p></td></tr></table>`;

/* Template variables are inserted as raw HTML (triple braces), so every text value is escaped with esc(). */
/* What each email says. The headline is the notification title the database already wrote. */
const COPY: Record<string, { intro: string; button: string; note?: string }> = {
  assigned: { intro: 'You have a new job. Open it to see the work order, files and what each item needs.', button: 'Open the job' },
  reassigned: { intro: 'You are no longer assigned to this job. You do not need to do anything.', button: 'Open my jobs' },
  design_changes: { intro: 'The design needs changes before it can go to production.', button: 'Open the job', note: 'What to change' },
  ready_for_production: { intro: 'The design is done. This job is ready for you to start production.', button: 'Open the job' },
  qc_needed: { intro: 'Production is finished. Please check the work before it goes to the customer.', button: 'Do the quality check' },
  rework: { intro: 'The quality check did not pass. The job is back with production for rework.', button: 'Open the job', note: 'What needs fixing' },
  job_update: { intro: 'There is a change to a job you work on.', button: 'Open the job', note: 'Reason' },
  design_complete: { intro: 'The design stage is finished.', button: 'Review the job' },
  production_complete: { intro: 'Production is finished on this job.', button: 'Open the job' },
  qc_passed: { intro: 'The quality check passed. The job is complete and ready for handoff.', button: 'Open the job' },
  qc_failed: { intro: 'The quality check did not pass. The job went back to production for rework.', button: 'Open the job', note: 'Notes from the check' },
  production_started: { intro: 'Production has started on this job.', button: 'Open the job' },
  new_job: { intro: 'A new job was created.', button: 'Open the job' },
  stock_shortage: { intro: 'An active job needs materials that are not currently available in stock. Production may be delayed until the missing materials are replenished.', button: 'Review the job', note: 'Stock required' },
};
const PRIORITY: Record<string, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };

/** Taken just before a job action: notifications that already exist are never emailed again by it. */
export type NotificationMark = { since: string; skip: string[] };
export async function notificationMark(jobId?: string | null): Promise<NotificationMark> {
  const since = new Date(Date.now() - 10000).toISOString(); // generous: covers clock drift between app and database
  if (!jobId) return { since, skip: [] };
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const { data } = await createAdminClient().from('notifications').select('id').eq('job_id', jobId).gte('created_at', since);
    return { since, skip: (data || []).map((n: any) => n.id) };
  } catch { return { since, skip: [] }; }
}

/**
 * Email the in-app notifications a job action just created, for every event switched on in Settings.
 * Never throws: email problems are logged and must not undo or block the job action.
 * Manager emails go only to the owner who created the job or the person who did the action, never to every owner.
 * The notification id is the idempotency key, so a repeated call cannot send the same email twice.
 */
export async function emailJobNotifications(jobId: string, mark: NotificationMark, actorId?: string | null) {
  try {
    if (!process.env.RESEND_API_KEY) { console.warn('Job emails skipped: RESEND_API_KEY is not configured'); return; }
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const sb = createAdminClient();
    const [{ data: rows }, { data: setting }, { data: owner }] = await Promise.all([
      sb.from('notifications').select('id,user_id,type,title,body').eq('job_id', jobId).gte('created_at', mark.since),
      sb.from('system_settings').select('value').eq('key', 'notifications').maybeSingle(),
      sb.from('jobs').select('created_by').eq('id', jobId).maybeSingle(),
    ]);
    const events = new Map(EMAIL_EVENTS.map(e => [e.type, e]));
    const todo = (rows || []).filter((n: any) => { const event = events.get(n.type); return !mark.skip.includes(n.id) && !!event && (event.to !== 'managers' || n.type === 'stock_shortage' || n.user_id === actorId || n.user_id === owner?.created_by) && emailEnabled(setting?.value as any, event); });
    if (!todo.length) return;

    const userIds = [...new Set(todo.map((n: any) => n.user_id as string))];
    const [{ data: job }, { data: items }, { data: people }, { data: recovery }] = await Promise.all([
      sb.from('jobs').select('number,title,customer_name,due_date,priority').eq('id', jobId).maybeSingle(),
      sb.from('job_items').select('product_name,qty_ordered,spec').eq('job_id', jobId).order('position'),
      sb.from('profiles').select('id,full_name,role').in('id', userIds),
      sb.from('employee_recovery').select('user_id,email').in('user_id', userIds),
    ]);
    if (!job) return;
    const recoveryEmail = new Map((recovery || []).map((r: any) => [r.user_id, r.email as string]));

    const detailRows = [row('Job', esc(job.number)), row('Customer', esc(cut(job.customer_name || '—', 120)))];
    if (job.due_date) detailRows.push(row('Due', esc(new Date(job.due_date + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))));
    if (job.priority === 'high' || job.priority === 'urgent') detailRows.push(row('Priority', '<b>' + esc(PRIORITY[job.priority]) + '</b>'));
    const itemLines = (items || []).slice(0, 4).map((it: any) => {
      const machine = (Array.isArray(it.spec) ? it.spec : []).find((s: any) => s?.label === 'Machine')?.value;
      return esc(cut(`${Number(it.qty_ordered)} × ${it.product_name}`, 80)) + (machine ? ` <span style="color:#71717a;">· ${esc(cut(String(machine), 40))}</span>` : '');
    });
    if ((items || []).length > 4) itemLines.push(`<span style="color:#71717a;">and ${(items || []).length - 4} more</span>`);
    if (itemLines.length) detailRows.push(row('Items', itemLines.join('<br>')));
    // too long for one variable: drop the least important rows from the end, never the job and customer
    while (detailRows.length > 2 && detailRows.join('').length > MAX_VAR) detailRows.pop();
    const details = detailRows.join('');

    for (const n of todo as any[]) {
      try {
        const person = (people || []).find((p: any) => p.id === n.user_id);
        if (!person) continue;
        const isOwner = person.role === 'owner';
        let to = isOwner ? '' : recoveryEmail.get(n.user_id) || '';
        if (isOwner) { const { data } = await sb.auth.admin.getUserById(n.user_id); to = data.user?.email || ''; }
        if (!to) continue;
        const copy = COPY[n.type];
        const url = APP_URL() + (n.type === 'reassigned' ? (isOwner ? '/jobs' : '/my-jobs') : (isOwner ? '/jobs/' : '/my-jobs/') + jobId);
        await sendTemplate(to, TEMPLATES.notification, {
          RECIPIENT_NAME: esc(cut(person.full_name || 'there', 80)),
          EYEBROW: esc(cut(`Job ${job.number}${job.title ? ' · ' + job.title : ''}`, 140)),
          HEADLINE: esc(cut(n.title || 'You have an update in Tashmak', 160)),
          INTRO: esc(copy.intro),
          DETAILS_HTML: details,
          NOTE_HTML: copy.note && n.body ? note(copy.note, n.body) : '',
          BUTTON_LABEL: esc(copy.button),
          BUTTON_URL: esc(url),
        }, { subject: cut(n.title || 'Update from Tashmak', 160), idempotencyKey: 'notification/' + n.id });
      } catch (e) { console.error('Job email failed for notification ' + n.id, e); }
    }
  } catch (e) { console.error('Job emails failed', e); }
}

export async function sendPasswordResetEmail(to: string, name: string, code: string) {
  await sendTemplate(to, TEMPLATES.resetCode, { RECIPIENT_NAME: esc(cut(name || 'there', 80)), RESET_CODE: esc(code) });
}

/** A customer invoice, statement or payment reminder (with its PDF when there is one), in the same layout as the system emails. Replies go to the business email. */
export async function sendInvoiceEmail(o: { to: string; replyTo?: string; title: string; number: string; customer: string; intro: string; rows: [string, string][]; bank: [string, string][]; business: string; contact: string; pdfBase64?: string; idempotencyKey: string; what?: string; foot?: string }) {
  const title = [o.title, o.number].filter(Boolean).join(' '), foot = o.foot ?? `The ${o.what || 'invoice'} is attached as a PDF. Reply to this email with any questions.`;
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not configured');
  const p = (size: number, color: string, mb: number) => `margin:0 0 ${mb}px 0;font-family:Arial,Helvetica,sans-serif;font-size:${size}px;line-height:${Math.round(size * 1.6)}px;color:${color};`;
  const table = (rows: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${rows.map(([l, v]) => row(l, esc(v).replace(/\n/g, '<br>'))).join('')}</table>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(title)}</title></head>` +
    `<body style="margin:0;padding:0;background-color:#f4f4f5;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f5" style="background-color:#f4f4f5;"><tr><td align="center" style="padding:32px 12px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:12px;">` +
    `<tr><td style="padding:24px 28px 18px 28px;border-bottom:1px solid #e4e4e7;"><img src="${APP_URL()}/brand/logo-email.png" width="168" height="49" alt="${esc(o.business)}" border="0" style="display:block;width:168px;height:49px;border:0;"></td></tr>` +
    `<tr><td style="padding:28px 28px 8px 28px;"><p style="${p(13, '#71717a', 8)}">${esc(o.title)}</p><h1 style="margin:0 0 16px 0;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:30px;font-weight:bold;color:#0d1214;">${esc(title)}</h1>` +
    `<p style="${p(15, '#18181b', 8)}">Hi ${esc(cut(o.customer || 'there', 80))},</p><p style="${p(15, '#3f3f46', 20)}">${esc(o.intro)}</p></td></tr>` +
    `<tr><td style="padding:0 28px;">${table(o.rows)}</td></tr>` +
    (o.bank.length ? `<tr><td style="padding:20px 28px 0 28px;"><p style="${p(13, '#71717a', 4)}">Banking details</p>${table(o.bank)}</td></tr>` : '') +
    `<tr><td style="padding:24px 28px 22px 28px;"><p style="${p(12, '#71717a', 0)}">${esc(foot)}</p></td></tr>` +
    `<tr><td style="padding:16px 28px 22px 28px;border-top:1px solid #e4e4e7;"><p style="${p(12, '#71717a', 0)}">${esc([o.business, o.contact].filter(Boolean).join(' · '))}</p></td></tr>` +
    `</table></td></tr></table></body></html>`;
  const text = [`Hi ${o.customer || 'there'},`, '', o.intro, '', ...o.rows.map(([l, v]) => `${l}: ${v}`), ...(o.bank.length ? ['', 'Banking details', ...o.bank.map(([l, v]) => `${l}: ${v}`)] : []), '', foot, '', [o.business, o.contact].filter(Boolean).join(' · ')].join('\n');
  const body = JSON.stringify({
    from: FROM, to: [o.to], ...(o.replyTo ? { reply_to: [o.replyTo] } : {}),
    subject: `${title} from ${o.business}`, html, text,
    ...(o.pdfBase64 ? { attachments: [{ filename: (o.title.replace(/\s+/g, '-') + '-' + o.number + '.pdf').replace(/[^A-Za-z0-9_.-]/g, '-'), content: o.pdfBase64 }] } : {}),
  });
  const headers = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'tashmak-system/1.0', 'Idempotency-Key': o.idempotencyKey };
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers, body });
    if (response.ok) return;
    if (response.status === 429 && attempt === 0) { await new Promise(r => setTimeout(r, 1100)); continue; }
    if (response.status === 409) throw new Error('invoice_email_repeat');
    throw new Error('Resend email failed (' + response.status + '): ' + (await response.text()).slice(0, 300));
  }
  throw new Error('Resend email failed (429): rate limited');
}


/**
 * Check active jobs against live stock and email every active owner when a job's
 * saved material requirement exceeds current availability. Notification dedupe
 * keys prevent repeated emails for the same job/material shortage.
 * Safe to call after a job is created or stock changes; failures never block actions.
 */
export async function emailStockShortages() {
  try {
    if (!process.env.RESEND_API_KEY) return;
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const sb = createAdminClient();
    const [{ data: jobs }, { data: stock }, { data: owners }, { data: setting }] = await Promise.all([
      sb.from('jobs').select('id,number,customer_name,status,is_test').in('status', ['queued', 'design', 'design_review', 'in_production', 'rework', 'qc']).eq('is_test', false),
      sb.rpc('stock_calculator_items'),
      sb.from('profiles').select('id').eq('role', 'owner').eq('active', true).is('deleted_at', null),
      sb.from('system_settings').select('value').eq('key', 'notifications').maybeSingle(),
    ]);
    const event = EMAIL_EVENTS.find(e => e.type === 'stock_shortage');
    if (!event || !emailEnabled(setting?.value as any, event) || !jobs?.length || !owners?.length || !Array.isArray(stock)) return;
    const stockByMaterial = new Map(stock.map((s: any) => [String(s.material_id), { quantity: Number(s.quantity), unit: String(s.unit || '') }]));
    const { data: items } = await sb.from('job_items').select('job_id,stock_usage').in('job_id', jobs.map((j: any) => j.id));
    if (!items?.length) return;
    const needs = new Map<string, Map<string, { name: string; quantity: number; unit: string }>>();
    for (const item of items as any[]) {
      const perJob = needs.get(item.job_id) || new Map();
      for (const u of Array.isArray(item.stock_usage) ? item.stock_usage : []) {
        const id = String(u?.materialId || ''), quantity = Number(u?.quantity);
        if (!id || !(quantity > 0)) continue;
        const old = perJob.get(id);
        if (old) old.quantity += quantity;
        else perJob.set(id, { name: String(u.materialName || id), quantity, unit: String(u.unit || '') });
      }
      needs.set(item.job_id, perJob);
    }
    for (const job of jobs as any[]) {
      const shortages: string[] = [];
      for (const [id, need] of needs.get(job.id) || []) {
        const available = stockByMaterial.get(id);
        if (!available || need.quantity > available.quantity) {
          const have = available?.quantity ?? 0;
          shortages.push(`${need.name}: needs ${need.quantity.toLocaleString('en-ZA')} ${need.unit}, available ${have.toLocaleString('en-ZA')} ${available?.unit || need.unit}`);
        }
      }
      if (!shortages.length) continue;
      const mark = await notificationMark(job.id);
      const rows = (owners as any[]).map(owner => ({
        user_id: owner.id, type: 'stock_shortage', title: 'Stock needed to complete an active job',
        body: shortages.join('\n'), job_id: job.id, dedupe_key: `stock_shortage:${job.id}:${owner.id}:${[...needs.get(job.id)!.keys()].sort().join(',')}`,
      }));
      const { error } = await sb.from('notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true });
      if (error) { console.error('Stock shortage notifications could not be recorded', error); continue; }
      await emailJobNotifications(job.id, mark, null);
    }
  } catch (e) { console.error('Stock shortage email check failed', e); }
}
