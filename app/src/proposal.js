import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { money, tiers } from './review.js';

// Only draw customer-facing fields. Never serialize the job, catalog, notes or cost review.
export async function generate(p, client) {
  if (!p.ready || !tiers.every((t) => p.options?.[t]?.complete)) throw Error('Finish pricing first.');
  const doc = await PDFDocument.create();
  doc.setTitle('Cadence Home Technology | Project proposal');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.16, 0.14, 0.28),
    mint = rgb(0.31, 0.84, 0.78),
    white = rgb(1, 1, 1);
  const pale = rgb(0.95, 0.95, 0.98),
    sea = rgb(0.86, 0.97, 0.96),
    mute = rgb(0.35, 0.33, 0.44);
  let page, y;
  const text = (s, x, top, size = 10, font = normal, color = ink, right = false) => {
    const v = String(s);
    page.drawText(v, { x: right ? x - font.widthOfTextAtSize(v, size) : x, y: 792 - top, size, font, color });
  };
  const box = (x, top, width, height, color) =>
    page.drawRectangle({ x, y: 792 - top - height, width, height, color });
  function start(label) {
    page = doc.addPage([612, 792]);
    box(0, 0, 612, 68, ink);
    text('C', 40, 46, 32, bold, mint);
    page.drawCircle({ x: 62, y: 757, size: 2.5, color: rgb(0.97, 0.79, 0.65) });
    text('Cadence Home Technology', 78, 40, 16, bold, white);
    text(label, 572, 39, 10, bold, mint, true);
    box(40, 748, 532, 1, pale);
    text('hello@cadencehometech.com    /    (832) 987-2187', 40, 767, 9, normal, mute);
    text('CADENCE     /     ' + doc.getPageCount(), 572, 767, 9, bold, mute, true);
    y = 100;
  }
  function wrap(value, width, size, font) {
    const lines = [];
    let line = '';
    const fits = (s) => font.widthOfTextAtSize(s, size) <= width;
    for (const word of String(value ?? '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')) {
      if (!word) continue;
      if (line && !fits(line + ' ' + word)) {
        lines.push(line);
        line = '';
      }
      if (line) line += ' ';
      for (const c of word) {
        if (!fits(line + c)) {
          lines.push(line);
          line = '';
        }
        line += c;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function paragraph(value, size = 11, font = normal, color = ink) {
    for (const line of wrap(value, 528, size, font)) {
      if (y + size > 735) start('PROJECT PROPOSAL');
      text(line, 40, y, size, font, color);
      y += size + 5;
    }
    y += 6;
  }
  function section(title) {
    if (y > 665) start('PROJECT DETAILS');
    y += 10;
    paragraph(title, 16, bold);
  }
  const date = new Date(p.generatedAt).toLocaleDateString('en-US', {
    timeZone: 'America/Chicago',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  start('PROJECT PROPOSAL');
  paragraph(date, 10, bold, mute);
  paragraph(client.name || 'Your home technology plan', 23, bold);
  if (client.address) paragraph(client.address, 11, normal, mute);
  const labels = ['Good', 'Better', 'Best'];
  const options = tiers.map((t) => p.options[t]);
  function comparisonHead() {
    box(40, y, 532, 35, ink);
    text('Project investment', 50, y + 22, 11, bold, white);
    tiers.forEach((t, i) => {
      const right = 340 + i * 111;
      text(labels[i], right, y + 19, 12, bold, white, true);
      if (t === p.recommended) text('RECOMMENDED', right, y + 30, 7, bold, mint, true);
    });
    y += 35;
  }
  comparisonHead();
  for (const [title, key] of [
    ['Equipment', 'equipment'],
    ['Design, labor and supplies', 'services'],
    ['Subtotal', 'subtotal'],
    ['Equipment tax', 'tax'],
    ['Total', 'total'],
    ['Design payment credited', 'credit'],
    ['Deposit due at approval', 'deposit'],
    ['Due on completion', 'balance'],
  ]) {
    if (key === 'credit' && !options[0].credit) continue;
    const strong = ['total', 'balance'].includes(key);
    box(40, y, 532, 29, strong ? sea : pale);
    text(title, 50, y + 18, 10, strong ? bold : normal);
    options.forEach((o, i) => {
      const amount = money(o[key]);
      text(
        amount,
        340 + i * 111,
        y + 18,
        Math.min(10, 980 / bold.widthOfTextAtSize(amount, 10)),
        strong ? bold : normal,
        ink,
        true,
      );
    });
    y += 30;
  }
  y += 16;
  if (p.summary?.goals) {
    section('What you want');
    paragraph(p.summary.goals);
  }
  if (p.summary?.recommendation) {
    section('Our recommendation');
    paragraph(p.summary.recommendation);
  }
  section('Next steps');
  paragraph(
    'Choose an option and confirm the scope with Cadence. We will verify availability and scheduling with you before ordering equipment.',
  );
  start('SCOPE AND EQUIPMENT');
  for (const r of p.scope || []) {
    if (!r?.work) continue;
    section(r.area || 'Scope');
    paragraph(r.work);
  }
  for (const [i, o] of options.entries()) {
    const title = labels[i] + (tiers[i] === p.recommended ? '   /   Recommended' : '');
    section(title);
    for (const key of ['network', 'audio', 'video']) if (o.areas?.[key]) paragraph(o.areas[key]);
    if (!o.lines.length) {
      paragraph('Labor and services only');
      continue;
    }
    function header() {
      box(40, y, 532, 24, ink);
      for (const [name, x] of [
        ['Equipment', 48],
        ['Qty', 348],
        ['Unit price', 449],
        ['Amount', 562],
      ])
        text(name, x, y + 16, 9, bold, white, x !== 48);
      y += 24;
    }
    if (y > 650) {
      start('EQUIPMENT');
      section(title);
    }
    header();
    for (const line of o.lines) {
      const rows = wrap(line.name, 258, 10, normal);
      const height = 12 + 13 * rows.length;
      if (y + height > 735) {
        start('EQUIPMENT');
        section(title);
        header();
      }
      box(40, y, 532, height - 1, pale);
      rows.forEach((s, j) => text(s, 48, y + 16 + j * 13));
      text(line.qty, 348, y + 16, 10, normal, ink, true);
      text(money(line.unit), 449, y + 16, 9, normal, ink, true);
      text(money(line.total), 562, y + 16, 9, bold, ink, true);
      y += height;
    }
    y += 18;
  }
  return doc.save();
}
