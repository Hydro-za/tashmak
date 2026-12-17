'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireOwner, requirePerm } from '@/lib/session';
import { friendlyError } from '@/lib/labels';
import { buildSpec } from '@/lib/spec';
import { sendJobAssignedEmails, sendJobCompletedEmails } from '@/lib/email';
import { createAdminClient } from '@/lib/supabase/admin';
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

/* ---------- quotes ---------- */
export async function setQuoteStatus(quoteId: string, status: string, note?: string | null): Promise<R> {
  const r = await rpc('set_quote_status', { p_quote: quoteId, p_status: status, p_note: note || null });
  revalidatePath('/quotes'); revalidatePath('/quotes/' + quoteId); return r;
}
export async function archiveRecord(kind: 'quote' | 'job' | 'customer', id: string, archive = true): Promise<R> {
  const r = await rpc('archive_record', { p_kind: kind, p_id: id, p_archive: archive });
  revalidatePath('/', 'layout'); return r;
}

export async function startJob(input: { quoteId: string; dueDate: string | null; priority: string; designRequired: boolean; designApproval: boolean; designerId: string | null; productionIds: string[]; instructions: string; qc: Record<string, boolean>; itemMeta?: Record<string, { machine?: string; notes?: string }> }): Promise<R> {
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
    const r = await rpc('start_job', { p_quote: input.quoteId, p_due: input.dueDate || null, p_priority: input.priority, p_design_required: input.designRequired, p_design_approval: input.designApproval,
      p_designer: input.designRequired ? input.designerId : null, p_production: input.productionIds, p_items: items, p_instructions: input.instructions || null });
    revalidatePath('/jobs'); revalidatePath('/quotes/' + input.quoteId); return r;
  } catch (e) { return fail(e); }
}

/* ---------- jobs ---------- */
async function notifyJobCompleted(jobId: string, completedBy: string) {
  const sb = createAdminClient();
  const [{ data: job }, { data: employee }] = await Promise.all([
    sb.from('jobs').select('number,title,customer_name,customer_id').eq('id', jobId).maybeSingle(),
    sb.from('profiles').select('full_name,username').eq('id', completedBy).maybeSingle()
  ]);
  if (!job) return;
  let customerName = job.customer_name || 'Customer';
  if (!job.customer_name && job.customer_id) {
    const { data: customer } = await sb.from('customers').select('name').eq('id', job.customer_id).maybeSingle();
    customerName = customer?.name || customerName;
  }
  await sendJobCompletedEmails({
    jobNumber: job.number, jobTitle: job.title || 'Production job', customerName,
    employeeName: employee?.full_name || 'Tashmak team member', employeeId: employee?.username || '',
    jobUrl: (process.env.NEXT_PUBLIC_APP_URL || 'https://tashmak-system.vercel.app') + '/jobs/' + jobId
  });
}
export async function jobAction(jobId: string, action: string, note?: string | null): Promise<R> {
  const r = await rpc('job_action', { p_job: jobId, p_action: action, p_note: note || null });
  if (r.ok && !r.noop && action === 'production_complete' && r.data?.status === 'completed') {
    try { const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (user?.id) await notifyJobCompleted(jobId, user.id); }
    catch (e) { console.error('Job completion email failed', e); }
  }
  revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs'); return r;
}
export async function assignJob(jobId: string, stage: string, userIds: string[]): Promise<R> {
  const r = await rpc('job_assign', { p_job: jobId, p_stage: stage, p_users: userIds });
  if (r.ok && !r.noop && userIds.length) {
    const sb = await createClient();
    const [{data: job},{data: customer},{data: employees}] = await Promise.all([
      sb.from('jobs').select('number,title,customer_name,customer_id,instructions').eq('id',jobId).maybeSingle(),
      sb.from('jobs').select('customer_id').eq('id',jobId).maybeSingle().then(async x=>x.data?.customer_id?sb.from('customers').select('name').eq('id',x.data.customer_id).maybeSingle():{data:null}),
      sb.from('profiles').select('id,full_name,username').in('id',userIds).eq('active',true)
    ]);
    if (job && employees?.length) {
      const { data: recoveryRows } = await createAdminClient().from('employee_recovery').select('user_id,email').in('user_id',employees.map((e:any)=>e.id));
      const recoveryByUser = new Map<string,string>((recoveryRows || []).map((r:any)=>[r.user_id,r.email] as [string,string]));
      await sendJobAssignedEmails(employees.filter((e:any)=>recoveryByUser.has(e.id)).map((e:any)=>({email:recoveryByUser.get(e.id),name:e.full_name,employeeId:e.username})),{jobNumber:job.number,jobTitle:job.title||'Production job',customerName:job.customer_name||customer?.name||'Customer',description:job.instructions||'Please review the job details in Tashmak System.',assignedBy:'Tashmak System',jobUrl:(process.env.NEXT_PUBLIC_APP_URL||'https://tashmak-system.vercel.app')+'/my-jobs/'+jobId});
    }
  }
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
  const r = await rpc('record_qc', { p_job: jobId, p_item: itemId, p_result: result, p_checked: checked, p_rejected: rejected, p_notes: notes || null });
  if (r.ok && r.data?.status === 'completed') {
    try { const sb = await createClient(); const { data: { user } } = await sb.auth.getUser(); if (user?.id) await notifyJobCompleted(jobId, user.id); }
    catch (e) { console.error('Job completion email failed', e); }
  }
  revalidatePath('/jobs/' + jobId); return r;
}
export async function setQcResult(jobId: string, result: 'passed' | 'not_passed', note?: string | null): Promise<R> {
  if (!['passed', 'not_passed'].includes(result)) return { ok: false, error: 'Choose Passed or Not Passed.' };
  if (note && note.length > 500) return { ok: false, error: 'Keep the note under 500 characters.' };
  const r = await rpc('set_qc_result', { p_job: jobId, p_result: result, p_note: note || null }); revalidatePath('/jobs/' + jobId); revalidatePath('/my-jobs/' + jobId); return r;
}
export async function createJob(i: { customerId: string; title: string; dueDate: string | null; priority: string; designRequired: boolean; designApproval: boolean; designerId: string | null; productionIds: string[]; instructions: string; items: { product_name: string; qty_ordered: number; details: string; requires_qc: boolean }[] }): Promise<R> {
  if (!i.customerId) return { ok: false, error: 'Choose a customer.' };
  if (!Array.isArray(i.items) || !i.items.length) return { ok: false, error: 'Add at least one item.' };
  for (const [n, it] of i.items.entries()) { if (!it.product_name?.trim()) return { ok: false, error: `Item ${n + 1}: enter what is being made.` }; if (!(Number(it.qty_ordered) > 0)) return { ok: false, error: `Item ${n + 1}: quantity must be more than zero.` }; }
  if (i.title && i.title.length > 120) return { ok: false, error: 'Keep the job name under 120 characters.' };
  const r = await rpc('create_job', { p_customer: i.customerId, p_title: i.title || null, p_due: i.dueDate || null, p_priority: i.priority, p_design_required: i.designRequired, p_design_approval: i.designApproval,
    p_designer: i.designRequired ? i.designerId : null, p_production: i.productionIds, p_items: i.items.map(x => ({ product_name: x.product_name.trim(), qty_ordered: Number(x.qty_ordered), details: x.details || '', requires_qc: !!x.requires_qc })), p_instructions: i.instructions || null });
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
export async function saveCustomer(v: { id?: string; name: string; company?: string; phone?: string; email?: string; address?: string; notes?: string }): Promise<R> {
  const name = (v.name || '').trim();
  if (!name) return { ok: false, error: 'Customer name is required.' };
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return { ok: false, error: 'That email address does not look right.' };
  const row = { name, company: v.company?.trim() || null, phone: v.phone?.trim() || null, email: v.email?.trim() || null, address: v.address?.trim() || null, notes: v.notes?.trim() || null };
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
  await requireOwner();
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

export async function saveJobInvoice(jobId: string, invoiceNumber: string, verifiedTotal: number): Promise<R> { const r = await rpc('save_job_invoice', { p_job_id: jobId, p_invoice_number: invoiceNumber, p_verified_total: verifiedTotal }); revalidatePath('/invoices'); revalidatePath('/dashboard'); revalidatePath('/jobs'); revalidatePath('/jobs/' + jobId); return r; }
export async function markJobInvoiceSent(invoiceId: string): Promise<R> { const r = await rpc('mark_job_invoice_sent', { p_invoice_id: invoiceId }); revalidatePath('/invoices'); revalidatePath('/dashboard'); revalidatePath('/jobs'); return r; }
export async function cancelJobInvoice(invoiceId: string, reason: string): Promise<R> { const r = await rpc('cancel_job_invoice', { p_invoice_id: invoiceId, p_reason: reason }); revalidatePath('/invoices'); revalidatePath('/dashboard'); return r; }
export async function recordJobInvoicePayment(invoiceId: string, jobId: string, amount: number, method: 'cash'|'eft'|'card'|'other', reference: string, note: string): Promise<R> {
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter a payment amount greater than zero.' };
  if (!['cash','eft','card','other'].includes(method)) return { ok: false, error: 'Choose a valid payment method.' };
  const r = await rpc('record_job_invoice_payment', { p_invoice_id: invoiceId, p_amount: amount, p_method: method, p_reference: reference || null, p_note: note || null });
  revalidatePath('/invoices'); revalidatePath('/dashboard'); revalidatePath('/jobs/' + jobId); return r;
}

/* ---------- supplier purchase orders ---------- */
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
  revalidatePath('/purchase-orders'); revalidatePath('/stock'); revalidatePath('/dashboard'); return r;
}

/* ---------- settings ---------- */
const PRIOS = ['low', 'normal', 'high', 'urgent'];
function validateSetting(key: string, v: any): string | null {
  const str = (x: any, max: number) => typeof x === 'string' && x.length <= max;
  const intIn = (x: any, a: number, b: number) => Number.isInteger(x) && x >= a && x <= b;
  if (!v || typeof v !== 'object') return 'Invalid settings';
  if (key === 'business') { if (!str(v.name, 120) || !v.name.trim()) return 'Business name is required.'; for (const k of ['address', 'phone', 'email', 'website', 'regNo', 'vatNo']) if (!str(v[k] ?? '', 400)) return k + ' is too long.'; if (!str(v.logo ?? '', 400000)) return 'Logo image is too large.'; }
  if (key === 'quotes' || key === 'jobs') {
    if (!str(v.prefix ?? '', 10)) return 'Prefix is too long (max 10).'; if (!['YYYY', 'YY', 'none'].includes(v.yearFormat)) return 'Invalid year format.'; if (!str(v.separator ?? '', 3)) return 'Separator is too long.';
    if (!intIn(v.length, 1, 10)) return 'Digits must be 1–10.'; if (!intIn(v.startNumber, 1, 999999999)) return 'Start number must be 1 or more.';
  }
  if (key === 'quotes') { if (!intIn(v.expiryDays, 1, 365)) return 'Quote validity must be 1–365 days.'; if (!str(v.terms ?? '', 6000) || !str(v.paymentTerms ?? '', 2000) || !str(v.defaultNotes ?? '', 2000)) return 'Text is too long.'; }
  if (key === 'jobs') { if (!PRIOS.includes(v.defaultPriority)) return 'Invalid default priority.'; if (!intIn(v.defaultDueDays, 0, 365)) return 'Default due days must be 0–365.'; }
  if (key === 'workflow') { if (typeof v.designApprovalDefault !== 'boolean' || !Array.isArray(v.qcCategories) || v.qcCategories.some((c: any) => typeof c !== 'string')) return 'Invalid workflow settings.'; if (v.designDefault !== undefined && !['ask', 'yes', 'no'].includes(v.designDefault)) return 'Invalid design default.'; if (v.defaultInstructions !== undefined && (typeof v.defaultInstructions !== 'string' || v.defaultInstructions.length > 2000)) return 'Default job instructions are too long (max 2000).'; }
  if (key === 'notifications' && typeof v.inApp !== 'boolean') return 'Invalid notification settings.';
  if (key === 'stock' && typeof v.purchaseOrdersEnabled !== 'boolean') return 'Invalid stock settings.';
  return null;
}
export async function saveSystemSetting(key: string, value: any): Promise<R> {
  if (!['business', 'quotes', 'jobs', 'workflow', 'notifications', 'stock'].includes(key)) return { ok: false, error: 'Unknown setting.' };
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
    if (count && count > 0) return { ok: false, error: 'Products already exist — demo data was not loaded.' };
    const mod: any = await import('@/calculator/seed.js'); const seed = (mod.makeSeed || mod.default?.makeSeed)();
    const tables: [string, any[]][] = [['product_categories', seed.categories], ['materials', seed.materials], ['machines', seed.machines], ['labour_types', seed.labour], ['finishing_options', seed.finishing], ['products', seed.products]];
    for (const [t, rows] of tables) {
      const { error } = await sb.from(t).upsert(rows.map((r: any) => ({ id: r.id, name: r.name, data: r })), { onConflict: 'id' });
      if (error) return fail(error);
    }
    const s = seed.settings; await sb.from('pricing_settings').update({ data: { demo: true, pricing: s.pricing, calc: s.calc, vat: s.vat, discount: s.discount } }).eq('id', 1);
    revalidatePath('/products'); return ok();
  } catch (e) { return fail(e); }
}

/* ---------- quote saving (the calculator hands over the finished quote; the database function stores it atomically) ---------- */
const num = (x: any) => typeof x === 'number' && Number.isFinite(x);
export async function saveQuoteAction(input: { customerId: string; requestId: string; quote: any; items: any[] }): Promise<R> {
  try {
    const { quote: q, items } = input;
    if (!input.customerId) return { ok: false, error: 'Choose a customer first.' };
    if (!Array.isArray(items) || !items.length) return { ok: false, error: 'Add at least one item.' };
    if (JSON.stringify(input).length > 900_000) return { ok: false, error: 'This quote is too large to save.' };
    if (!q || !q.totals || !num(q.totals.total) || q.totals.total < 0) return { ok: false, error: 'The quote total is not valid.' };
    for (const [i, it] of items.entries()) {
      if (!it.product_name || !num(it.quantity) || it.quantity <= 0 || !num(it.unit_price) || it.unit_price < 0 || !num(it.line_total) || it.line_total < 0) return { ok: false, error: `Line ${i + 1} has invalid values.` };
    }
    const sb = await createClient(); let copiedFrom: string | null = null;
    if (!q.id && q.copied_from_number) { const { data } = await sb.from('quotes').select('id').eq('number', q.copied_from_number).maybeSingle(); copiedFrom = data?.id || null; }
    const pq: any = { customer_id: input.customerId, quote_date: q.quote_date, valid_until: q.valid_until || '', reference: q.reference, notes: q.notes, terms: q.terms, payment_terms: q.payment_terms,
      discount: q.discount || {}, pricing_snapshot: q.pricing_snapshot || {}, totals: q.totals };
    if (q.id) { pq.id = q.id; if (q.expected_version) pq.expected_version = q.expected_version; } else { pq.client_request_id = input.requestId; if (copiedFrom) pq.copied_from = copiedFrom; }
    const { data, error } = await sb.rpc('save_quote', { p_quote: pq, p_items: items });
    if (error) return fail(error);
    revalidatePath('/quotes'); revalidatePath('/customers'); return ok(data);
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
  revalidatePath('/stock'); return r;
}
export async function adjustStock(itemId: string, quantity: number, note: string): Promise<R> {
  await requirePerm('stock.manage');
  if (!itemId || !Number.isFinite(quantity) || quantity < 0 || !note?.trim() || note.trim().length < 3) return { ok: false, error: 'Enter a valid quantity and an adjustment reason (at least 3 characters).' };
  const r = await rpc('stock_adjust', { p_item: itemId, p_new_quantity: quantity, p_note: note.trim() });
  revalidatePath('/stock'); return r;
}

export async function useStock(itemId: string, quantity: number, note: string): Promise<R> {
  await requirePerm('stock.manage');
  if (!itemId || !Number.isFinite(quantity) || quantity <= 0 || !note?.trim() || note.trim().length < 3) return { ok: false, error: 'Enter a valid quantity and reason for use (at least 3 characters).' };
  const r = await rpc('stock_use', { p_item: itemId, p_quantity: quantity, p_note: note.trim() });
  revalidatePath('/stock'); return r;
}


/** Remove only the explicitly seeded demo inventory and its audit movements. */
export async function deleteDemoStock(): Promise<R> {
  try {
    const { sb } = await requireOwner();
    const { data: demoMaterials, error: materialError } = await sb
      .from('materials').select('id,data').eq('data->>demo', 'true');
    if (materialError) return fail(materialError);
    const demoMaterialIds = (demoMaterials || []).map((m: any) => m.id);
    if (!demoMaterialIds.length) return ok({ deleted: 0 }, true);

    const { data: demoItems, error: itemError } = await sb
      .from('stock_items').select('id')
      .in('material_id', demoMaterialIds)
      .like('notes', 'DEMO TEST STOCK%');
    if (itemError) return fail(itemError);
    const ids = (demoItems || []).map((item: any) => item.id);
    if (!ids.length) return ok({ deleted: 0 }, true);

    const { error: movementError } = await sb.from('stock_movements').delete().in('stock_item_id', ids);
    if (movementError) return fail(movementError);
    const { error: deleteError } = await sb.from('stock_items').delete().in('id', ids);
    if (deleteError) return fail(deleteError);

    revalidatePath('/stock');
    return ok({ deleted: ids.length });
  } catch (e) { return fail(e); }
}
