// Manual invoice + payment, and who may do it, against a LOCAL Supabase (npx supabase start). Never point this at production:
// it refuses any URL that is not localhost. Run: LOCAL_SUPABASE_URL=http://127.0.0.1:54321 LOCAL_SUPABASE_KEY=<publishable> node tests/db_sales_permission.test.js
const assert = require('assert'); const { createClient } = require('@supabase/supabase-js');
const url = process.env.LOCAL_SUPABASE_URL, key = process.env.LOCAL_SUPABASE_KEY;
if (!url || !key) { console.log('DB sales permission: skipped (set LOCAL_SUPABASE_URL / LOCAL_SUPABASE_KEY)'); process.exit(0); }
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'refusing to run against a non-local database');
const client = () => createClient(url, key, { auth: { persistSession: false } });
const ok = async (p, label) => { const r = await p; assert.ok(!r.error, `${label}: ${r.error && r.error.message}`); return r.data; };
const denied = async (p, label) => { const r = await p; assert.ok(r.error && r.error.code === '42501', `${label}: expected forbidden, got ${r.error ? r.error.message : 'success'}`); };
const login = async (email, password) => { const c = client(); await ok(c.auth.signInWithPassword({ email, password }), 'login ' + email); return c; };
const invoiceArgs = (customerId, product) => ({ p_customer_id: customerId, p_request_id: crypto.randomUUID(), p_reference: 'PO-1', p_notes: null,
  p_totals: { gross: 100, subtotal: 100, vat: 15, total: 115, vatEnabled: true, vatRate: 15, vatMode: 'exclusive' },
  p_items: [{ product_id: product.id, product_name: product.name, quantity: 100, unit_price: 1, line_total: 100, item: { calc: { ok: true } } }] });
(async () => {
  const owner = await login('owner@test.local', 'LocalTest#2026');
  const cust = await ok(owner.from('customers').insert({ name: 'Sales Perm ' + Date.now() }).select('id').single(), 'customer');
  const roles = await ok(owner.from('roles').select('id,name'), 'roles');
  const product = await ok(owner.from('products').select('id,name').eq('active', true).limit(1).single(), 'a product (load the starter catalogue first)');
  const users = {};
  for (const role of ['Designer', 'Production']) {
    const username = role.slice(0, 3).toLowerCase() + Date.now().toString().slice(-7);
    await ok(owner.rpc('create_employee_multi', { p_username: username, p_full_name: role + ' T', p_role_ids: [roles.find(r => r.name === role).id], p_password: 'Worker#12345' }), 'create ' + role);
    users[role] = await login(username + '@employees.invalid', 'Worker#12345');
  }
  // owner and designer can both create a manual invoice (no quote, no job) and take payment
  for (const [who, c] of [['owner', owner], ['designer', users.Designer]]) {
    const inv = await ok(c.rpc('create_manual_invoice_from_calculator', invoiceArgs(cust.id, product)), who + ' manual invoice');
    const row = await ok(c.from('job_invoices').select('id,kind,quote_id,verified_total').eq('id', inv.id).single(), who + ' read invoice');
    assert.strictEqual(row.kind, 'manual'); assert.strictEqual(row.quote_id, null); assert.strictEqual(Number(row.verified_total), 115);
    await ok(c.rpc('mark_job_invoice_sent', { p_invoice_id: inv.id }), who + ' mark sent');
    const pay = await ok(c.rpc('record_job_invoice_payment', { p_invoice_id: inv.id, p_amount: 15, p_method: 'eft' }), who + ' payment');
    assert.strictEqual(Number(pay.balance), 100); assert.strictEqual(pay.payment_status, 'partially_paid');
    const over = await c.rpc('record_job_invoice_payment', { p_invoice_id: inv.id, p_amount: 101, p_method: 'eft' });
    assert.match(over.error?.message || '', /payment_exceeds_invoice_balance/, who + ' overpayment refused');
  }
  // production is refused; designer still cannot manage employees, owners or roles
  await denied(users.Production.rpc('create_manual_invoice_from_calculator', invoiceArgs(cust.id, product)), 'production manual invoice');
  assert.strictEqual((await ok(users.Production.from('job_invoices').select('id'), 'production read')).length, 0, 'production must not see invoices');
  await denied(users.Designer.rpc('create_employee_multi', { p_username: 'nope' + Date.now().toString().slice(-6), p_full_name: 'N', p_role_ids: [roles.find(r => r.name === 'Production').id], p_password: 'Worker#12345' }), 'designer create employee');
  await denied(users.Designer.rpc('save_role', { p_id: null, p_name: 'Escalate', p_description: '', p_perms: ['reports.view'] }), 'designer save role');
  console.log('DB sales permission: manual invoice + payment (owner, designer); production and employee/role admin refused');
})().catch(e => { console.error(e); process.exit(1); });
