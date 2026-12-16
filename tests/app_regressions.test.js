const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = path => fs.readFileSync(path, 'utf8');
const layout = read('app/layout.tsx');
const calculator = read('public/calculator.html');
const bridge = read('calculator/src/bridge.js');
const embedFrame = read('components/EmbedFrame.tsx');
const dashboard = read('app/(app)/dashboard/page.tsx');
const jobs = read('app/(app)/jobs/page.tsx');
const reports = read('app/(app)/reports/page.tsx');
const stockManager = read('components/StockManager.tsx');
const autoRefresh = read('components/AutoRefresh.tsx');
const customers = read('app/(app)/customers/page.tsx');
const styles = read('app/globals.css');
const catalogue = read('lib/catalogue.ts');
const stockLookup = read('supabase/migrations/20261216000000_stock_calculator_items.sql');

assert.match(layout, /<html lang="en" data-theme="dark">/, 'the main app must default to dark mode');
assert.match(layout, /themeColor: '#0d1214'/, 'the browser chrome must match the dark app');
assert.match(calculator, /<html lang="en" data-theme="dark">/, 'the embedded calculator must default to dark mode');
assert.ok(bridge.includes("post('initialized', { __hostInitId: p.__hostInitId })"), 'the calculator must acknowledge host initialization');
assert.ok(calculator.includes("post('initialized', { __hostInitId: p.__hostInitId })"), 'the served calculator must include its initialization acknowledgement');
assert.ok(embedFrame.includes("m.type === 'initialized' && m.payload?.__hostInitId === initId.current"), 'the embed host must wait for the current calculator initialization');
assert.match(dashboard, /sb\.rpc\('dashboard_counts'\)/, 'dashboard totals must come from database aggregates');
assert.match(autoRefresh, /recentlyActive/, 'auto-refresh must pause after user interaction');
assert.match(autoRefresh, /\[role="dialog"\]/, 'auto-refresh must pause while dialogs are open');
assert.match(dashboard, /\.select\('id,title,number,customer_name,priority,status,due_date,created_at'\)/, 'dashboard attention query must fetch only fields displayed');
assert.doesNotMatch(dashboard, /job_items\(category_name,product_name\)/, 'dashboard attention query must not fetch unused job item relations');
assert.match(jobs, /\.select\('id,number,title,customer_name,priority,status,due_date,created_at,completed_at,updated_at,job_items\(product_name\),job_assignments\(user_id,active\)'\)/, 'jobs list must fetch only fields used in its table, with relations embedded');
assert.doesNotMatch(jobs, /\.in\('job_id'/, 'jobs list must not send hundreds of ids in the URL (URI too long)');
assert.match(jobs, /orIlike\(/, 'jobs search must run on the server, not only on the newest rows');
assert.match(jobs, /count:'exact',head:true/, 'job tab counts must be exact database counts');
for (const f of ['customers', 'quotes']) assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'app/(app)/' + f + '/page.tsx'), 'utf8'), /orIlike\(/, f + ' search must run on the server so records beyond the list limit stay findable');
assert.match(reports, /\.select\('id,number,title,customer_name,status,priority,due_date,created_at,completed_at,job_items\(product_name,category_name\),job_assignments\(user_id,active\)'\)/, 'reports must use a narrow job projection');
assert.match(stockManager, /linkedProductsByMaterial=useMemo/, 'stock page must memoize material-to-product relationships');
assert.match(stockManager, /const visibleItems=useMemo/, 'stock filtering must be memoized');

console.log('Application regressions: UI defaults, lightweight page queries, memoized stock filtering and interaction-safe refresh passed');
