import assert from 'node:assert/strict';
import { plan, library, readImport } from './src/products.js';
import { generate } from './src/proposal.js';
import { writeFileSync } from 'node:fs';
import build from '../functions/src/lib/build.js';
const rows = plan(library, [], true).updates;
assert.equal(rows.length, 41);
assert.equal(plan(library, rows, true).updates.length, 0);
const patch = readImport('name,cost\n"Audio, pair",13.45', true);
assert.equal(plan(patch, []).updates[0].cost, 13.45);
assert.throws(() => plan([...patch, ...patch], []));
assert.throws(() => plan([{ name: 'Test', price: '-1' }], []));
assert.throws(() => plan([{ name: 'Test' }], Array(500).fill({ name: 'old' })));
assert.equal(plan([{ name: rows[0].name, price: 17 }], rows).updates[0].id, rows[0].id);
const items = [{ id: 'demo', name: 'In-ceiling speaker pair', price: 475, cost: 123.45 }];
const option = (qty) => ({
  items: [{ catalogId: 'demo', qty }],
  laborHours: qty * 2,
  areas: { audio: qty + (qty === 1 ? ' stereo zone' : ' stereo zones') },
});
const design = {
  summary: {
    goals: 'Music in the kitchen and on the patio with separate volume controls.',
    recommendation: 'Better covers both listening areas and gives each room independent control.',
  },
  scope: [
    { area: 'Kitchen and patio', work: 'Install speakers, configure zones and walk through the controls.' },
  ],
  options: { good: option(1), better: option(2), best: option(3) },
};
const p = build.buildProposal(
  design,
  items,
  { laborRate: 100, minimumJob: 300, taxRate: 8 },
  { pricing: { helperHours: 0, consumables: 20 } },
);
p.generatedAt = Date.now();
assert.ok(p.ready);
const pdf = await generate(p, { name: 'Sample Residence', address: 'Cypress, Texas' });
assert.ok(pdf.length > 2000);
if (process.argv[2]) writeFileSync(process.argv[2], pdf);
await assert.rejects(generate({ ...p, ready: false }, {}));
console.log('Catalog validation, re-import and PDF generation passed.');
