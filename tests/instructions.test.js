const assert = require('assert');
const { buildInstructions, parseInstructions } = require('../.tsout/instructions.js');
const p = { reference: 'PO-104', chat: 'Hi! 50 shirts\nlogo left chest\nnavy', designer: 'Use the vector logo', job: 'Collect Friday' };
assert.deepStrictEqual(parseInstructions(buildInstructions(p)), p, 'all four sections round-trip');
assert.deepStrictEqual(parseInstructions(buildInstructions({ chat: 'only chat' })), { chat: 'only chat' }, 'chat alone');
assert.deepStrictEqual(parseInstructions('old plain text'), { job: 'old plain text' }, 'older jobs still read as job instructions');
const old = buildInstructions({ reference: 'R1', designer: 'D1' });
assert.deepStrictEqual(parseInstructions(old), { reference: 'R1', designer: 'D1' }, 'briefs saved before the chat field still read');
console.log('instructions: 4 passed, 0 failed');
