// Stock delete (stock item + linked catalogue material + product lines) against a LOCAL Supabase only.
const assert = require('assert'); const { createClient } = require('@supabase/supabase-js');
const url = process.env.LOCAL_SUPABASE_URL, key = process.env.LOCAL_SUPABASE_KEY;
if (!url || !key) { console.log('DB stock delete: skipped (set LOCAL_SUPABASE_URL / LOCAL_SUPABASE_KEY)'); process.exit(0); }
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'refusing to run against a non-local database');
const sb = createClient(url, key, { auth: { persistSession: false } });
const ok = async (p, l) => { const r = await p; assert.ok(!r.error, `${l}: ${r.error && r.error.message}`); return r.data; };
(async () => {
  await ok(sb.auth.signInWithPassword({ email: 'owner@test.local', password: 'LocalTest#2026' }), 'login');
  const s = Date.now(); const del = 'deltest-' + s, keep = 'keeptest-' + s, prodId = 'p-deltest-' + s;
  for (const id of [del, keep]) await ok(sb.from('materials').insert({ id, name: 'Delete test ' + id, data: { name: 'Delete test ' + id, type: 'paper', costBasis: 'sheet', cost: 1 } }), 'material ' + id);
  await ok(sb.from('products').insert({ id: prodId, name: 'Delete test product ' + s, data: { name: 'Delete test product ' + s, components: [{ materialId: del, label: 'A' }, { materialId: keep, label: 'B' }] } }), 'product');
  const item = await ok(sb.rpc('stock_create_item', { p_material_id: del, p_unit: 'sheet', p_minimum: 1 }), 'stock item');
  await ok(sb.rpc('stock_receive', { p_item: item.id, p_quantity: 5, p_supplier: null, p_note: 'opening' }), 'receive');

  const r = await ok(sb.rpc('stock_delete_item', { p_item: item.id }), 'delete');
  assert.strictEqual(r.products_updated, 1, 'one product updated');
  const { data: p } = await sb.from('products').select('data').eq('id', prodId).single();
  assert.deepStrictEqual(p.data.components.map(c => c.materialId), [keep], 'only the deleted material is removed from the product');
  { const m = await sb.from('materials').select('id').eq('id', del); assert.ok(!m.error, 'read materials: ' + (m.error && m.error.message)); assert.strictEqual(m.data.length, 0, 'material deleted'); }
  assert.strictEqual((await sb.from('materials').select('id').eq('id', keep)).data.length, 1, 'other material kept');
  const snap = await ok(sb.rpc('stock_snapshot'), 'snapshot'); // stock tables are RPC-only
  assert.ok(!JSON.stringify(snap).includes(item.id), 'stock item deleted');
  const again = await sb.rpc('stock_delete_item', { p_item: item.id });
  assert.ok(again.error && /stock_item_not_found/.test(again.error.message), 'second delete reports not found');

  await sb.auth.signOut(); const anon = await sb.rpc('stock_delete_item', { p_item: item.id });
  assert.ok(anon.error, 'signed-out users cannot delete');
  await ok(sb.auth.signInWithPassword({ email: 'owner@test.local', password: 'LocalTest#2026' }), 'login again');
  await sb.from('products').delete().eq('id', prodId); await sb.from('materials').delete().eq('id', keep);
  console.log('DB stock delete: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
