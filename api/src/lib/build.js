// Turns the model's compact design (items, quantities, hours) into a priced proposal.
// All pricing math happens here, from the catalog and settings, never in the model.

const TIERS = ['good', 'better', 'best'];
const TIER_LABEL = { good: 'Good', better: 'Better', best: 'Best' };

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const usd = (n) => (n == null ? null : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();

function unitPrice(item, settings) {
  const price = num(item.price);
  if (price != null) return price;
  const cost = num(item.cost), markup = num(settings.hardwareMarkupPct);
  if (cost != null && markup != null) return Math.round(cost * (1 + markup / 100) * 100) / 100;
  return null;
}

function priceOption(opt, byId, settings, warnings, tier) {
  const lines = [];
  for (const it of Array.isArray(opt?.items) ? opt.items : []) {
    const c = byId.get(String(it.catalogId));
    if (!c) { warnings.add(`The ${TIER_LABEL[tier]} option referenced a product not in your catalog; it was left out.`); continue; }
    const qty = Math.max(1, Math.round(num(it.qty) || 1));
    const unit = unitPrice(c, settings);
    lines.push({ name: c.name, category: c.category, qty, unit, total: unit == null ? null : Math.round(unit * qty * 100) / 100 });
  }
  const missing = lines.some((l) => l.unit == null);
  const equipment = missing ? null : Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100;
  const hours = num(opt?.laborHours);
  const rate = num(settings.laborRate);
  const labor = hours != null && rate != null ? Math.round(hours * rate * 100) / 100 : null;
  const taxRate = num(settings.taxRate) ?? 0;
  const tax = equipment == null ? null : Math.round(equipment * (taxRate / 100) * 100) / 100;
  const total = equipment != null && labor != null ? Math.round((equipment + labor + tax) * 100) / 100 : null;
  const depositPct = num(settings.depositPct) ?? 50;
  const deposit = total == null ? null : Math.round(total * (depositPct / 100) * 100) / 100;
  return { lines, equipment, hours, labor, tax, total, deposit, areas: opt?.areas || {} };
}

function buildProposal(design, catalog, settings) {
  const byId = new Map(catalog.map((c) => [String(c.id), c]));
  const warnings = new Set();
  const rec = TIERS.includes(design.recommended) ? design.recommended : 'better';
  const priced = Object.fromEntries(TIERS.map((t) => [t, priceOption(design.options?.[t], byId, settings, warnings, t)]));
  const head = TIERS.map((t) => (t === rec ? `${TIER_LABEL[t]} (recommended)` : TIER_LABEL[t]));
  const row = (label, f) => `| ${label} | ${TIERS.map((t) => f(priced[t])).join(' | ')} |`;
  const s = design.summary || {};

  const md = [];
  md.push('## Your goals and our recommendation', '');
  if (s.goals) md.push(`**What you told us:** ${s.goals}`, '');
  if (s.findings) md.push(`**What we found:** ${s.findings}`, '');
  if (s.recommendation) md.push(`**What we recommend:** ${s.recommendation}`, '');

  md.push('## Options', '', 'Each option is a fixed price for the scope listed.', '');
  md.push(`| | ${head.join(' | ')} |`, `| --- | ${TIERS.map(() => '---').join(' | ')} |`);
  md.push(row('Network', (p) => cell(p.areas.network || '—')));
  md.push(row('Audio', (p) => cell(p.areas.audio || '—')));
  md.push(row('Video / theater', (p) => cell(p.areas.video || '—')));
  md.push(row('Equipment', (p) => usd(p.equipment) || '[TOTAL]'));
  md.push(row('Design and labor', (p) => (p.labor != null ? usd(p.labor) : `[LABOR] (${p.hours ?? '?'} hrs)`)));
  md.push(row(`Sales tax (${num(settings.taxRate) ?? 0}% on equipment)`, (p) => usd(p.tax) || '[TAX]'));
  md.push(row('**Total**', (p) => `**${usd(p.total) || '[TOTAL]'}**`));
  md.push(row(`Deposit to schedule (${num(settings.depositPct) ?? 50}%)`, (p) => usd(p.deposit) || '[DEPOSIT]'));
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
  for (const t of TIERS) md.push(`- ${TIER_LABEL[t]}: ${priced[t].hours ?? '?'} hours`);

  const missingPrice = TIERS.some((t) => priced[t].lines.some((l) => l.unit == null));
  if (missingPrice) warnings.add('Some products have no price in your catalog, so totals show placeholders. Add prices in Catalog.');
  if (num(settings.laborRate) == null) warnings.add('No labor rate is set, so labor shows [LABOR]. Set it in Settings.');

  const fitChecks = [
    ...[...warnings].map((m) => ({ level: 'warn', message: m })),
    ...(Array.isArray(design.fitChecks) ? design.fitChecks : []).filter((c) => c && c.message).map((c) => ({ level: c.level === 'warn' ? 'warn' : 'ok', message: String(c.message) }))
  ];
  const openQuestions = Array.isArray(design.openQuestions) ? design.openQuestions.map(String) : [];
  return { proposalMarkdown: md.join('\n'), fitChecks, openQuestions };
}

module.exports = { buildProposal };
