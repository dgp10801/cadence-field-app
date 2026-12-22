import { parse } from 'csv-parse/browser/esm/sync';

// Public manufacturer references, no distributor content. Owners set their own prices.
export const library = [];
function group(category, brand, models) {
  for (const [model, specs, capacity = {}] of models)
    library.push({ category, brand, model, name: brand + ' ' + model, specs, ...capacity });
}
group('Network', 'UniFi', [
  ...['UCG-Ultra', 'UCG-Max', 'UDM-Pro', 'UDM-SE', 'UCG-Fiber'].map((m) => [m, 'Cloud gateway']),
  ['USW-Lite-8-PoE', '8-port switch', { ports: 4, budget: 52 }],
  ['USW-16-PoE', '16-port switch', { ports: 8, budget: 42 }],
  ['USW-24-PoE', '24-port switch', { ports: 16, budget: 95 }],
  ['U6+', 'Wireless access point', { watts: 9 }],
  ['U6 Pro', 'Wireless access point', { watts: 13 }],
  ['U7 Pro', 'Wireless access point', { watts: 21 }],
]);
group('Audio', 'Sonos', [
  ['Amp', 'Stereo amplifier', { channels: 2 }],
  ['Port', 'Streaming component'],
  ...['Era 100', 'Era 300', 'Five', 'Move 2'].map((m) => [m, 'Powered speaker']),
  ...['Arc Ultra', 'Beam (Gen 2)', 'Ray'].map((m) => [m, 'Soundbar']),
  ['Sub Mini', 'Powered subwoofer'],
  ['Sub 4', 'Powered subwoofer'],
  ['Outdoor by Sonance', 'Passive outdoor pair', { speakers: 2 }],
  ['In-Ceiling by Sonance 6 inch', 'Passive ceiling pair', { speakers: 2 }],
]);
group(
  'Theater',
  'Denon',
  ['AVR-S770H', 'AVR-X1800H', 'AVR-X2800H', 'AVR-X3800H'].map((m, i) => [
    m,
    'AV receiver',
    { channels: i === 3 ? 9 : 7 },
  ]),
);
group('Theater', 'Klipsch', [
  ...['RP-8000F II', 'RP-6000F II', 'RP-500C II', 'RP-504C II'].map((m) => [
    m,
    'Passive speaker, each',
    { speakers: 1 },
  ]),
  ...['RP-600M II', 'RP-500M II', 'RP-500SA II'].map((m) => [m, 'Passive speakers, pair', { speakers: 2 }]),
  ['RP-1000SW', 'Powered subwoofer'],
  ['RP-1200SW', 'Powered subwoofer'],
]);
group(
  'Video',
  'Epson',
  ['Home Cinema 3800', 'Home Cinema 5050UB', 'Home Cinema LS11000', 'Pro Cinema LS12000'].map((m) => [
    m,
    'Projector. Verify throw distance and screen size.',
  ]),
);

export const limits = { name: 120, category: 40, brand: 60, model: 80, supplier: 60, sku: 80, specs: 400 };
export const capacity = {
  ports: 'Powered PoE ports',
  budget: 'PoE budget (W)',
  watts: 'PoE draw (W)',
  channels: 'Amplified channels',
  speakers: 'Passive channels needed',
};
export const columns = [...Object.keys(limits), 'cost', 'price', ...Object.keys(capacity)];
export function readImport(text, csv) {
  if (!csv) return JSON.parse(text);
  return parse(text, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
    columns: (keys) => {
      if (
        !keys.includes('name') ||
        new Set(keys).size !== keys.length ||
        keys.some((k) => !columns.includes(k))
      )
        throw Error('Use the template headers, including name.');
      return keys;
    },
  });
}
function identity(row) {
  const key = (...values) =>
    values.every((v) => String(v ?? '').trim())
      ? JSON.stringify(values.map((v) => String(v).toLowerCase().trim()))
      : null;
  return [
    key('id', row.id),
    key('sku', row.supplier, row.sku),
    key('model', row.brand, row.model, row.supplier || '-'),
    key('name', row.name, row.supplier || '-'),
  ].filter(Boolean);
}
export function plan(rows, existing, starter = false) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw Error('Choose 1–500 products.');
  const updates = [],
    seen = new Set();
  let added = 0;
  for (const [index, r] of rows.entries()) {
    const fail = (field) => {
      throw Error('Row ' + (index + 1) + ' · Check ' + field + '.');
    };
    if (!r || typeof r.name !== 'string' || !r.name.trim()) fail('name');
    if (r.id != null && (typeof r.id !== 'string' || !r.id.trim() || r.id.length > 64)) fail('ID');
    const keys = identity(r);
    const matches = existing.filter((x) => identity(x).some((k) => keys.includes(k)));
    if (starter && matches.length) continue;
    if (matches.length > 1 || (r.id && matches.length && matches[0].id !== r.id))
      fail('conflicting products');
    const row = { category: 'Other', ...matches[0], id: matches[0]?.id || r.id || crypto.randomUUID() };
    for (const [k, max] of Object.entries(limits))
      if (k in r) {
        if (typeof r[k] !== 'string' || r[k].length > max) fail(k);
        row[k] = r[k].trim();
      }
    row.category ||= 'Other';
    for (const k of ['cost', 'price', ...Object.keys(capacity)])
      if (k in r) {
        const v = String(r[k] ?? '').trim();
        if (v && !(k in capacity ? /^\d{1,5}$/ : /^\d{1,8}(\.\d{1,2})?$/).test(v)) fail(k);
        row[k] = v ? Number(v) : null;
      }
    for (const key of identity(row)) {
      if (seen.has(key)) fail('duplicate product');
      seen.add(key);
    }
    if (!matches.length) added++;
    updates.push(row);
  }
  if (existing.length + added > 500) throw Error('Catalog limit is 500. Narrow the selection first.');
  return { updates, added };
}
