'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireOwner, requirePerm } from '@/lib/session';
import { friendlyError, money, fmtDate, invoiceTitle } from '@/lib/labels';
import { buildSpec } from '@/lib/spec';
import { emailJobNotifications, emailStockShortages, notificationMark, sendInvoiceEmail, type NotificationMark } from '@/lib/email';
import { EMAIL_EVENTS, emailSettingKey } from '@/lib/emailEvents';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildStatement } from '@/lib/statement';
import { loadStatementTx } from '@/lib/statementData';
import { bankRows, buildReminder } from '@/lib/reminder';
import { requestPasswordReset as requestSharedPasswordReset, completePasswordReset as completeSharedPasswordReset } from '@/lib/password-reset-actions';

type R = { ok: boolean; error?: string; noop?: boolean; data?: any };
const ok = (data?: any, noop?: boolean): R => ({ ok: true, data, noop });
const fail = (e: any): R => { console.error('Tashmak action failed:', e); return { ok: false, error: friendlyError(e) }; };
async function rpc(fn: string, args: any): Promise<R> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.rpc(fn, args);
    if (error) return fail(error);
    return ok(data, !!(data && data.noop));
  } catch (e) { return fail(e); }
}
/** Email the notifications a job action created (those not in the mark taken before it). Never fails the action itself. */
async function emailAfter(jobId: string | null | undefined, mark: NotificationMark) {
  if (!jobId) return;
  try { const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); await emailJobNotifications(jobId, mark, user?.id); }
  catch (e) { console.error('Job emails failed', e); }
}

/* ---------- quotes ---------- */
export async function setQuoteStatus(quoteId: string, status: string, note?: string | null): Promise<R> {
  const r = await rpc('set_quote_status', { p_quote: quoteId, p_status: status, p_note: note || null });
  revalidatePath('/quotes'); revalidatePath('/quotes/' + quoteId); return r;
}
export async function archiveRecord(kind: 'quote' | 'job' | 'customer', id: string, archive = true): Promise<R> {
  const r = await rpc('archive_record', { p_kind: kind, p_id: id, p_archive: archive });
  revalidatePath('/', 'layout'); return r;
}

/** The job is created with its first designer; the others are added straight after. */
async function addDesigners(r: R, ids: string[]) {
  if (!r.ok || r.data?.duplicate || ids.length < 2) return;
  const more = await rpc('job_assign', { p_job: r.data.id, p_stage: 'design', p_users: ids });
  if (!more.ok) r.data = { ...r.data, warning: 'The job was created, but only the first designer was assigned. Add the others under Manage.' };
}
export async function startJob(input: { quoteId: string; dueDate: string | null; priority: string; designRequired: boolean; designApproval: boolean; designerIds: string[]; productionIds: string[]; instructions: string; qc: Record<string, boolean>; itemMeta?: Record<string, { machine?: string; notes?: string }> }): Promise<R> {
  try {
    const sb = await createClient();
    const [{ data: qi, error: e1 }, { data: mats }, { data: fins }] = await Promise.all([
      sb.from('quote_items').select('*').eq('quote_id', input.quoteId).order('position'),
      sb.from('materials').select('id,name,data'), sb.from('finishing_options').select('id,name,data')]);
    if (e1 || !qi?.length) return fail(e1 || new Error('quote_needs_items'));
    const ctx = { materials: Object.fromEntries((mats || []).map((m: any) => [m.id, { ...m.data, name: m.name }])), finishing: Object.fromEntries((fins || []).map((f: any) => [f.id, { ...f.data, name: f.name }])) };
    const items = qi.map((q: any) => ({
      quote_item_id: q.id, product_name: q.product_name, category_name: q.category_name, profile: q.profile, qty_ordered: q.quantity,
      spec: [...buildSpec({ ...q.item, profile: q.profile }, ctx), ...(input.itemMeta?.[q.id]?.machine?.trim() ? [{ label: 'Machine', value: input.itemMeta[q.id].machine!.trim().slice(0, 200) }] : [])],
      instructions: [q.item?.notes, input.itemMeta?.[q.id]?.notes?.trim()].filter(Boolean).join('\n').slice(0, 2000) || null, requires_qc: !!input.qc[q.id], stock_usage: q.item?.excludeInventory ? [] : (q.item?.calc?.materialUsage || [])
    }));
    const since = await notificationMark();
    const r = await rpc('start_job', { p_quote: input.quoteId, p_due: input.dueDate || null, p_priority: input.priority, p_design_required: input.designRequired, p_design_approval: input.designApproval,
      p_designer: input.designRequired ? input.designerIds[0] || null : null, p_production: input.productionIds, p_items: items, p_instructions: input.instructions || null });
    if (input.designRequired) await addDesigners(r, input.designerIds);
    if (r.ok && !r.data?.duplicate) { await emailAfter(r.data?.id, since); await emailStockShortages(); }
    revalidatePath('/jobs'); revalidatePath('/quotes/' + input.quoteId); return r;
  } catch (e) { return fail(e); }
}

/* ---------- jobs ---------- */
export async function jobAction(jobId: string, action: string, note?: string | null): Promise<R> {
  const since = await notificationMark(jobId);
  const r = await rpc('job_action', { p_job: jobId, p_action: action, p_note: note || null });
  if (r.ok && !r.noop) { await emailAfter(jobId, since); await emailStockShortages(); }
  revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs'); return r;
}
export async function assignJob(jobId: string, stage: string, userIds: string[]): Promise<R> {
  const since = await notificationMark(jobId);
  const r = await rpc('job_assign', { p_job: jobId, p_stage: stage, p_users: userIds });
  if (r.ok && !r.noop) await emailAfter(jobId, since);
  revalidatePath('/jobs/' + jobId); return r;
}
export async function updateJobDetails(jobId: string, patch: any, expectedVersion?: number): Promise<R> {
  const r = await rpc('job_update_details', { p_job: jobId, p_patch: patch, p_expected_version: expectedVersion ?? null }); revalidatePath('/jobs/' + jobId); return r;
}
export async function addNote(jobId: string, note: string): Promise<R> {
  if (!note || !note.trim()) return { ok: false, error: 'Write a note first.' };
  if (note.length > 2000) return { ok: false, error: 'Notes are limited to 2000 characters.' };
  const r = await rpc('add_job_note', { p_job: jobId, p_note: note.trim() }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function recordQc(jobId: string, itemId: string | null, result: string, checked: number, rejected: number, notes: string): Promise<R> {
  const since = await notificationMark(jobId);
  const r = await rpc('record_qc', { p_job: jobId, p_item: itemId, p_result: result, p_checked: checked, p_rejected: rejected, p_notes: notes || null });
  if (r.ok) await emailAfter(jobId, since);
  revalidatePath('/jobs/' + jobId); return r;
}
export async function setQcResult(jobId: string, result: 'passed' | 'not_passed', note?: string | null): Promise<R> {
  if (!['passed', 'not_passed'].includes(result)) return { ok: false, error: 'Choose Passed or Not Passed.' };
  if (note && note.length > 500) return { ok: false, error: 'Keep the note under 500 characters.' };
  const since = await notificationMark(jobId);
  const r = await rpc('set_qc_result', { p_job: jobId, p_result: result, p_note: note || null });
  if (r.ok && !r.noop) await emailAfter(jobId, since);
  revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function createJob(i: { customerId: string; title: string; dueDate: string | null; priority: string; designRequired: boolean; designApproval: boolean; designerIds: string[]; productionIds: string[]; instructions: string; items: { product_name: string; qty_ordered: number; details: string; requires_qc: boolean }[] }): Promise<R> {
  if (!i.customerId) return { ok: false, error: 'Choose a customer.' };
  if (!Array.isArray(i.items) || !i.items.length) return { ok: false, error: 'Add at least one item.' };
  for (const [n, it] of i.items.entries()) { if (!it.product_name?.trim()) return { ok: false, error: `Item ${n + 1}: enter what is being made.` }; if (!(Number(it.qty_ordered) > 0)) return { ok: false, error: `Item ${n + 1}: quantity must be more than zero.` }; }
  if (i.title && i.title.length > 120) return { ok: false, error: 'Keep the job name under 120 characters.' };
  const since = await notificationMark();
  const r = await rpc('create_job', { p_customer: i.customerId, p_title: i.title || null, p_due: i.dueDate || null, p_priority: i.priority, p_design_required: i.designRequired, p_design_approval: i.designApproval,
    p_designer: i.designRequired ? i.designerIds[0] || null : null, p_production: i.productionIds, p_items: i.items.map(x => ({ product_name: x.product_name.trim(), qty_ordered: Number(x.qty_ordered), details: x.details || '', requires_qc: !!x.requires_qc })), p_instructions: i.instructions || null });
  if (i.designRequired) await addDesigners(r, i.designerIds);
  if (r.ok) { await emailAfter(r.data?.id, since); await emailStockShortages(); }
  revalidatePath('/jobs'); return r;
}
export async function updateProgress(jobId: string, itemId: string, inProd: number, completed: number, rejected: number, rework: number): Promise<R> {
  const r = await rpc('update_item_progress', { p_item: itemId, p_in_production: inProd, p_completed: completed, p_rejected: rejected, p_rework: rework }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function recordSupplied(jobId: string, itemId: string | null, description: string, qty: number, condition: string, notes: string): Promise<R> {
  const r = await rpc('record_supplied_item', { p_job: jobId, p_item: itemId, p_description: description, p_qty: qty, p_condition: condition || null, p_notes: notes || null }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function registerFile(jobId: string, itemId: string | null, kind: string, path: string, name: string, mime: string, size: number): Promise<R> {
  const r = await rpc('register_file', { p_job: jobId, p_quote: null, p_customer: null, p_item: itemId, p_kind: kind, p_path: path, p_name: name, p_mime: mime, p_size: size }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function setFinalFile(jobId: string, fileId: string, confirm?: boolean | string, reason?: string): Promise<R> {
  const r = await rpc('set_final_file', { p_file: fileId, p_confirm: confirm === true, p_reason: reason || null }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function markNotificationsRead(ids?: string[]): Promise<R> { const r = await rpc('mark_notifications_read', { p_ids: ids ?? null }); revalidatePath('/', 'layout'); return r; }

/* ---------- customers ---------- */
export type CustomerInput = { id?: string; name: string; company?: string; contact_name?: string; phone?: string; cell?: string; email?: string; vat_number?: string; address?: string; delivery_address?: string; notes?: string;
  opening_balance?: string; opening_balance_date?: string; credit_limit?: string; sales_rep?: string; statement_by?: string; accepts_einvoices?: boolean; vat_type?: string };
const optMoney = (x?: string) => { const t = (x ?? '').toString().replace(/[\s,R]/g, ''); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
export async function saveCustomer(v: CustomerInput): Promise<R> {
  const name = (v.name || '').trim();
  if (!name) return { ok: false, error: 'Customer name is required.' };
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return { ok: false, error: 'That email address does not look right.' };
  const t = (x?: string) => x?.trim() || null;
  const ob = optMoney(v.opening_balance), cl = optMoney(v.credit_limit);
  if (Number.isNaN(ob) || Number.isNaN(cl)) return { ok: false, error: 'Opening balance and credit limit must be numbers.' };
  if (v.opening_balance_date && !/^\d{4}-\d{2}-\d{2}$/.test(v.opening_balance_date)) return { ok: false, error: 'That opening balance date does not look right.' };
  const row = { name, company: t(v.company), contact_name: t(v.contact_name), phone: t(v.phone), cell: t(v.cell), email: t(v.email), vat_number: t(v.vat_number), address: t(v.address), delivery_address: t(v.delivery_address), notes: t(v.notes),
    opening_balance: ob, opening_balance_date: v.opening_balance_date || null, credit_limit: cl, sales_rep: t(v.sales_rep), statement_by: t(v.statement_by), accepts_einvoices: v.accepts_einvoices ?? null, vat_type: t(v.vat_type) };
  try {
    const sb = await createClient(); let res;
    if (v.id) res = await sb.from('customers').update(row).eq('id', v.id).select('id').single();
    else { const { data: { user } } = await sb.auth.getUser(); res = await sb.from('customers').insert({ ...row, created_by: user?.id }).select('id').single(); }
    if (res.error) { if (res.error.code === '23505') return { ok: false, error: 'A customer with that name and company already exists.' }; return fail(res.error); }
    revalidatePath('/customers'); return ok({ id: res.data.id });
  } catch (e) { return fail(e); }
}

/* ---------- employees (all privileged work happens inside the database) ---------- */
export async function createEmployee(v: { username: string; fullName: string; roleIds: string[]; password: string; email:string }): Promise<R> {
  const email=(v.email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {ok:false,error:'Enter a valid employee email address.'};
  const r = await rpc('create_employee_multi', { p_username: v.username, p_full_name: v.fullName, p_role_ids: v.roleIds, p_password: v.password, p_recovery_email: email, p_phone: null }); revalidatePath('/employees'); return r;
}
export async function requestPasswordReset(identifier: string): Promise<R> { return requestSharedPasswordReset(identifier); }
export async function completePasswordReset(email: string, code: string, password: string): Promise<R> { return completeSharedPasswordReset(email, code, password); }
export async function resetEmployeePassword(userId: string, pw: string): Promise<R> { return rpc('reset_employee_password', { p_user: userId, p_password: pw }); }
export async function setEmployeePay(userId: string, payType: string, amount: number, hoursPerWeek: number): Promise<R> {
  await requirePerm('salary.manage');
  if (!/^[0-9a-f-]{36}$/i.test(String(userId))) return { ok: false, error: 'Choose a valid person.' };
  if (!['hourly', 'daily', 'weekly', 'monthly'].includes(payType)) return { ok: false, error: 'Choose how this person is paid.' };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return { ok: false, error: 'Enter a pay amount above R0.' };
  if (!Number.isFinite(hoursPerWeek) || hoursPerWeek <= 0 || hoursPerWeek > 100) return { ok: false, error: 'Hours per week must be between 1 and 100.' };
  const r = await rpc('set_employee_pay', { p_user: userId, p_type: payType, p_amount: amount, p_hours: hoursPerWeek });
  revalidatePath('/employees'); return r;
}
export async function setEmployeeActive(userId: string, active: boolean): Promise<R> { const r = await rpc('set_employee_active', { p_user: userId, p_active: active }); revalidatePath('/employees'); return r; }
export async function updateEmployee(userId: string, fullName: string, roleIds: string[], phone: string, email:string): Promise<R> {
  const recovery=(email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recovery)) return {ok:false,error:'Enter a valid employee email address.'};
  const r = await rpc('update_employee_multi', { p_user: userId, p_full_name: fullName, p_role_ids: roleIds, p_phone: phone || null, p_recovery_email: recovery, p_clear_recovery: false }); revalidatePath('/employees'); revalidatePath('/employees/' + userId); revalidatePath('/dashboard'); return r;
}
export async function saveRole(id: string | null, name: string, description: string, permissions: string[]): Promise<R> { const r = await rpc('save_role', { p_id: id, p_name: name, p_description: description, p_perms: permissions }); revalidatePath('/roles'); revalidatePath('/employees'); return r; }
export async function deleteRole(id: string): Promise<R> { const r = await rpc('delete_role', { p_id: id }); revalidatePath('/roles'); revalidatePath('/employees'); return r; }
export async function createOwner(v: { email: string; username: string; fullName: string; password: string }): Promise<R> { const r = await rpc('create_owner', { p_email: v.email, p_username: v.username, p_full_name: v.fullName, p_password: v.password }); revalidatePath('/owners'); return r; }

export async function completeJobAccountingEntry(jobId: string, handoffConfirmed: boolean, invoiceSentConfirmed: boolean): Promise<R> {
  await requirePerm('sales.manage');
  if (handoffConfirmed !== true) return fail(new Error('handoff_confirmation_required'));
  if (invoiceSentConfirmed !== true) return fail(new Error('invoice_confirmation_required'));
  try {
    const result = await jobAction(jobId, 'complete_job', 'confirm_handoff_and_invoice_sent');
    revalidatePath('/jobs');
    revalidatePath('/completed');
    revalidatePath('/dashboard');
    return result;
  } catch (error) {
    return fail(error);
  }
}

const invoicePaths = (jobId?: string | null, quoteId?: string | null) => { revalidatePath('/invoices'); revalidatePath('/dashboard'); revalidatePath('/jobs'); revalidatePath('/reports'); if (jobId) { revalidatePath('/jobs/' + jobId); revalidatePath('/invoices/' + jobId); } if (quoteId) { revalidatePath('/quotes/' + quoteId); revalidatePath('/quotes/' + quoteId + '/invoice'); } };
/** Owner-only: create a standalone invoice from the product calculator's saved catalogue selections and exact totals. */
export async function createManualInvoiceFromCalculator(input: { customerId: string; requestId: string; quote: any; items: any[] }): Promise<R> {
  try {
    await requirePerm('sales.manage');
    if (!/^[0-9a-f-]{36}$/i.test(String(input.customerId || ''))) return { ok: false, error: 'Choose a customer.' };
    if (!/^[0-9a-f-]{36}$/i.test(String(input.requestId || ''))) return { ok: false, error: 'Refresh the page and try again.' };
    const totals = input.quote?.totals;
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50 || JSON.stringify(input).length > 900_000) return { ok: false, error: 'Add valid product items to the invoice.' };
    if (!totals || !num(totals.total) || !num(totals.subtotal) || !num(totals.vat) || totals.total <= 0 || totals.subtotal < 0 || totals.vat < 0 || Math.abs(totals.total - totals.subtotal - totals.vat) > 0.02 || (totals.vatEnabled && (!num(totals.vatRate) || totals.vatRate < 0 || totals.vatRate > 100)) || totals.errors?.length) return { ok: false, error: 'The calculator total is not valid.' };
    for (const [i, item] of input.items.entries()) {
      if (typeof item.product_id !== 'string' || !item.product_id || typeof item.product_name !== 'string' || !item.product_name.trim() ||
          !num(item.quantity) || item.quantity <= 0 || item.quantity > 1_000_000 ||
          !num(item.unit_price) || item.unit_price < 0 || item.unit_price > 100_000_000 ||
          !num(item.line_total) || item.line_total < 0 || !item.item?.calc?.ok) return { ok: false, error: `Line ${i + 1} has invalid calculator values. Recalculate it and try again.` };
    }
    const reference = String(input.quote?.reference || '').trim(), notes = String(input.quote?.notes || '').trim();
    if (reference.length > 160 || notes.length > 2000) return { ok: false, error: 'Reference or notes are too long.' };
    const result = await rpc('create_manual_invoice_from_calculator', {
      p_customer_id: input.customerId, p_request_id: input.requestId, p_totals: totals, p_items: input.items,
      p_reference: reference || null, p_notes: notes || null,
    });
    if (result.ok) { revalidatePath('/invoices'); revalidatePath('/dashboard'); revalidatePath('/reports'); revalidatePath('/customers/' + input.customerId); }
    return result;
  } catch (e) { return fail(e); }
}

/** Makes the deposit or final invoice from the saved quote; pressing it again after a quote change updates it and keeps its number. */
export async function createJobInvoice(jobId: string, kind: 'deposit' | 'final', percent?: number | null): Promise<R> {
  if (kind !== 'deposit' && kind !== 'final') return { ok: false, error: friendlyError('invalid_invoice_kind') };
  if (kind === 'deposit' && percent != null && !(Number.isFinite(percent) && percent >= 1 && percent <= 99)) return { ok: false, error: friendlyError('invalid_deposit_percent') };
  const r = await rpc('create_job_invoice', { p_job_id: jobId, p_kind: kind, p_percent: kind === 'deposit' ? (percent ?? null) : null });
  invoicePaths(jobId); return r;
}
/** Deposit invoice from an accepted quote before its job is started (Start job moves it onto the job). */
export async function createQuoteDepositInvoice(quoteId: string, percent?: number | null): Promise<R> {
  if (percent != null && !(Number.isFinite(percent) && percent >= 1 && percent <= 99)) return { ok: false, error: friendlyError('invalid_deposit_percent') };
  const r = await rpc('create_quote_deposit_invoice', { p_quote_id: quoteId, p_percent: percent ?? null });
  invoicePaths(null, quoteId); return r;
}
/** Invoice number and due date (before it is sent) and the email address it goes to. */
export async function updateJobInvoiceDetails(invoiceId: string, number: string, due: string, recipient: string): Promise<R> {
  const n = String(number || '').trim(), d = String(due || '').trim(), to = String(recipient || '').trim();
  if (n.length < 1 || n.length > 30) return { ok: false, error: friendlyError('invalid_invoice_number') };
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'Enter a valid due date.' };
  if (to && (to.length > 320 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(to))) return { ok: false, error: friendlyError('invalid_email') };
  const r = await rpc('update_job_invoice_details', { p_invoice_id: invoiceId, p_number: n, p_due: d || null, p_recipient: to || null });
  const l = await invoiceLinks(invoiceId); invoicePaths(l?.job_id, l?.quote_id); return r;
}
/** Emails the invoice PDF (made in the browser from the same figures shown on screen), then records it as sent. */
export async function emailJobInvoice(invoiceId: string, to: string, pdfBase64: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  try {
    const email = String(to || '').trim();
    if (email.length > 320 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return { ok: false, error: friendlyError('invalid_email') };
    // a real PDF, base64, under 3 MB
    if (typeof pdfBase64 !== 'string' || !pdfBase64.startsWith('JVBER') || pdfBase64.length > 4_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(pdfBase64)) return { ok: false, error: 'The invoice PDF could not be attached. Refresh and try again.' };
    const [{ data: inv, error }, { data: settings, error: setErr }] = await Promise.all([
      sb.from('job_invoices').select('id,job_id,quote_id,quote_number,kind,status,invoice_number,verified_total,deposit_percent,deducted,due_date,customer_name,job_number,job_description,source_snapshot').eq('id', invoiceId).maybeSingle(),
      sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
    ]);
    if (error || setErr) return fail(error || setErr);
    if (!inv) return { ok: false, error: friendlyError('invoice_not_found') };
    if (inv.status !== 'ready_for_invoice' && inv.status !== 'invoice_sent') return { ok: false, error: friendlyError('invoice_not_ready') };
    if (inv.status === 'ready_for_invoice') {
      // checked again in record_job_invoice_email; checking first means an out-of-date invoice is never emailed
      const { data: snap, error: e2 } = await sb.rpc('invoice_source_snapshot', { p_job_id: inv.job_id, p_quote_id: inv.quote_id });
      if (e2) return fail(e2);
      if (inv.kind !== 'manual' && JSON.stringify(snap) !== JSON.stringify(inv.source_snapshot)) return { ok: false, error: friendlyError('invoice_source_changed') };
    }
    const b: any = settings?.find(x => x.key === 'business')?.value || {};
    const iv: any = settings?.find(x => x.key === 'invoices')?.value || {};
    const title = invoiceTitle(b, inv).toLowerCase().replace(/^./, c => c.toUpperCase());
    const bank: [string, string][] = ([['Bank', iv.bankName], ['Account holder', iv.accountHolder], ['Account number', iv.accountNumber], ['Branch code', iv.branchCode], ['Account type', iv.accountType], ['Reference', iv.accountNumber ? inv.invoice_number : '']] as [string, string][]).filter(([, v]) => v && String(v).trim());
    await sendInvoiceEmail({
      to: email, replyTo: b.email || undefined, title, number: inv.invoice_number, customer: inv.customer_name,
      intro: inv.kind === 'deposit' ? `Please find attached the ${Number(inv.deposit_percent)}% deposit invoice for ${inv.job_number ? 'job ' + inv.job_number : 'quote ' + inv.quote_number}${inv.job_description ? ' (' + inv.job_description + ')' : ''}. Production starts once the deposit is paid.` : inv.kind === 'manual' ? `Please find attached invoice ${inv.invoice_number}.` : `Please find attached the invoice for job ${inv.job_number}${inv.job_description ? ' (' + inv.job_description + ')' : ''}.`,
      rows: ([[inv.kind === 'deposit' ? 'Deposit due' : 'Amount due', money(inv.verified_total)], ['Due date', inv.due_date ? fmtDate(inv.due_date) : ''], inv.kind === 'manual' ? ['Reference', inv.source_snapshot?.reference || ''] : inv.job_number ? ['Job', inv.job_number] : ['Quote', inv.quote_number || '']] as [string, string][]).filter(([, v]) => v),
      bank, business: b.name || 'Tashmak Design & Print', contact: [b.phone, b.email].filter(Boolean).join(' · '),
      pdfBase64, idempotencyKey: `invoice-email/${inv.id}/${email.toLowerCase()}/${Math.floor(Date.now() / 60000)}`,
    });
    const r = await rpc('record_job_invoice_email', { p_invoice_id: inv.id, p_to: email });
    invoicePaths(inv.job_id, inv.quote_id);
    if (!r.ok) return { ok: false, error: 'The email was sent, but Tashmak could not record it: ' + r.error };
    return ok();
  } catch (e) { return fail(e); }
}
/** Email a quote's PDF to the customer. A draft becomes sent. */
export async function emailQuote(quoteId: string, to: string, pdfBase64: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  try {
    const email = String(to || '').trim();
    if (email.length > 320 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return { ok: false, error: friendlyError('invalid_email') };
    if (typeof pdfBase64 !== 'string' || !pdfBase64.startsWith('JVBER') || pdfBase64.length > 4_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(pdfBase64)) return { ok: false, error: 'The quote PDF could not be attached. Refresh and try again.' };
    const [{ data: q, error }, { data: setting, error: setErr }] = await Promise.all([
      sb.from('quotes').select('id,number,status,valid_until,reference,totals,customers(name)').eq('id', quoteId).maybeSingle(),
      sb.from('system_settings').select('value').eq('key', 'business').maybeSingle(),
    ]);
    if (error || setErr) return fail(error || setErr);
    if (!q) return { ok: false, error: friendlyError('quote_not_found') };
    if (['declined', 'cancelled'].includes(q.status)) return { ok: false, error: 'This quote is ' + q.status + '. Reopen it before emailing it.' };
    const b: any = setting?.value || {}, customer: any = q.customers;
    await sendInvoiceEmail({
      what: 'quote', to: email, replyTo: b.email || undefined, title: 'Quote', number: q.number, customer: customer?.name || '', intro: `Please find attached quote ${q.number}. Reply to this email to accept it or to ask for changes.`,
      rows: ([['Total', money((q.totals as any)?.total)], ['Valid until', q.valid_until ? fmtDate(q.valid_until) : ''], ['Reference', q.reference || '']] as [string, string][]).filter(([, v]) => v),
      bank: [], business: b.name || 'Tashmak Design & Print', contact: [b.phone, b.email].filter(Boolean).join(' · '),
      pdfBase64, idempotencyKey: `quote-email/${q.id}/${email.toLowerCase()}/${Math.floor(Date.now() / 60000)}`,
    });
    if (q.status === 'draft') { const r = await setQuoteStatus(q.id, 'sent'); if (!r.ok) return { ok: false, error: 'The email was sent, but the quote could not be marked as sent: ' + r.error }; }
    return ok();
  } catch (e: any) { return e?.message === 'invoice_email_repeat' ? { ok: false, error: 'This quote was emailed a moment ago. Wait a minute before sending it again.' } : fail(e); }
}
/** Email a customer statement. The figures in the email are worked out again here from the database, not taken from the browser. */
export async function emailStatement(customerId: string, to: string, from: string, until: string, pdfBase64: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  try {
    const email = String(to || '').trim();
    if (email.length > 320 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return { ok: false, error: friendlyError('invalid_email') };
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!day.test(from) || !day.test(until) || from > until) return { ok: false, error: 'Choose a valid statement period.' };
    if (typeof pdfBase64 !== 'string' || !pdfBase64.startsWith('JVBER') || pdfBase64.length > 4_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(pdfBase64)) return { ok: false, error: 'The statement PDF could not be attached. Refresh and try again.' };
    const [{ data: c, error }, { data: settings, error: setErr }] = await Promise.all([
      sb.from('customers').select('id,name,company').eq('id', customerId).maybeSingle(),
      sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
    ]);
    if (error || setErr) return fail(error || setErr);
    if (!c) return { ok: false, error: 'This customer no longer exists.' };
    const s = buildStatement(await loadStatementTx(sb, c.id), from, until);
    const b: any = settings?.find(x => x.key === 'business')?.value || {};
    const iv: any = settings?.find(x => x.key === 'invoices')?.value || {};
    const overdue = s.ageing.slice(1).reduce((t, v) => t + v, 0);
    const bank = bankRows(iv);
    await sendInvoiceEmail({
      to: email, replyTo: b.email || undefined, title: 'Statement', number: fmtDate(until), customer: c.company || c.name, what: 'statement',
      intro: `Please find attached your account statement for ${fmtDate(from)} to ${fmtDate(until)}.`,
      rows: ([[s.closing < 0 ? 'Account in credit' : 'Balance due', money(Math.abs(s.closing))], ['Of which over 30 days', overdue > 0 ? money(overdue) : ''], ['Period', fmtDate(from) + ' to ' + fmtDate(until)]] as [string, string][]).filter(([, v]) => v),
      bank, business: b.name || 'Tashmak Design & Print', contact: [b.phone, b.email].filter(Boolean).join(' · '),
      pdfBase64, idempotencyKey: `statement-email/${c.id}/${from}/${until}/${email.toLowerCase()}/${Math.floor(Date.now() / 60000)}`,
    });
    return ok();
  } catch (e: any) { return e?.message === 'invoice_email_repeat' ? { ok: false, error: 'This statement was emailed a moment ago. Wait a minute before sending it again.' } : fail(e); }
}
/** Email a payment reminder for everything late. The figures come from the database; expected is what the screen showed, so nobody sends an amount they did not check. */
export async function sendPaymentReminder(customerId: string, to: string, expected: number): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  try {
    const email = String(to || '').trim();
    if (email.length > 320 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return { ok: false, error: friendlyError('invalid_email') };
    const [{ data: accounts, error }, { data: settings, error: setErr }] = await Promise.all([
      sb.rpc('customer_balances').eq('customer_id', customerId),
      sb.from('system_settings').select('key,value').in('key', ['business', 'invoices']),
    ]);
    if (error || setErr) return fail(error || setErr);
    const a = accounts?.[0];
    if (!a || !(Number(a.late) > 0)) return { ok: false, error: 'This customer has no late invoices now. Refresh the page.' };
    const r = buildReminder(a);
    if (r.due !== expected) return { ok: false, error: 'The amount just changed. Refresh the page and check it again.' };
    const b: any = settings?.find(x => x.key === 'business')?.value || {};
    const { data: claim, error: claimErr } = await sb.rpc('claim_payment_reminder', { p_customer: customerId, p_to: email, p_amount: r.due });
    if (claimErr) return fail(claimErr);
    try {
      await sendInvoiceEmail({
        to: email, replyTo: b.email || undefined, title: 'Payment reminder', number: '', customer: a.name, intro: r.intro, rows: r.rows, foot: r.foot,
        bank: bankRows(settings?.find(x => x.key === 'invoices')?.value), business: b.name || 'Tashmak Design & Print', contact: [b.phone, b.email].filter(Boolean).join(' · '),
        idempotencyKey: 'payment-reminder/' + claim,
      });
    } catch (e: any) {
      // only a clear refusal means nothing went out; after a lost connection the date stays, so nobody is chased twice
      if (/^resend/i.test(e?.message || '')) await sb.from('payment_reminders').delete().eq('id', claim);
      throw e;
    }
    revalidatePath('/invoices'); return ok();
  } catch (e) { return fail(e); }
}
/** A customer's Sage invoice lines, newest first, for "last charged" on the quote screen. Amounts exclude VAT. */
export async function customerPastPrices(customerId: string): Promise<R> {
  const { sb } = await requirePerm('sales.manage');
  if (!/^[0-9a-f-]{36}$/i.test(String(customerId || ''))) return { ok: true, data: [] };
  const { data, error } = await sb.from('sage_sales_lines').select('doc_date,number,item_code,description,qty,total')
    .eq('customer_id', customerId).gt('qty', 0).not('number', 'like', 'CRN%').order('doc_date', { ascending: false }).order('number', { ascending: false }).limit(5000);
  return error ? fail(error) : { ok: true, data };
}
async function invoiceLinks(invoiceId: string) { try { const sb = await createClient(); const { data } = await sb.from('job_invoices').select('job_id,quote_id').eq('id', invoiceId).maybeSingle(); return data; } catch { return null; } }
export async function markJobInvoiceSent(invoiceId: string): Promise<R> { const r = await rpc('mark_job_invoice_sent', { p_invoice_id: invoiceId }); const l = await invoiceLinks(invoiceId); invoicePaths(l?.job_id, l?.quote_id); revalidatePath('/invoices/manual/' + invoiceId); return r; }
export async function cancelJobInvoice(invoiceId: string, reason: string): Promise<R> {
  if (String(reason || '').trim().length < 3) return { ok: false, error: friendlyError('cancellation_reason_required') };
  const r = await rpc('cancel_job_invoice', { p_invoice_id: invoiceId, p_reason: String(reason).trim() }); const l = await invoiceLinks(invoiceId); invoicePaths(l?.job_id, l?.quote_id); revalidatePath('/invoices/manual/' + invoiceId); return r;
}
export async function recordJobInvoicePayment(invoiceId: string, jobId: string | null, amount: number, method: 'cash'|'eft'|'card'|'other', reference: string, note: string): Promise<R> {
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter a payment amount greater than zero.' };
  if (!['cash','eft','card','other'].includes(method)) return { ok: false, error: 'Choose a valid payment method.' };
  const r = await rpc('record_job_invoice_payment', { p_invoice_id: invoiceId, p_amount: amount, p_method: method, p_reference: reference || null, p_note: note || null });
  revalidatePath('/invoices'); revalidatePath('/invoices/manual/' + invoiceId); revalidatePath('/dashboard'); if (jobId) revalidatePath('/jobs/' + jobId); else revalidatePath('/quotes', 'layout'); return r;
}
export async function createPurchaseOrder(input: { supplier: string; expectedDate: string; notes: string; items: { stockItemId: string; quantity: number; unitCost: number }[] }): Promise<R> {
  await requirePerm('stock.manage');
  if (!input.supplier.trim()) return { ok: false, error: 'Enter a supplier name.' };
  if (!input.items.length || input.items.some(i => !i.stockItemId || !(i.quantity > 0) || i.unitCost < 0 || !Number.isFinite(i.quantity) || !Number.isFinite(i.unitCost))) return { ok: false, error: 'Add valid material quantities and costs.' };
  const r = await rpc('purchase_order_create', { p_supplier: input.supplier.trim(), p_expected_date: input.expectedDate || null, p_notes: input.notes || null, p_items: input.items.map(i => ({ stock_item_id: i.stockItemId, quantity: i.quantity, unit_cost: i.unitCost })) });
  revalidatePath('/stock'); revalidatePath('/purchase-orders'); return r;
}
export async function setPurchaseOrderStatus(id: string, status: 'ordered' | 'cancelled'): Promise<R> {
  await requirePerm('stock.manage');
  const r = await rpc('purchase_order_set_status', { p_order: id, p_status: status });
  revalidatePath('/stock'); revalidatePath('/purchase-orders'); return r;
}
export async function receivePurchaseOrder(id: string, lines: { itemId: string; quantity: number }[]): Promise<R> {
  await requirePerm('stock.manage');
  if (!lines.length || lines.some(x => !x.itemId || !(x.quantity > 0) || !Number.isFinite(x.quantity))) return { ok: false, error: 'Enter valid received quantities.' };
  const r = await rpc('purchase_order_receive', { p_order: id, p_lines: lines.map(x => ({ item_id: x.itemId, quantity: x.quantity })) });
  if (r.ok) await emailStockShortages();
  revalidatePath('/purchase-orders'); revalidatePath('/stock'); revalidatePath('/dashboard'); return r;
}

/* ---------- settings ---------- */
const PRIOS = ['low', 'normal', 'high', 'urgent'];
function validateSetting(key: string, v: any): string | null {
  const str = (x: any, max: number) => typeof x === 'string' && x.length <= max;
  const intIn = (x: any, a: number, b: number) => Number.isInteger(x) && x >= a && x <= b;
  if (!v || typeof v !== 'object') return 'Invalid settings';
  if (key === 'business') { if (!str(v.name, 120) || !v.name.trim()) return 'Business name is required.'; for (const k of ['address', 'phone', 'email', 'website', 'regNo', 'vatNo']) if (!str(v[k] ?? '', 400)) return k + ' is too long.'; if (!str(v.logo ?? '', 400000)) return 'Logo image is too large.'; }
  if (key === 'quotes' || key === 'jobs' || key === 'invoices') {
    if (!str(v.prefix ?? '', 10)) return 'Prefix is too long (max 10).'; if (!['YYYY', 'YY', 'none'].includes(v.yearFormat)) return 'Invalid year format.'; if (!str(v.separator ?? '', 3)) return 'Separator is too long.';
    if (!intIn(v.length, 1, 10)) return 'Digits must be 1–10.'; if (!intIn(v.startNumber, 1, 999999999)) return 'Start number must be 1 or more.';
  }
  if (key === 'quotes') { if (!intIn(v.expiryDays, 1, 365)) return 'Quote validity must be 1–365 days.'; if (!str(v.terms ?? '', 6000) || !str(v.paymentTerms ?? '', 2000) || !str(v.defaultNotes ?? '', 2000)) return 'Text is too long.'; }
  if (key === 'jobs') { if (!PRIOS.includes(v.defaultPriority)) return 'Invalid default priority.'; if (!intIn(v.defaultDueDays, 0, 365)) return 'Default due days must be 0–365.'; }
  if (key === 'workflow') { if (typeof v.designApprovalDefault !== 'boolean' || !Array.isArray(v.qcCategories) || v.qcCategories.some((c: any) => typeof c !== 'string')) return 'Invalid workflow settings.'; if (v.designDefault !== undefined && !['ask', 'yes', 'no'].includes(v.designDefault)) return 'Invalid design default.'; if (v.defaultInstructions !== undefined && (typeof v.defaultInstructions !== 'string' || v.defaultInstructions.length > 2000)) return 'Default job instructions are too long (max 2000).'; }
  if (key === 'notifications') {
    if (typeof v.inApp !== 'boolean') return 'Invalid notification settings.';
    const allowed = new Set(['inApp', ...EMAIL_EVENTS.map(e => emailSettingKey(e.type))]);
    if (Object.entries(v).some(([k, x]) => !allowed.has(k) || typeof x !== 'boolean')) return 'Invalid email notification settings.';
  }
  if (key === 'stock' && typeof v.purchaseOrdersEnabled !== 'boolean') return 'Invalid stock settings.';
  if (key === 'invoices') { if (!intIn(v.dueDays, 0, 365)) return 'Payment due days must be 0–365.'; if (!(typeof v.depositPercent === 'number' && v.depositPercent >= 1 && v.depositPercent <= 99)) return 'Deposit must be 1–99%.'; for (const k of ['bankName', 'accountHolder', 'accountNumber', 'branchCode', 'accountType']) if (!str(v[k] ?? '', 120)) return 'Banking details are too long.'; if (!str(v.paymentTerms ?? '', 2000)) return 'Payment terms are too long (max 2000).'; }
  return null;
}
export async function saveSystemSetting(key: string, value: any): Promise<R> {
  if (!['business', 'quotes', 'jobs', 'workflow', 'notifications', 'stock', 'invoices'].includes(key)) return { ok: false, error: 'Unknown setting.' };
  const bad = validateSetting(key, value); if (bad) return { ok: false, error: bad };
  try {
    const sb = await createClient(); const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from('system_settings').update({ value, updated_by: user?.id }).eq('key', key);
    if (error) return fail(error); revalidatePath('/settings'); return ok();
  } catch (e) { return fail(e); }
}

/* ---------- demo catalogue (placeholder pricing, clearly marked) ---------- */
export async function loadDemoCatalogue(): Promise<R> {
  try {
    const sb = await createClient();
    const { count } = await sb.from('products').select('id', { count: 'exact', head: true });
    if (count && count > 0) return { ok: false, error: 'Products already exist — the starter catalogue was not loaded.' };
    const mod: any = await import('@/calculator/seed.js'); const seed = (mod.makeSeed || mod.default?.makeSeed)();
    const tables: [string, any[]][] = [['product_categories', seed.categories], ['materials', seed.materials], ['machines', seed.machines], ['labour_types', seed.labour], ['finishing_options', seed.finishing], ['products', seed.products]];
    for (const [t, rows] of tables) {
      const { error } = await sb.from(t).upsert(rows.map((r: any) => ({ id: r.id, name: r.name, data: { ...r, demo: false } })), { onConflict: 'id' });
      if (error) return fail(error);
    }
    const s = seed.settings; await sb.from('pricing_settings').update({ data: { demo: false, pricing: s.pricing, calc: s.calc, vat: s.vat, discount: s.discount } }).eq('id', 1);
    revalidatePath('/products'); return ok();
  } catch (e) { return fail(e); }
}

/* ---------- quote saving (the calculator hands over the finished quote; the database function stores it atomically) ---------- */
const num = (x: any) => typeof x === 'number' && Number.isFinite(x);
export async function saveQuoteAction(input: { customerId: string; requestId: string; quote: any; items: any[]; isTest?: boolean }): Promise<R> {
  try {
    const { quote: q, items } = input;
    if (!input.customerId) return { ok: false, error: 'Choose a customer first.' };
    if (!Array.isArray(items) || !items.length) return { ok: false, error: 'Add at least one item.' };
    if (JSON.stringify(input).length > 900_000) return { ok: false, error: 'This quote is too large to save.' };
    if (!q || !q.totals || !num(q.totals.total) || q.totals.total < 0) return { ok: false, error: 'The quote total is not valid.' };
    for (const [i, it] of items.entries()) {
      if (it.quote_item_id != null && !/^[0-9a-f-]{36}$/i.test(String(it.quote_item_id))) it.quote_item_id = null;
      if (!it.product_name || !num(it.quantity) || it.quantity <= 0 || !num(it.unit_price) || it.unit_price < 0 || !num(it.line_total) || it.line_total < 0) return { ok: false, error: `Line ${i + 1} has invalid values.` };
    }
    const sb = await createClient(); let copiedFrom: string | null = null;
    if (!q.id && q.copied_from_number) { const { data } = await sb.from('quotes').select('id').eq('number', q.copied_from_number).maybeSingle(); copiedFrom = data?.id || null; }
    const pq: any = { customer_id: input.customerId, quote_date: q.quote_date, valid_until: q.valid_until || '', reference: q.reference, notes: q.notes, terms: q.terms, payment_terms: q.payment_terms,
      discount: q.discount || {}, pricing_snapshot: q.pricing_snapshot || {}, totals: q.totals };
    if (q.payment_option != null) {
      if (q.payment_option !== 'deposit' && q.payment_option !== 'full') return { ok: false, error: friendlyError('invalid_payment_option') };
      if (q.payment_option === 'deposit' && !(num(q.deposit_percent) && q.deposit_percent >= 1 && q.deposit_percent <= 99)) return { ok: false, error: friendlyError('invalid_deposit_percent') };
      pq.payment_option = q.payment_option; pq.deposit_percent = q.payment_option === 'deposit' ? q.deposit_percent : null;
    }
    if (q.id) { pq.id = q.id; if (q.expected_version) pq.expected_version = q.expected_version; } else { pq.client_request_id = input.requestId; if (copiedFrom) pq.copied_from = copiedFrom; }
    const { data, error } = await sb.rpc('save_quote', { p_quote: pq, p_items: items });
    if (error) return fail(error);
    if (input.isTest && data?.id) { const { error: markError } = await sb.from('quotes').update({ is_test: true }).eq('id', data.id); if (markError) return fail(markError); }
    revalidatePath('/quotes'); revalidatePath('/customers'); if (data?.reopened) { revalidatePath('/jobs'); revalidatePath('/invoices'); } return ok(data);
  } catch (e) { return fail(e); }
}


/* ---------- stock management ---------- */
export async function createStockMaterial(name: string, unit: string, minimum: number, supplier?: string, notes?: string, initialQuantity = 0): Promise<R> {
  await requirePerm('stock.manage');
  if (!name.trim()) return { ok: false, error: 'Enter a material name.' };
  if (!['sheets','m²','m','kg','units'].includes(unit)) return { ok: false, error: 'Choose a valid stock unit.' };
  if (!Number.isFinite(initialQuantity) || initialQuantity < 0 || !Number.isFinite(minimum) || minimum < 0) return { ok: false, error: 'Enter valid non-negative stock quantities.' };
  const r = await rpc('stock_create_material', { p_name: name.trim(), p_unit: unit, p_minimum: minimum, p_supplier: supplier || null, p_notes: notes || null, p_initial_quantity: initialQuantity });
  revalidatePath('/stock'); revalidatePath('/products'); return r;
}
export async function receiveStock(itemId: string, quantity: number, supplier?: string, note?: string): Promise<R> {
  await requirePerm('stock.manage');
  if (!itemId || !Number.isFinite(quantity) || quantity <= 0) return { ok: false, error: 'Enter a valid quantity greater than zero.' };
  const r = await rpc('stock_receive', { p_item: itemId, p_quantity: quantity, p_supplier: supplier || null, p_note: note || null });
  if (r.ok) await emailStockShortages();
  revalidatePath('/stock'); return r;
}
export async function adjustStock(itemId: string, quantity: number, note: string): Promise<R> {
  await requirePerm('stock.manage');
  if (!itemId || !Number.isFinite(quantity) || quantity < 0 || !note?.trim() || note.trim().length < 3) return { ok: false, error: 'Enter a valid quantity and an adjustment reason (at least 3 characters).' };
  const r = await rpc('stock_adjust', { p_item: itemId, p_new_quantity: quantity, p_note: note.trim() });
  if (r.ok) await emailStockShortages();
  revalidatePath('/stock'); return r;
}

export async function useStock(itemId: string, quantity: number, note: string): Promise<R> {
  await requirePerm('stock.manage');
  if (!itemId || !Number.isFinite(quantity) || quantity <= 0 || !note?.trim() || note.trim().length < 3) return { ok: false, error: 'Enter a valid quantity and reason for use (at least 3 characters).' };
  const r = await rpc('stock_use', { p_item: itemId, p_quantity: quantity, p_note: note.trim() });
  if (r.ok) await emailStockShortages();
  revalidatePath('/stock'); return r;
}


/** Owner-only: delete a customer with no quotes, jobs or files (others must be archived). */
export async function deleteCustomer(id: string): Promise<R> {
  try {
    await requirePerm('sales.manage');
    if (!id) return { ok: false, error: 'Choose a customer.' };
    const r = await rpc('customer_delete', { p_id: id });
    if (r.ok) revalidatePath('/customers');
    return r;
  } catch (e) { return fail(e); }
}

/** Main owner only: delete a quote with its jobs, invoices and payments, and put back stock those jobs used. */
export async function deleteQuoteEverything(id: string): Promise<R> {
  try {
    await requireOwner();
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return { ok: false, error: 'Choose a quote.' };
    const r = await rpc('quote_delete_everything', { p_quote: id });
    if (r.ok) revalidatePath('/', 'layout');
    return r;
  } catch (e) { return fail(e); }
}

/** Main owner only (checked in the database): delete an invoice, its older versions, payments and history. */
export async function deleteInvoice(id: string): Promise<R> {
  try {
    await requireOwner();
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return { ok: false, error: 'Choose an invoice.' };
    const r = await rpc('invoice_delete', { p_invoice: id });
    if (r.ok) revalidatePath('/', 'layout');
    return r;
  } catch (e) { return fail(e); }
}

/** Owner-only: delete a stock item, its movements and its catalogue material (also removed from product lines). */
export async function deleteStockItem(itemId: string): Promise<R> {
  try {
    await requirePerm('sales.manage');
    if (!itemId) return { ok: false, error: 'Choose a stock item.' };
    const r = await rpc('stock_delete_item', { p_item: itemId });
    if (r.ok) await emailStockShortages();
    revalidatePath('/stock'); revalidatePath('/products'); return r;
  } catch (e) { return fail(e); }
}

export async function testDataCleanupPreview(): Promise<R> {
  try { const sb = await createClient(); const { data, error } = await sb.rpc('test_data_cleanup_preview'); if (error) return fail(error); return ok(data); }
  catch (e) { return fail(e); }
}
export async function executeTestDataCleanup(): Promise<R> {
  try { await requireOwner(); const sb = await createClient(); const { data, error } = await sb.rpc('test_data_cleanup_execute'); if (error) return fail(error); revalidatePath('/', 'layout'); return ok(data); }
  catch (e) { return fail(e); }
}


/* ---------- owner-only normal operational data cleanup ---------- */
export async function normalDataCleanupPreview(): Promise<R> {
  try { await requireOwner(); const sb = await createClient(); const { data, error } = await sb.rpc('normal_data_cleanup_preview'); if (error) return fail(error); return ok(data); }
  catch (e) { return fail(e); }
}
export async function executeNormalDataCleanup(): Promise<R> {
  try { await requireOwner(); const sb = await createClient(); const { data, error } = await sb.rpc('normal_data_cleanup_execute'); if (error) return fail(error); revalidatePath('/', 'layout'); return ok(data); }
  catch (e) { return fail(e); }
}
