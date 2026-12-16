const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = path => fs.readFileSync(path, 'utf8');
const layout = read('app/layout.tsx');
const calculator = read('public/calculator.html');
const bridge = read('calculator/src/bridge.js');
const embedFrame = read('components/EmbedFrame.tsx');
const dashboard = read('app/(app)/dashboard/page.tsx');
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

console.log('Application regressions: dark defaults, accurate dashboard aggregates and interaction-safe refresh passed');
