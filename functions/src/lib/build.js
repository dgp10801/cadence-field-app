// Turns the model's compact design (items, quantities, hours) into a priced proposal.
// All pricing math happens here, from the catalog and settings, never in the model.

const { TIERS, priceOption, pricingError } = require('./pricing');
const TIER_LABEL = { good: 'Good', better: 'Better', best: 'Best' };

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usd = cents => cents == null ? null : currency.format(cents / 100);
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();

function buildProposal(design, catalog, settings, job) {
  const error = pricingError(settings, job);
  if (error) throw new Error(error);
  const byId = new Map(catalog.map((c) => [String(c.id), c]));
  const warnings = new Set();
  const rec = TIERS.includes(design.recommended) ? design.recommended : 'better';
  const priced = Object.fromEntries(TIERS.map((t) => [t, priceOption(design.options?.[t], byId, settings, job.pricing, warnings, t)]));
  const ready = TIERS.every(t => priced[t].complete);
  const head = TIERS.map((t) => (t === rec ? `${TIER_LABEL[t]} (recommended)` : TIER_LABEL[t]));
  const row = (label, f) => `| ${label} | ${TIERS.map((t) => f(priced[t])).join(' | ')} |`;
  const s = design.summary || {};

  const md = [];
  md.push('## Your goals and our recommendation', '');
  if (s.goals) md.push(`**What you told us:** ${s.goals}`, '');
  if (s.findings) md.push(`**What we found:** ${s.findings}`, '');
  if (s.recommendation) md.push(`**What we recommend:** ${s.recommendation}`, '');

  md.push('## Options', '', ready ? 'Each option is a fixed price for the scope listed.' : '**Incomplete estimate. Resolve the pricing checks before sharing.**', '');
  md.push(`| | ${head.join(' | ')} |`, `| --- | ${TIERS.map(() => '---').join(' | ')} |`);
  md.push(row('Network', (p) => cell(p.areas.network || '—')));
  md.push(row('Audio', (p) => cell(p.areas.audio || '—')));
  md.push(row('Video / theater', (p) => cell(p.areas.video || '—')));
  md.push(row('Equipment', p => usd(p.equipment) || '[TOTAL]'));
  md.push(row('Design and labor (includes supplies)', p => usd(p.services) || '[LABOR]'));
  md.push(row('Subtotal', p => usd(p.subtotal) || '[TOTAL]'));
  md.push(row(`Sales tax (${Number(settings.taxRate)}% on equipment)`, p => usd(p.tax) || '[TAX]'));
  md.push(row('**Total**', p => `**${usd(p.total) || '[TOTAL]'}**`));
  if (Number(job.pricing.designPaid) > 0) {
    md.push(row('Design payment credited', p => usd(p.credit) || '[CREDIT]'));
    md.push(row('Remaining after credit', p => usd(p.outstanding) || '[TOTAL]'));
  }
  const capped = TIERS.some(t => priced[t].deposit < priced[t].equipment);
  md.push(row(capped ? 'Deposit (up to equipment subtotal)' : 'Deposit (equipment subtotal)', p => usd(p.deposit) || '[DEPOSIT]'));
  md.push(row('Due on completion after deposit', p => usd(p.balance) || '[BALANCE]'));
  md.push('');

  const scope = Array.isArray(design.scope) ? design.scope : [];
  if (scope.length) {
    md.push('## Scope by area', '', '| Area | Work | Notes |', '| --- | --- | --- |');
    for (const r of scope) md.push(`| ${cell(r.area)} | ${cell(r.work)} | ${cell(r.notes)} |`);
    md.push('');
  }

  const p = priced[rec];
  md.push(`## Equipment list (${TIER_LABEL[rec]})`, '', '| Item | Qty | Unit price | Total |', '| --- | ---: | ---: | ---: |');
  for (const l of p.lines) md.push(`| ${cell(l.name)} | ${l.qty} | ${usd(l.unit) || '[PRICE]'} | ${usd(l.total) || '[PRICE]'} |`);
  md.push(`| **Equipment subtotal** | | | **${usd(p.equipment) || '[TOTAL]'}** |`, '');

  md.push('## Estimated labor', '');
  for (const t of TIERS) {
    const { hours, helperHours } = priced[t];
    md.push(`- ${TIER_LABEL[t]}: ${hours ?? '?'} installer hours, ${helperHours} helper hours`);
    if (priced[t].minimumAdjustment > 0) warnings.add(`The ${TIER_LABEL[t]} option uses the minimum job price.`);
  }

  const fitChecks = [
    ...[...warnings].map((m) => ({ level: 'warn', message: m })),
    ...(Array.isArray(design.fitChecks) ? design.fitChecks : []).filter((c) => c && c.message).map((c) => ({ level: c.level === 'warn' ? 'warn' : 'ok', message: String(c.message) }))
  ];
  const openQuestions = Array.isArray(design.openQuestions) ? design.openQuestions.map(String) : [];
  return { pricingVersion: 3, options: priced, recommended: rec, summary: s, scope, ready, proposalMarkdown: md.join('\n'), fitChecks, openQuestions };
}

module.exports = { buildProposal };
