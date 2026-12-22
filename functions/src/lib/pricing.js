// Quote in cents. Rates, allowances and payments come from the owners, never the model.
const TIERS = ['good', 'better', 'best'];
const COMPLEX = new Set(['Dedicated Theater', 'Media Room', 'Pre-Drywall Design']);
const blank = v => v == null || (typeof v === 'string' && v.trim() === '');

// Parse up to two decimal places into integer cents, hundredths of an hour or basis points.
function units(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const text = String(v).trim().replace(/^\./, '0.');
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(text);
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}
function product(a, b, divisor) {
  const n = a * b;
  return Number.isSafeInteger(n) ? Math.round(n / divisor) : null;
}

function pricingError(settings = {}, job = {}) {
  const pricing = job.pricing;
  if (!pricing) return 'Refresh Cadence Field and confirm the job pricing before drafting.';
  if (!(units(settings.laborRate) > 0) || !(units(settings.minimumJob) > 0)) {
    return 'Set a positive installer rate and minimum job price in Settings.';
  }
  if (!blank(pricing.markupPct) && units(pricing.markupPct) == null) return 'Check the job markup.';
  const tax = units(settings.taxRate);
  if (tax == null || tax > 10000) return 'Confirm the equipment tax rate in Settings.';
  for (const tier of TIERS) {
    const input = inputs(pricing, tier);
    if (input.helper == null || input.supplies == null) {
      return 'Enter helper hours and consumables for each option. Enter 0 if none.';
    }
    if (input.helper > 0 && !(units(settings.helperRate) > 0)) {
      return 'Set the customer rate for helper hours in Settings.';
    }
    if (input.invalidHours) return 'Check installer hours or leave them blank for an estimate.';
  }
  const paid = units(pricing.designPaid ?? 0);
  if (paid == null) return 'Confirm the design payment received.';
  const packages = job.discovery?.packages;
  if (paid > 0 && !(Array.isArray(packages) && packages.some(p => COMPLEX.has(p)))) {
    return 'Confirm the design payment and select the eligible media room, theater or pre-wire package.';
  }
  return null;
}

function inputs(pricing, tier) {
  const override = pricing[tier] || {};
  const value = key => blank(override[key]) ? pricing[key] : override[key];
  const hours = value('installerHours');
  return {
    hours: units(hours), invalidHours: !blank(hours) && units(hours) == null,
    helper: units(value('helperHours')), supplies: units(value('consumables'))
  };
}

function unitPrice(item, markupPct) {
  if (!blank(item.price)) return units(item.price);
  const cost = units(item.cost), markup = units(markupPct);
  return cost == null || markup == null ? null : product(cost, 10000 + markup, 10000);
}

// Caller validates job and settings once with pricingError before pricing any option.
function priceOption(opt, byId, settings, pricing, warnings, tier) {
  const lines = [];
  const input = inputs(pricing, tier);
  const markup = blank(pricing.markupPct) ? settings.hardwareMarkupPct : pricing.markupPct;
  const hours = input.hours ?? units(opt?.laborHours);
  const result = { lines, areas: opt?.areas || {}, hours: hours == null ? null : hours / 100,
    helperHours: input.helper / 100, complete: false };
  function incomplete(reason) {
    warnings.add('Check the ' + tier + ' option. ' + reason);
    return result;
  }
  if (!Array.isArray(opt?.items)) return incomplete('The equipment list is missing.');
  for (const it of opt.items) {
    const item = byId.get(String(it?.catalogId));
    if (!item) return incomplete('A product is missing from the catalog.');
    if (String(item.category).trim().toLowerCase() === 'labor') {
      return incomplete('Use installer hours instead of labor products.');
    }
    const qty = Number(it.qty);
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 10000) return incomplete('Check item quantities.');
    const unit = unitPrice(item, markup);
    lines.push({ catalogId: item.id, name: item.name, qty, unit, total: unit == null ? null : unit * qty });
  }
  if (lines.some(l => l.unit == null)) return incomplete('Check product prices and hardware markup.');
  if (hours == null) return incomplete('Installer hours are missing or invalid.');
  const equipment = lines.reduce((sum, l) => sum + l.total, 0);
  const installer = product(hours, units(settings.laborRate), 100);
  const helper = product(input.helper, units(settings.helperRate) ?? 0, 100);
  const tax = product(equipment, units(settings.taxRate), 10000);
  if (installer == null || helper == null || tax == null || !Number.isSafeInteger(equipment)) {
    return incomplete('Check the amounts and quantities.');
  }
  const base = equipment + installer + helper + input.supplies;
  if (!base) return incomplete('No billable scope was specified.');
  const subtotal = Math.max(base, units(settings.minimumJob));
  const total = subtotal + tax;
  const credit = units(pricing.designPaid ?? 0);
  if (credit > total) return incomplete('The design payment exceeds the project total.');
  const outstanding = total - credit;
  const deposit = Math.min(Math.round(subtotal / 2), outstanding);
  return { ...result, complete: true, equipment, installer, helper, supplies: input.supplies,
    minimumAdjustment: subtotal - base, services: subtotal - equipment, subtotal, tax, total,
    credit, outstanding, depositRate: 50, deposit, balance: outstanding - deposit };
}

module.exports = { TIERS, pricingError, priceOption };
