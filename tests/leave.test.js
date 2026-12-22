const assert = require('node:assert/strict');
const { unzipSync, strFromU8 } = require('fflate');
const { holiday, workdays, monthDays, shiftMonth, daysBetween, isDay } = require('../.tsout/leave.js');
const { buildXlsx } = require('../.tsout/xlsx.js');
assert.equal(workdays('2027-01-01', '2027-01-10'), 5, 'Fri 1 Jan to Sun 10 Jan is 6 weekdays, one is a holiday');
assert.equal(workdays('2027-01-02', '2027-01-03'), 0, 'a weekend has no working days');
assert.deepEqual(daysBetween('2027-02-01', '2027-01-01'), [], 'a backwards range is empty');
assert.equal(isDay('2027-02-30'), false);
assert.equal(shiftMonth('2026-12', 1), '2027-01');
for (const m of ['2026-02', '2026-11', '2027-02', '2027-05', '2028-02']) {
  const d = monthDays(m);
  assert.equal(d.length % 7, 0, m + ' is whole weeks');
  assert.equal(new Date(d[0] + 'T00:00:00Z').getUTCDay(), 1, m + ' starts on a Monday');
  assert.ok(d.includes(m + '-01') && d.some(x => x.startsWith(m)) && d.at(-1) >= m + '-28');
}
for (const [d, name] of [['2026-04-03', 'Good Friday'], ['2026-04-06', 'Family Day'], ['2027-03-26', 'Good Friday'], ['2027-03-29', 'Family Day'], ['2024-04-01', 'Family Day'],
  ['2026-08-09', "National Women's Day"], ['2026-08-10', "National Women's Day (observed)"], ['2027-03-22', 'Human Rights Day (observed)'], ['2022-12-26', 'Day of Goodwill'], ['2026-12-24', ''], ['2026-08-11', '']]) assert.equal(holiday(d), name, d);
assert.equal(workdays('2026-12-21', '2027-01-03'), 8, 'Christmas is skipped; Goodwill 2026 is a Saturday');
const xml = strFromU8(unzipSync(buildXlsx([{ name: 'A & B', columns: [['Name', 'text', 10], ['Total', 'money', 10], ['Day', 'date', 10]], rows: [['=1+1 <x>', 12.5, '2026-12-24'], ['', null, '']] }]))['xl/worksheets/sheet1.xml']);
assert.ok(xml.includes('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;x&gt;</t>'), 'text stays text');
assert.ok(xml.includes('<v>12.5</v>') && xml.includes('<v>46380</v>'), 'numbers and Excel dates');
console.log('leave and Excel: passed');
