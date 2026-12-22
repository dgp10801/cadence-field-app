// Exercise the built PWA against isolated routes. No Azure, model or mailbox requests.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { buildProposal } = require('../src/lib/build');

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome' });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      serviceWorkers: 'block', reducedMotion: 'reduce'
    });
    const errors = [];
    let payload;
    page.setDefaultTimeout(12000);
    page.on('pageerror', err => errors.push(err.message));
    await page.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== 'https://sample.invalid') return route.abort();
      const path = url.pathname;
      if (path === '/.auth/me') return route.fulfill({ json: { clientPrincipal: { userId: 'sample' } } });
      if (path === '/api/drafts') {
        payload = req.postDataJSON();
        return route.fulfill({ json: { ok: true, draftId: 'fixture' } });
      }
      if (path === '/api/drafts/fixture') {
        const item = payload.catalog.find(x=>x.name==='Demo item');
        assert.ok(item);
        assert.equal(payload.catalog.length,1);
        const option = { laborHours: 8, items: [{ catalogId: item.id, qty: 1 }] };
        const design = { options: { good: option, better: option, best: option } };
        const result = buildProposal(design, payload.catalog, payload.settings, payload.job);
        return route.fulfill({ json: { status: 'done', result } });
      }
      if (path.startsWith('/api/')) return route.fulfill({ json: { ok: true, jobs: [], serverTime: Date.now() } });
      return route.fulfill({ path: join('app/dist', path === '/' ? 'index.html' : path) });
    });
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto('https://sample.invalid/');
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    for (const [label, value] of [
      ['Labor rate', '100'], ['Helper billing rate', '50'], ['Minimum job price', '300'],
      ['Design fee', '200'], ['Sales tax rate', '8'], ['Hardware markup', '25']
    ]) await page.getByLabel(label).fill(value);
    await button('Save').click();
    await page.getByText('Saved. Syncing to everyone.').waitFor();
    await page.getByRole('link', { name: 'Back' }).click();
    await page.getByRole('link', {name:'Catalog',exact:true}).click();
    await button('Review 41 starter models').click();
    await button('Apply changes').click();
    await page.getByText(/Saved .* products/).waitFor();
    await page.locator('input[type=file]').setInputFiles({
      name:'catalog.csv', mimeType:'text/csv', buffer:Buffer.from('name,cost,watts\nDemo item,500,20')
    });
    await button('Apply changes').click();
    await page.getByText('Saved 1 product.').waitFor();
    await page.getByRole('link', {name:'Back'}).click();
    await button('+ New walkthrough').click();
    await button('Discovery').click();
    await button('Media Room').click();
    await button('Proposal').click();
    await page.getByLabel('All options Installer hours').fill('4');
    await page.getByLabel('All options Helper hours').fill('2');
    await page.getByLabel('All options Supplies ($)').fill('10');
    await page.getByLabel('Job markup').fill('10');
    await button('Record $200.00 already paid').click();
    await button('Draft proposal').click();
    await button('Copy').waitFor();
    assert.equal(await button('Copy').isEnabled(), true);
    for (const [label, amount] of [
      ['Equipment', '$550.00'], ['Subtotal', '$1,060.00'], ['Total', '$1,104.00'],
      ['Design payment credited', '$200.00'], ['Deposit due at approval', '$530.00'],
      ['Due on completion after deposit', '$374.00']
    ]) {
      const row = page.locator('.doc tr').filter({ has: page.getByText(label, { exact: true }) });
      assert.equal(await row.locator('td').nth(1).innerText(), amount);
    }
    await page.getByLabel('Installer cost per hour').fill('40');
    await page.getByLabel('Helper cost per hour').fill('20');
    await page.getByLabel('Travel cost').fill('50');
    await page.getByLabel('Other direct costs').fill('0');
    assert.equal(await page.locator('.profit strong').first().innerText(),'$300.00');
    assert.equal(await page.getByText(/PoE watts/).count(),3);
    assert.equal(await page.getByText(/Coverage pending/).count(), 3);
    await page.getByLabel('Other upfront expenses').fill('150');
    assert.equal(await page.getByText(/130.00 uncovered. Recommended deposit 65%/).count(), 3);
    await page.getByRole('combobox',{name:'GOOD deposit'}).selectOption('65');
    assert.equal(await page.getByText(/Covers .*660.00/).count(), 1);
    const doc = await page.locator('.doc').innerText();
    assert.match(doc, /Deposit due at approval\s+\$689.00\s+\$530.00/);
    assert.match(doc, /Due on completion after deposit\s+\$215.00/);
    assert.doesNotMatch(doc, /uncovered|dealer cost|upfront|gross profit/i);
    const file = page.waitForEvent('download');
    await button('Save PDF').click();
    assert.equal((await file).suggestedFilename(),'Cadence-Proposal.pdf');
    await page.getByLabel('All options Helper hours').fill('3');
    assert.equal(await button('Save PDF').isDisabled(),true);
    assert.equal(await button('Download').isDisabled(), true);
    assert.equal(await button('Copy').isDisabled(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(errors, []);
    console.log('Phone walkthrough, settings, totals, design credit, deposit and stale-draft protection passed.');
  } finally {
    await browser.close();
  }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
