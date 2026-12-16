// Quote -> job -> invoice -> payment workflow against a LOCAL Supabase (npx supabase start). Never point this at production:
// it refuses any URL that is not localhost. Run: LOCAL_SUPABASE_URL=http://127.0.0.1:54321 LOCAL_SUPABASE_KEY=<publishable> node tests/db_workflow.test.js
const assert = require('assert'); const { createClient } = require('@supabase/supabase-js');
const url = process.env.LOCAL_SUPABASE_URL, key = process.env.LOCAL_SUPABASE_KEY;
if (!url || !key) { console.log('DB workflow: skipped (set LOCAL_SUPABASE_URL / LOCAL_SUPABASE_KEY)'); process.exit(0); }
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'refusing to run against a non-local database');
const sb = createClient(url, key, { auth: { persistSession: false } });
const ok = async (p, label) => { const r = await p; assert.ok(!r.error, `${label}: ${r.error && r.error.message}`); return r.data; };
const bad = async (p, label) => { const r = await p; assert.ok(r.error, `${label}: expected an error but it succeeded`); return r.error; };
(async () => {
  await ok(sb.auth.signInWithPassword({ email: 'owner@test.local', password: 'LocalTest#2026' }), 'login');
  const cust = await ok(sb.from('customers').insert({ name: 'Workflow Test ' + Date.now() }).select('id').single(), 'customer');
  const prodRole = await ok(sb.from('roles').select('id').eq('name', 'Production').single(), 'production role');
  const uname = 'wf' + Date.now().toString().slice(-8);
  const emp = await ok(sb.rpc('create_employee_multi', { p_username: uname, p_full_name: 'WF Worker', p_role_ids: [prodRole.id], p_password: 'Worker#12345' }), 'create employee');
  const empId = emp.id || emp.user_id || (typeof emp === 'string' ? emp : null); assert.ok(empId, 'employee id: ' + JSON.stringify(emp));
  const total = 287.5; // 100 x 2.50 = 250 + 15% VAT
  const q = await ok(sb.rpc('save_quote', { p_quote: { customer_id: cust.id, quote_date: '2026-12-16', valid_until: '2027-01-16', client_request_id: 'wf-' + Date.now(), discount: {}, pricing_snapshot: {}, totals: { revenue: 250, vat: 37.5, total, vatEnabled: true, vatMode: 'exclusive', vatRate: 15 } },
    p_items: [{ product_name: 'Business cards', category_name: 'Print', quantity: 100, unit_price: 2.5, line_total: 250, item: { calc: { ok: true, groups: { material: 100, labour: 50 } } }, profile: 'print' }] }), 'save_quote');
  const quoteId = q.id || q.quote_id || (q.quote && q.quote.id); assert.ok(quoteId, 'save_quote returned an id: ' + JSON.stringify(q));
  const saved = await ok(sb.from('quotes').select('status,total').eq('id', quoteId).single(), 'read quote');
  assert.strictEqual(Number(saved.total), total, 'stored quote total must equal the calculated total');
  await bad(sb.rpc('start_job', { p_quote: quoteId, p_due: null, p_priority: 'normal', p_design_required: false, p_design_approval: false, p_designer: null, p_production: [empId], p_items: [], p_instructions: null }), 'start_job before acceptance');
  await ok(sb.rpc('set_quote_status', { p_quote: quoteId, p_status: 'sent', p_note: null }), 'quote sent');
  await ok(sb.rpc('set_quote_status', { p_quote: quoteId, p_status: 'accepted', p_note: null }), 'quote accepted');
  const qi = await ok(sb.from('quote_items').select('id,product_name,quantity').eq('quote_id', quoteId), 'quote items');
  const job = await ok(sb.rpc('start_job', { p_quote: quoteId, p_due: '2027-01-05', p_priority: 'normal', p_design_required: false, p_design_approval: false, p_designer: null, p_production: [empId],
    p_items: qi.map(x => ({ quote_item_id: x.id, product_name: x.product_name, category_name: 'Print', profile: 'print', qty_ordered: x.quantity, spec: {}, instructions: null, requires_qc: false, stock_usage: [] })), p_instructions: null }), 'start_job');
  const jobId = job.id || job.job_id || (job.job && job.job.id); assert.ok(jobId, 'start_job returned an id: ' + JSON.stringify(job));
  await bad(sb.rpc('job_action', { p_job: jobId, p_action: 'production_complete', p_note: null }), 'cannot complete production before starting it');
  for (const a of ['production_start', 'production_complete']) { const r = await sb.rpc('job_action', { p_job: jobId, p_action: a, p_note: null }); assert.ok(!r.error, a + ': ' + (r.error && r.error.message)); }
  const j1 = await ok(sb.from('jobs').select('status').eq('id', jobId).single(), 'job status');
  console.log('job status after production:', j1.status);
  for (const a of ['ready_collection', 'collected', 'ready_invoice']) await ok(sb.rpc('job_action', { p_job: jobId, p_action: a, p_note: null }), a);
  const inv = await ok(sb.rpc('save_job_invoice', { p_job_id: jobId, p_invoice_number: 'INV-' + Date.now(), p_verified_total: total }), 'save_job_invoice');
  const invId = inv.id || inv.invoice_id || (typeof inv === 'string' ? inv : null); assert.ok(invId, 'invoice id: ' + JSON.stringify(inv));
  await bad(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 10, p_method: 'cash' }), 'payment before the invoice is sent');
  await ok(sb.rpc('mark_job_invoice_sent', { p_invoice_id: invId }), 'mark sent');
  await bad(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 0, p_method: 'cash' }), 'zero payment');
  await bad(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 10, p_method: 'bitcoin' }), 'unknown payment method');
  await bad(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: total + 1, p_method: 'cash' }), 'overpayment');
  const p1 = await ok(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 100, p_method: 'cash' }), 'partial payment');
  assert.strictEqual(Number(p1.paid_total), 100); assert.strictEqual(Number(p1.balance), 187.5); assert.strictEqual(p1.payment_status, 'partially_paid');
  const p2 = await ok(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 187.5, p_method: 'eft', p_reference: 'REF1' }), 'final payment');
  assert.strictEqual(Number(p2.balance), 0); assert.strictEqual(p2.payment_status, 'paid');
  await bad(sb.rpc('record_job_invoice_payment', { p_invoice_id: invId, p_amount: 0.5, p_method: 'cash' }), 'payment on a settled invoice');
  console.log('DB workflow: quote -> accept -> job -> production -> invoice -> payments (partial, full, rejected) passed');
  await sb.auth.signOut();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
