// Job profit from saved quote totals (compiled by "test:logic" into .tsout).
const path = require('path'); const dir = process.env.COMPILED || path.join(process.cwd(), '.tsout');
const { quoteProfit } = require(path.join(dir, 'profit.js'));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const p = quoteProfit({ revenue: 350, productionCost: 250.16 }, [{ material: 56.4, labour: 16.87, print: 36, machine: 26.12, finishing: 106.25, wastage: 8.52 }]);
ok(p && p.profit === 99.84, 'profit = price - cost');
ok(p && p.margin === 28.5, 'margin one decimal: ' + (p && p.margin));
ok(p && p.parts[0][0] === 'Finishing' && p.parts.length === 6, 'parts sorted biggest first');
const two = quoteProfit({ revenue: 100, productionCost: 120 }, [{ material: 50 }, { material: 70, labour: 0 }]);
ok(two && two.profit === -20 && two.margin === -20, 'loss shows negative');
ok(two && two.parts.length === 1 && two.parts[0][1] === 120, 'groups add up across lines, zero parts hidden');
ok(quoteProfit({ revenue: 100 }, []) === null, 'no saved cost gives no figure');
ok(quoteProfit(null, []) === null, 'no totals gives no figure');
ok(quoteProfit({ revenue: 0, productionCost: 0 }, []).margin === 0, 'zero price does not divide by zero');
console.log(`profit: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
