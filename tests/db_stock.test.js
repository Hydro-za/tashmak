// Stock <-> quote <-> job link against a LOCAL Supabase only (refuses non-local URLs; skips without env).
const assert = require('assert'); const { createClient } = require('@supabase/supabase-js');
const url = process.env.LOCAL_SUPABASE_URL, key = process.env.LOCAL_SUPABASE_KEY;
if (!url || !key) { console.log('DB stock: skipped (set LOCAL_SUPABASE_URL / LOCAL_SUPABASE_KEY)'); process.exit(0); }
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'refusing to run against a non-local database');
const sb = createClient(url, key, { auth: { persistSession: false } });
const ok = async (p, l) => { const r = await p; assert.ok(!r.error, `${l}: ${r.error && r.error.message}`); return r.data; };
const bad = async (p, l) => { const r = await p; assert.ok(r.error, `${l}: expected an error`); return r.error; };
(async () => {
  await ok(sb.auth.signInWithPassword({ email: 'owner@test.local', password: 'LocalTest#2026' }), 'login');
  const stamp = Date.now(); const matId = 'stocktest-' + stamp;
  await ok(sb.from('materials').insert({ id: matId, name: 'Stock test sheet ' + stamp, data: { name: 'Stock test sheet ' + stamp, type: 'paper', costBasis: 'sheet', cost: 1 } }), 'material');
  const item = await ok(sb.rpc('stock_create_item', { p_material_id: matId, p_unit: 'sheet', p_minimum: 10 }), 'stock item');
  await ok(sb.rpc('stock_receive', { p_item: item.id, p_quantity: 100, p_supplier: 'Test supplier', p_note: 'opening' }), 'receive');
  const snap = async () => await ok(sb.rpc('stock_snapshot'), 'snapshot');
  const qty = async () => Number(((await snap()).items || []).find(x => x.id === item.id).quantity);
  assert.strictEqual(await qty(), 100);

  const cust = await ok(sb.from('customers').insert({ name: 'Stock Link ' + stamp }).select('id').single(), 'customer');
  const prodRole = await ok(sb.from('roles').select('id').eq('name', 'Production').single(), 'role');
  const emp = await ok(sb.rpc('create_employee_multi', { p_username: 'st' + String(stamp).slice(-8), p_full_name: 'Stock Worker', p_role_ids: [prodRole.id], p_password: 'Worker#12345' }), 'employee');
  const empId = emp.id || emp.user_id || emp;
  const makeJob = async (use) => {
    const q = await ok(sb.rpc('save_quote', { p_quote: { customer_id: cust.id, quote_date: '2026-12-17', valid_until: '2027-01-17', client_request_id: 'st-' + Math.random(), discount: {}, pricing_snapshot: {}, totals: { revenue: 100, vat: 15, total: 115, vatEnabled: true, vatMode: 'exclusive', vatRate: 15 } },
      p_items: [{ product_name: 'Flyers', category_name: 'Print', quantity: 50, unit_price: 2, line_total: 100, item: { calc: { ok: true, groups: { material: 40, labour: 20 }, materialUsage: [{ materialId: matId, quantity: use, unit: 'sheet' }] } }, profile: 'paper' }] }), 'save_quote');
    const id = q.id || q.quote_id || (q.quote && q.quote.id);
    await ok(sb.rpc('set_quote_status', { p_quote: id, p_status: 'sent', p_note: null }), 'sent');
    await ok(sb.rpc('set_quote_status', { p_quote: id, p_status: 'accepted', p_note: null }), 'accepted');
    const qi = await ok(sb.from('quote_items').select('id,product_name,quantity').eq('quote_id', id), 'items');
    const job = await ok(sb.rpc('start_job', { p_quote: id, p_due: null, p_priority: 'normal', p_design_required: false, p_design_approval: false, p_designer: null, p_production: [empId],
      p_items: qi.map(x => ({ quote_item_id: x.id, product_name: x.product_name, category_name: 'Print', profile: 'paper', qty_ordered: x.quantity, spec: [{ label: 'Machine', value: 'Test press' }], instructions: null, requires_qc: false, stock_usage: [{ materialId: matId, quantity: use, unit: 'sheet' }] })), p_instructions: null }), 'start_job');
    return job.id || job.job_id || (job.job && job.job.id);
  };
  const act = (job, a) => sb.rpc('job_action', { p_job: job, p_action: a, p_note: null });

  // 1. stock is untouched until production completes, then deducted exactly once
  const j1 = await makeJob(30);
  const spec = await ok(sb.from('job_items').select('spec,stock_usage').eq('job_id', j1).single(), 'job item');
  assert.strictEqual(spec.spec[0].value, 'Test press', 'machine info reaches the job item');
  assert.strictEqual(await qty(), 100, 'no deduction when the job starts');
  await ok(act(j1, 'production_start'), 'start'); assert.strictEqual(await qty(), 100, 'no deduction while in production');
  await ok(act(j1, 'production_complete'), 'complete'); assert.strictEqual(await qty(), 70, 'deducted once at production completion');
  const mv = ((await snap()).movements || []).filter(m => m.stock_item_id === item.id && m.movement_type === 'consumption');
  assert.strictEqual(mv.length, 1); assert.strictEqual(Number(mv[0].quantity_change), -30); assert.ok(mv[0].reference.includes(j1), 'movement references the job');
  // 2. rework then complete again must not deduct twice
  await ok(act(j1, 'ready_collection'), 'ready'); await ok(sb.rpc('job_action', { p_job: j1, p_action: 'reopen_queued', p_note: 'rework test' }), 'reopen');
  await ok(act(j1, 'production_start'), 'restart'); await ok(act(j1, 'production_complete'), 'recomplete');
  assert.strictEqual(await qty(), 70, 'no double deduction after rework');
  // 3. not enough stock blocks completion with a clear message and leaves stock alone
  const j2 = await makeJob(500); await ok(act(j2, 'production_start'), 'start 2');
  const e = await bad(act(j2, 'production_complete'), 'insufficient stock'); assert.match(e.message, /Insufficient stock/i);
  assert.strictEqual(await qty(), 70, 'stock unchanged when a completion is refused');
  console.log('DB stock link: all checks passed');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
