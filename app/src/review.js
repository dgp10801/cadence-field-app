export const tiers = ['good', 'better', 'best'];
export const money = (cents) =>
  cents == null ? 'Pending' : (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const cents = (n) => (/^\d{1,8}(\.\d{1,2})?$/.test(String(n)) ? Math.round(Number(n) * 100) : null);
function labor(rate, hours) {
  if (!hours) return 0;
  return cents(rate) == null ? null : Math.round((cents(rate) * Math.round(hours * 100)) / 100);
}
export function review(option, products, costs) {
  const parts = new Map(products.map((i) => [i.id, i]));
  const fit = { ports: 0, watts: 0, budget: 0, channels: 0, speakers: 0, devices: 0 };
  const warnings = [];
  let equipment = 0;
  for (const line of option.lines) {
    const item = parts.get(line.catalogId);
    const cost = cents(item?.cost);
    if (cost == null) equipment = null;
    else if (equipment != null) equipment += cost * line.qty;
    if (!item || !['ports', 'watts', 'channels', 'speakers'].some((k) => item[k] > 0))
      warnings.push('Review manually · ' + line.name);
    for (const key of ['ports', 'watts', 'budget', 'channels', 'speakers'])
      fit[key] += Number(item?.[key] || 0) * line.qty;
    if (item?.watts > 0) fit.devices += line.qty;
  }
  for (const [label, needed, available] of [
    ['PoE ports', fit.devices, fit.ports],
    ['PoE watts', fit.watts, fit.budget],
    ['Amplified channels', fit.speakers, fit.channels],
  ]) {
    if (needed > available)
      warnings.unshift(
        label +
          ' · ' +
          needed +
          ' needed, ' +
          available +
          ' listed. Confirm existing capacity or revise the design.',
      );
  }
  const breakdown = {
    Equipment: equipment,
    Installer: labor(costs.owner, option.hours),
    Helper: labor(costs.helper, option.helperHours),
    Supplies: option.supplies,
    Travel: cents(costs.travel),
    Other: cents(costs.other),
  };
  const values = Object.values(breakdown);
  const direct = values.includes(null) ? null : values.reduce((a, b) => a + b, 0);
  const profit = direct == null ? null : option.subtotal - direct;
  const margin = profit == null ? null : ((100 * profit) / option.subtotal).toFixed(1) + '%';
  return { breakdown, profit, margin, warnings };
}

// Private review only. Additional advances are the upfront portion of costs already
// budgeted elsewhere. Do not count them a second time in gross profit.
export function coverage(option, equipment, extra) {
  const advances = cents(extra);
  if (equipment == null || advances == null) return null;
  const needed = equipment + option.supplies + advances;
  const gap = Math.max(0, needed - option.deposit);
  const suggested = depositRates.find(rate => depositFor(option, rate) >= needed);
  return { needed, gap, suggested };
}

export const depositRates = Array.from({ length: 11 }, (_, i) => 50 + 5 * i);
function depositFor(option, rate) {
  return Math.min(option.outstanding, Math.round(option.subtotal * rate / 100));
}

// Update only the two payment rows identified by the pricing service.
// User-entered and model-generated text can contain identical table labels.
export function adjustDeposit(proposal, tier, rate) {
  if (!tiers.includes(tier) || !depositRates.includes(rate)) throw Error('Invalid deposit selection');
  const option = proposal.options[tier];
  const deposit = depositFor(option, rate);
  const options = { ...proposal.options, [tier]: {
    ...option, depositRate: rate, deposit, balance: option.outstanding - deposit,
  }};
  const rows = proposal.markdown.split('\n');
  const index = proposal.paymentRow;
  const row = (label, key) => '| ' + label + ' | ' + tiers.map(t => money(options[t][key])).join(' | ') + ' |';
  rows[index] = row('Deposit due at approval', 'deposit');
  rows[index + 1] = row('Due on completion after deposit', 'balance');
  return { ...proposal, options, markdown: rows.join('\n') };
}
