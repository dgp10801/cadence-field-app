const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TIERS, priceOption, pricingError } = require('../src/lib/pricing');
const { buildProposal } = require('../src/lib/build');
const { buildPrompt } = require('../src/lib/prompt');
const { draftProposal } = require('../src/lib/model');

// Synthetic rates and catalog only. No live jobs or API keys are required.
const rates = { laborRate: 100, helperRate: 50, taxRate: 8, minimumJob: 300, hardwareMarkupPct: 25, designFee: 200 };
const job = { discovery: { packages: ['Dedicated Theater'] }, pricing: { helperHours: 2, consumables: 10 } };
const catalog = [{ id: 'a', name: 'Demo component', cost: 200 }];
const option = { items: [{ catalogId: 'a', qty: 2 }], laborHours: 4 };
const design = { options: Object.fromEntries(TIERS.map(t => [t, option])) };
const quote = (pricing, settings = rates, opt = option, items = catalog) =>
  priceOption(opt, new Map(items.map(i => [i.id, i])), settings, pricing, new Set(), 'good');
const build = (pricing = {}, settings = rates, options = design, products = catalog) =>
  buildProposal(options, products, settings, { ...job, pricing: { ...job.pricing, ...pricing } });

test('markup, installer time, helper time and supplies reconcile to the cent', () => {
  const p = quote(job.pricing);
  assert.equal(p.equipment, 50000);
  assert.equal(p.installer, 40000);
  assert.equal(p.helper, 10000);
  assert.equal(p.supplies, 1000);
  assert.equal(p.subtotal, 101000);
  assert.equal(p.tax, 4000);
  assert.equal(p.total, 105000);
  assert.equal(p.deposit, 50500);
  assert.equal(p.balance, 54500);
  assert.ok(build().ready);
});

test('minimum is applied once before tax, including a labor-only job with a standard deposit', () => {
  const p = quote({ helperHours: 0, consumables: 0 }, rates, { items: [], laborHours: 1.5 });
  assert.equal(p.total, 30000);
  assert.equal(p.minimumAdjustment, 15000);
  assert.equal(p.deposit, 15000);
  assert.equal(p.balance, 15000);
  const low = quote({ helperHours: 0, consumables: 1 }, rates, { ...option, laborHours: 1 }, [{ id: 'a', price: 25 }]);
  assert.equal(low.subtotal, 30000);
  assert.equal(low.tax, 400);
  assert.equal(low.deposit, 15000);
});

test('explicit catalog price wins and fractional hours round once per role', () => {
  const p = quote({ helperHours: 0.25, consumables: '0.17', installerHours: 1.25 },
    { ...rates, laborRate: 90.25, helperRate: 40.02 }, option, [{ ...catalog[0], price: '125.15' }]);
  assert.equal(p.equipment, 25030);
  assert.equal(p.installer, 11281);
  assert.equal(p.helper, 1001);
  assert.equal(p.tax, 2002);
  assert.equal(p.subtotal, 37329);
});

test('per-job markup overrides the fallback only on cost-only equipment', () => {
  const p = quote({ ...job.pricing, markupPct: '10' });
  assert.equal(p.equipment, 44000);
  const fixed = quote({ ...job.pricing, markupPct: 0 }, rates, option, [{ ...catalog[0], price: 260 }]);
  assert.equal(fixed.equipment, 52000);
});

test('different scopes support explicit zero and independent tier overrides', () => {
  const r = build({ good: { installerHours: '1', helperHours: 0, consumables: 0 }, best: { helperHours: '4' } });
  assert.match(r.proposalMarkdown, /Subtotal \| \$600\.00 \| \$1,010\.00 \| \$1,110\.00/);
});

test('configured design fee alone never claims a payment or changes a quote', () => {
  assert.deepEqual(build(), build({}, { ...rates, designFee: 0, depositPct: 98 }));
  assert.doesNotMatch(build().proposalMarkdown, /payment credited/);
});

test('a payment applies once, preserves the standard deposit and reduces the final balance', () => {
  const p = quote({ ...job.pricing, designPaid: 200 });
  assert.equal(p.credit, 20000);
  assert.equal(p.deposit, 50500);
  assert.equal(p.balance, 34500);
  assert.equal(p.credit + p.deposit + p.balance, p.total);
  for (const name of ['Dedicated Theater', 'Media Room', 'Pre-Drywall Design']) {
    const result = buildProposal(design, catalog, rates, { discovery: { packages: [name] }, pricing: { ...job.pricing, designPaid: 200 } });
    assert.match(result.proposalMarkdown, /Design payment credited \| \$200\.00/);
  }
  assert.throws(() => buildProposal(design, catalog, rates, { discovery: { packages: ['Whole-Home Audio'] }, pricing: { ...job.pricing, designPaid: 200 } }), /eligible/);
});

test('never collect more than outstanding or silently discard a payment', () => {
  const p = quote({ ...job.pricing, designPaid: 800 });
  assert.equal(p.deposit, 25000);
  assert.equal(p.balance, 0);
  assert.equal(build({ designPaid: 1200 }).ready, false);
});

test('missing or invalid settings, hours and allowances fail before a paid model call', async () => {
  for (const change of [{ minimumJob: 0 }, { laborRate: null }, { helperRate: -1 }, { taxRate: 101 }]) {
    assert.ok(pricingError({ ...rates, ...change }, job));
  }
  for (const patch of [{ helperHours: '' }, { consumables: -1 }, { installerHours: 'abc' }, { designPaid: -10 }]) {
    assert.throws(() => build(patch));
  }
  await assert.rejects(draftProposal({ job: {}, settings: rates }), /confirm the job pricing/);
});

test('unknown, missing-price, labor or malformed line items never produce a shareable quote', () => {
  for (const products of [[], [{ id: 'a' }], [{ id: 'a', price: -2 }], [{ id: 'a', price: 100, category: 'Labor' }]]) {
    const result = build({}, rates, design, products);
    assert.equal(result.ready, false);
    assert.match(result.proposalMarkdown, /\[TOTAL\]/);
    assert.ok(result.fitChecks.length);
  }
  for (const invalid of [null, {}, { items: [], laborHours: -1 }, { ...option, items: [{ catalogId: 'a', qty: 0 }] }]) {
    assert.equal(build({}, rates, { options: { ...design.options, better: invalid } }).ready, false);
  }
});

test('pricing inputs and labor-only catalog products stay out of the design prompt', () => {
  const { user } = buildPrompt({ job, settings: rates, catalog: [...catalog, { id: 'labor', name: 'Work', category: 'Labor' }] });
  assert.doesNotMatch(user, /helperRate|helperHours|designPaid|consumables|laborRate|"cost"|"Work"/);
});

test('draft worker passes trusted job inputs into the calculator', async t => {
  const original = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-only';
  t.after(() => {
    if (original === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = original;
  });
  t.mock.method(global, 'fetch', async () => ({
    ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(design) }] })
  }));
  const result = await draftProposal({ job, settings: rates, catalog });
  assert.equal(result.pricingVersion, 4);
  assert.equal(result.ready, true);
  assert.match(result.proposalMarkdown, /Deposit due at approval \| \$505\.00/);
  assert.match(result.proposalMarkdown, /\$1,050\.00/);
});
