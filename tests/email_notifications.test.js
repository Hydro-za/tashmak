// Job email notifications against a LOCAL Supabase only. Resend is never called: fetch is intercepted.
// Runs the real lib/email.ts (transpiled on the fly). Needs LOCAL_SUPABASE_URL, LOCAL_SUPABASE_KEY, LOCAL_SERVICE_KEY.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const Module = require('module');
const { createClient } = require('@supabase/supabase-js');
const url = process.env.LOCAL_SUPABASE_URL, key = process.env.LOCAL_SUPABASE_KEY, service = process.env.LOCAL_SERVICE_KEY;
if (!url || !key || !service) { console.log('Email notifications: skipped (set LOCAL_SUPABASE_URL / LOCAL_SUPABASE_KEY / LOCAL_SERVICE_KEY)'); process.exit(0); }
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'refusing to run against a non-local database');

// load lib/email.ts + lib/emailEvents.ts with their @/ imports pointed at local stand-ins
const ts = require('typescript');
const load = (file, requireMap) => {
  const src = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const m = new Module(file); m.paths = module.paths;
  m.require = id => (id in requireMap ? requireMap[id] : require(id));
  m._compile(src, file); return m.exports;
};
const events = load('lib/emailEvents.ts', {});
process.env.NEXT_PUBLIC_SUPABASE_URL = url; process.env.SUPABASE_SERVICE_ROLE_KEY = service; process.env.RESEND_API_KEY = 're_test_not_real';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
const admin = { createAdminClient: () => createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }) };
const email = load('lib/email.ts', { 'server-only': {}, '@/lib/emailEvents': events, '@/lib/supabase/admin': admin });

let sent = [];
const realFetch = global.fetch;
global.fetch = async (u, init) => {
  if (String(u).startsWith('https://api.resend.com/')) { sent.push({ ...JSON.parse(init.body), key: init.headers['Idempotency-Key'] }); return new Response('{"id":"x"}', { status: 200 }); }
  return realFetch(u, init);
};

const sb = createClient(url, key, { auth: { persistSession: false } });
const db = admin.createAdminClient();
const ok = async (p, l) => { const r = await p; assert.ok(!r.error, `${l}: ${r.error && r.error.message}`); return r.data; };
(async () => {
  const me = (await ok(sb.auth.signInWithPassword({ email: 'owner@test.local', password: 'LocalTest#2026' }), 'login')).user;
  const stamp = Date.now(), tag = String(stamp).slice(-7);
  const role = async n => (await ok(sb.from('roles').select('id').eq('name', n).single(), n)).id;
  const qcRole = await ok(sb.rpc('save_role', { p_id: null, p_name: 'QC ' + tag, p_description: 'Checks work', p_perms: ['qc.perform'] }), 'qc role');
  const qcRoleId = qcRole.id || qcRole;
  const mk = async (u, n, roles, mail) => { const r = await ok(sb.rpc('create_employee_multi', { p_username: u + tag, p_full_name: n, p_role_ids: roles, p_password: 'Worker#12345', p_recovery_email: mail }), u); return r.id || r.user_id || r; };
  const designer = await mk('ds', 'Dee <Designer>', [await role('Designer')], `designer.${tag}@example.test`);
  const printer = await mk('pr', 'Pat Printer', [await role('Production')], `printer.${tag}@example.test`);
  const checker = await mk('qc', 'Quinn Check', [qcRoleId], `checker.${tag}@example.test`);

  const cust = await ok(sb.from('customers').insert({ name: 'Acme & <Sons> ' + tag }).select('id').single(), 'customer');
  const q = await ok(sb.rpc('save_quote', { p_quote: { customer_id: cust.id, quote_date: '2026-12-17', valid_until: '2027-01-17', client_request_id: 'em-' + stamp, discount: {}, pricing_snapshot: {}, totals: { revenue: 100, vat: 15, total: 115, vatEnabled: true, vatMode: 'exclusive', vatRate: 15 } },
    p_items: [{ product_name: 'Flyers', category_name: 'Print', quantity: 50, unit_price: 2, line_total: 100, item: { calc: { ok: true } }, profile: 'paper' }] }), 'quote');
  const qid = q.id || q.quote_id;
  await ok(sb.rpc('set_quote_status', { p_quote: qid, p_status: 'sent', p_note: null }), 'sent');
  await ok(sb.rpc('set_quote_status', { p_quote: qid, p_status: 'accepted', p_note: null }), 'accepted');
  const qi = await ok(sb.from('quote_items').select('id,product_name,quantity').eq('quote_id', qid), 'items');

  const step = async (label, fn) => { const mark = await email.notificationMark(job); sent = []; await ok(fn(), label); await email.emailJobNotifications(job, mark, me.id); return sent; };
  const to = list => list.map(x => x.to[0]).sort();
  let job;
  // start: everyone assigned gets an "assigned" email
  sent = []; const mark0 = await email.notificationMark();
  const j = await ok(sb.rpc('start_job', { p_quote: qid, p_due: '2027-01-10', p_priority: 'urgent', p_design_required: true, p_design_approval: true, p_designer: designer, p_production: [printer],
    p_items: qi.map(x => ({ quote_item_id: x.id, product_name: x.product_name, category_name: 'Print', profile: 'paper', qty_ordered: x.quantity, spec: [{ label: 'Machine', value: 'Konica C3080' }], instructions: null, requires_qc: true, stock_usage: [] })), p_instructions: null }), 'start');
  job = j.id || j.job_id;
  await email.emailJobNotifications(job, mark0, me.id);
  assert.deepStrictEqual(to(sent), [`designer.${tag}@example.test`, `printer.${tag}@example.test`].sort(), 'both assigned people are emailed when the job starts');
  const a = sent.find(x => x.to[0].startsWith('designer'));
  assert.strictEqual(a.template.id, 'tashmak-notification');
  assert.match(a.key, /^notification\/[0-9a-f-]{36}$/, 'idempotency key is the notification id');
  assert.strictEqual(a.template.variables.RECIPIENT_NAME, 'Dee &lt;Designer&gt;', 'names are escaped');
  assert.ok(a.template.variables.DETAILS_HTML.includes('Acme &amp; &lt;Sons&gt;'), 'customer is escaped');
  assert.ok(!a.template.variables.DETAILS_HTML.includes('<Sons>'), 'no raw customer HTML');
  assert.ok(a.template.variables.DETAILS_HTML.includes('Konica C3080'), 'machine is shown');
  assert.ok(a.template.variables.DETAILS_HTML.includes('<b>Urgent</b>'), 'urgent priority is shown');
  assert.ok(a.template.variables.DETAILS_HTML.length <= 2000, 'details fit Resend limit');
  assert.strictEqual(a.template.variables.BUTTON_URL, 'https://app.example.test/my-jobs/' + job, 'staff link to their job screen');
  assert.ok(a.subject && !a.subject.includes('&lt;'), 'subject is plain text');

  // stock shortage alert: all owners receive the same branded notification template
  const shortageMark = await email.notificationMark(job); sent = [];
  await ok(db.from('notifications').insert({ user_id: me.id, type: 'stock_shortage', title: 'Stock needed to complete an active job',
    body: '300gsm card SRA3: needs 24.48 sheets, available 0', job_id: job, dedupe_key: 'stock_shortage-test-' + tag }), 'stock shortage notification');
  await email.emailJobNotifications(job, shortageMark, null);
  assert.deepStrictEqual(to(sent), ['owner@test.local'], 'stock shortage alert is sent to the owner');
  assert.ok(sent[0].template.variables.NOTE_HTML.includes('300gsm card SRA3'), 'shortage email includes missing material and quantity');
  assert.strictEqual(sent[0].template.id, 'tashmak-notification', 'stock shortage uses the shared Tashmak email template');


  // owner is the actor here; manager emails go only to the acting owner or the job's creator
  let s = await step('design_start', () => sb.rpc('job_action', { p_job: job, p_action: 'design_start', p_note: null }));
  assert.strictEqual(s.length, 0, 'design started sends nothing');
  // staff finish the design: only the owner who created the job is emailed (not every owner)
  const ds = createClient(url, key, { auth: { persistSession: false } });
  await ok(ds.auth.signInWithPassword({ email: 'ds' + tag + '@employees.invalid', password: 'Worker#12345' }), 'designer login');
  { const mark = await email.notificationMark(job); sent = []; await ok(ds.rpc('job_action', { p_job: job, p_action: 'design_complete', p_note: null }), 'design_complete2'); await email.emailJobNotifications(job, mark, designer); s = sent; }
  assert.deepStrictEqual(to(s), ['owner@test.local'], 'staff finishing design emails only the owner who created the job');
  s = await step('design_reject', () => sb.rpc('job_action', { p_job: job, p_action: 'design_reject', p_note: 'Logo too small & <blurry>' }));
  assert.deepStrictEqual(to(s), [`designer.${tag}@example.test`], 'changes requested goes to the designer');
  assert.ok(s[0].template.variables.NOTE_HTML.includes('Logo too small &amp; &lt;blurry&gt;'), 'reason is included and escaped');
  await step('design_complete2', () => sb.rpc('job_action', { p_job: job, p_action: 'design_complete', p_note: null }));
  s = await step('design_approve', () => sb.rpc('job_action', { p_job: job, p_action: 'design_approve', p_note: null }));
  assert.deepStrictEqual(to(s), [`printer.${tag}@example.test`], 'ready for production goes to production staff');
  await step('production_start', () => sb.rpc('job_action', { p_job: job, p_action: 'production_start', p_note: null }));
  s = await step('production_complete', () => sb.rpc('job_action', { p_job: job, p_action: 'production_complete', p_note: null }));
  assert.ok(to(s).includes(`checker.${tag}@example.test`), 'quality check needed goes to the QC person');
  assert.strictEqual(s.find(x => x.to[0].startsWith('checker')).template.variables.BUTTON_LABEL, 'Do the quality check');
  s = await step('qc fail', () => sb.rpc('set_qc_result', { p_job: job, p_result: 'not_passed', p_note: 'Colour off' }));
  assert.ok(to(s).includes(`printer.${tag}@example.test`), 'rework goes to production');
  assert.ok(s.find(x => x.to[0].startsWith('printer')).template.variables.NOTE_HTML.includes('Colour off'));

  // switching an email off in Settings stops it
  const before = await ok(db.from('system_settings').select('value').eq('key', 'notifications').single(), 'settings');
  await ok(db.from('system_settings').update({ value: { ...(before.value || {}), inApp: true, email_qc_needed: false } }).eq('key', 'notifications'), 'switch off');
  try {
    await step('production_start2', () => sb.rpc('job_action', { p_job: job, p_action: 'production_start', p_note: null }));
    s = await step('production_complete2', () => sb.rpc('job_action', { p_job: job, p_action: 'production_complete', p_note: null }));
    assert.ok(!to(s).includes(`checker.${tag}@example.test`), 'quality check email is not sent when switched off');
  } finally { await ok(db.from('system_settings').update({ value: before.value }).eq('key', 'notifications'), 'restore settings'); }

  // email problems never throw back into the job action
  global.fetch = async () => { throw new Error('network down'); };
  await email.emailJobNotifications(job, { since: new Date(Date.now() - 600000).toISOString(), skip: [] }, null);
  console.log('Email notifications: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
