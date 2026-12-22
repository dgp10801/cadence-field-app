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
