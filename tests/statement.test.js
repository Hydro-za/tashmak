// Customer statement maths and PDF (compiled by "test:logic" into .tsout).
const path = require('path'); const dir = process.env.COMPILED || path.join(process.cwd(), '.tsout');
const { buildStatement } = require(path.join(dir, 'statement.js'));
const { buildStatementPdf } = require(path.join(dir, 'statementPdf.js'));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b) => Math.abs(a - b) < 0.005;
(async () => {
  const tx = [
    { date: '2026-06-01', type: 'Invoice', ref: 'I1', detail: 'old', amount: 1000 },
    { date: '2026-06-20', type: 'Payment', ref: 'R1', detail: '', amount: -400 },
    { date: '2026-09-15', type: 'Invoice', ref: 'I2', detail: '', amount: 500.1 },
    { date: '2026-10-10', type: 'Credit note', ref: 'C1', detail: '', amount: -100 },
    { date: '2026-11-25', type: 'Invoice', ref: 'I3', detail: '', amount: 300 },
    { date: '2026-11-25', type: 'Payment', ref: 'R2', detail: '', amount: -200 },
    { date: '2027-01-05', type: 'Invoice', ref: 'LATER', detail: '', amount: 999 },
  ];
  const s = buildStatement(tx, '2026-10-01', '2026-11-30');
  ok(near(s.opening, 1100.1), 'opening = everything before the period (' + s.opening + ')');
  ok(s.lines.map(l => l.ref).join() === 'C1,I3,R2', 'lines in the period, date order, invoice before payment on the same day');
  ok(near(s.closing, 1100.1), 'closing (' + s.closing + ')');
  ok(near(s.lines[s.lines.length - 1].balance, s.closing), 'running balance ends on the closing balance');
  ok(near(s.debits, 300) && near(s.credits, 300), 'period debits/credits');
  // credits 700 pay I1 (1000) down to 300; I2 and I3 untouched. On 30 Nov: I1 182 days, I2 76 days, I3 5 days
  ok(near(s.ageing[0], 300) && near(s.ageing[2], 500.1) && near(s.ageing[4], 300) && s.ageing[1] === 0 && s.ageing[3] === 0, 'ageing FIFO buckets ' + s.ageing);
  ok(near(s.ageing.reduce((a, b) => a + b, 0) + s.unallocated, s.closing), 'ageing + unallocated = closing');
  ok(!s.lines.some(l => l.ref === 'LATER'), 'nothing after the end date');
  const credit = buildStatement([{ date: '2026-01-01', type: 'Invoice', ref: 'A', detail: '', amount: 100 }, { date: '2026-01-02', type: 'Payment', ref: 'B', detail: '', amount: -250 }], '2026-01-01', '2026-02-01');
  ok(near(credit.closing, -150) && near(credit.unallocated, -150) && credit.ageing.every(a => a === 0), 'customer in credit: no ageing, unallocated credit');
  const empty = buildStatement([], '2026-01-01', '2026-01-31');
  ok(empty.opening === 0 && empty.closing === 0 && empty.lines.length === 0, 'no transactions');

  const blob = await buildStatementPdf(s, { name: 'Jo', company: 'Acme (Pty) Ltd', address: '1 Main Rd', email: 'jo@acme.co.za' }, { name: 'Print Co' }, ['Bank: FNB', 'Account number: 123']);
  const t = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  ok(t.startsWith('%PDF'), 'valid PDF');
  ['STATEMENT', 'Acme \\(Pty\\) Ltd', 'Opening balance', 'Closing balance', 'R1,100.10', 'C1', 'I3', '120+ days', 'Amount due', 'Banking details', 'Print Co'].forEach(x => ok(t.includes(x), 'PDF contains "' + x + '"'));
  const long = buildStatement(Array.from({ length: 120 }, (_, i) => ({ date: '2026-03-' + String(1 + (i % 28)).padStart(2, '0'), type: 'Invoice', ref: 'N' + i, detail: 'A very long description that has to be cut so it fits in the details column', amount: 10 })), '2026-03-01', '2026-03-31');
  const lt = Buffer.from(await (await buildStatementPdf(long, { name: 'X' }, {}, [])).arrayBuffer()).toString('latin1');
  ok(/Page 3 of 3/.test(lt) || /Page 4 of 4/.test(lt), 'long statement runs over several pages');
  // monthly sales buckets for the reports page
  const { monthlyTotals } = require(path.join(dir, 'charts.js'));
  const mt = monthlyTotals([{ day: '2025-11-30', value: 100 }, { day: '2025-12-01', value: 50 }, { day: '2025-12-31', value: -20 }, { day: '2026-02-10', value: 7 }, { day: '2026-03-01', value: 999 }, { day: '2025-11-02', value: 999 }], '2025-11-15', '2026-02-28');
  ok(mt.map(p => p.start).join() === '2025-11,2025-12,2026-01,2026-02', 'months span from–to across a year end');
  ok(mt.map(p => p.value).join() === '100,30,0,7', 'values summed per month, credits subtract, outside range ignored');
  ok(monthlyTotals([], '2019-01-01', '2026-12-19', 120).length === 96, 'all-time range keeps every month up to the cap');
  console.log(`statement: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
