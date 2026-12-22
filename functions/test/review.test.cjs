const test = require('node:test');
const assert = require('node:assert/strict');
const { review } = require('../../app/src/review.js');
const option = {
  hours: 3,
  helperHours: 2,
  supplies: 1200,
  subtotal: 100000,
  lines: [{ catalogId: 'x', qty: 2 }],
};
const products = [{ id: 'x', cost: 150, watts: 20, speakers: 2 }];
const costs = { owner: 60, helper: 25, travel: 75, other: 0 };
test('gross profit excludes taxes and collections, counts time, travel and supplies', () => {
  const r = review({ ...option, tax: 5000, credit: 700, deposit: 500 }, products, costs);
  assert.equal(r.profit, 38300);
  assert.equal(r.margin, '38.3%');
  assert.equal(review(option, products, { ...costs, travel: 500 }).profit, -4200);
});
test('unknown costs never default to free', () => {
  for (const c of [{}, { ...costs, travel: '' }, { ...costs, owner: -1 }])
    assert.equal(review(option, products, c).margin, null);
  assert.equal(review(option, [{ id: 'x' }], costs).profit, null);
});
test('channel, power and port shortfalls account for quantity', () => {
  assert.equal(review(option, products, costs).warnings.length, 3);
  const bundle = { ...products[0], ports: 1, budget: 20, channels: 2 };
  assert.deepEqual(review(option, [bundle], costs).warnings, []);
});

const { coverage, adjustDeposit } = require('../../app/src/review.js');
const { buildProposal } = require('../src/lib/build');
test('upfront costs use dealer prices and supplies, with no false assurance for missing costs', () => {
  const p = { subtotal: 1000000, outstanding: 1000000, deposit: 500000, supplies: 0 };
  assert.deepEqual(coverage(p, 630000, 0), { needed: 630000, gap: 130000, suggested: 65 });
  assert.equal(coverage(p, 490000, 100).gap, 0);
  assert.equal(coverage({ ...p, supplies: 1 }, 490000, 100).suggested, 55);
  assert.equal(coverage({ ...p, outstanding: 600000 }, 630000, 0).suggested, undefined);
  assert.equal(coverage(p, null, 0), null);
  for (const extra of ['', undefined, -10]) assert.equal(coverage(p, 630000, extra), null);
});

test('local overrides reconcile per option, preserve design credit and keep dealer costs private', () => {
  const item = { items: [{ catalogId: 'x', qty: 1 }], laborHours: 1 };
  const design = { options: { good: item, better: item, best: item }, summary: { goals: 'First line\nSecond line' } };
  const result = buildProposal(design, [{ id: 'x', name: 'Speaker', cost: 327.81, price: 800.01 }],
    { laborRate: 200, minimumJob: 350, taxRate: 0 },
    { discovery: { packages: ['Media Room'] }, pricing: { designPaid: 200, helperHours: 0, consumables: 0 } });
  const original = { ...result, markdown: result.proposalMarkdown };
  assert.equal(original.options.good.deposit, 50001);
  const changed = adjustDeposit(original, 'better', 65);
  const capped = adjustDeposit(changed, 'best', 100);
  assert.equal(capped.options.best.deposit, 80001);
  assert.equal(capped.options.best.balance, 0);
  assert.equal(capped.options.better.balance, 15000);
  assert.match(capped.markdown, /Deposit due at approval \| \$500.01 \| \$650.01 \| \$800.01/);
  assert.doesNotMatch(capped.markdown, /327.81|uncovered|margin/i);
  assert.equal(adjustDeposit(changed, 'better', 50).markdown, original.markdown);
  assert.throws(() => adjustDeposit(original, 'good', 110));
});
