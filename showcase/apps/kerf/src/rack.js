import { formatLength, formatMoney, TICKS } from './units.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.append(n);
  return n;
};
const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const MAX_GROUPS = 30;
const CHAR = 6.3; // average advance of the condensed board lettering at 12.5px

function rulerSteps(unit, scale) {
  // [minor, major, label] in ticks, chosen so labels sit at least ~56px apart
  const opts = unit === 'mm'
    ? [[10, 50, 100], [50, 100, 500], [100, 500, 1000], [500, 1000, 2000], [1000, 5000, 5000]].map((a) => a.map((v) => v * TICKS.mm))
    : [[1, 6, 12], [6, 12, 24], [12, 60, 60], [12, 120, 120]].map((a) => a.map((v) => v * TICKS.in));
  return opts.find(([, , lab]) => lab * scale >= 56) || opts[opts.length - 1];
}

function rulerLabel(t, unit) {
  if (unit === 'mm') return `${+(t / (1000 * TICKS.mm)).toFixed(1)}\u00a0m`;
  return `${t / (12 * TICKS.in)}′`;
}

function drawRuler(maxLen, scale, unit) {
  const width = Math.ceil(maxLen * scale);
  const svg = el('svg', { class: 'ruler', viewBox: `0 0 ${width} 30`, width, height: 30, 'aria-hidden': 'true', preserveAspectRatio: 'none' });
  el('rect', { class: 'strip', x: 0, y: 0, width, height: 30, rx: 2 }, svg);
  const [minor, major, lab] = rulerSteps(unit, scale);
  for (let t = 0; t <= maxLen; t += minor) {
    const x = Math.min(t * scale, width - 0.5) + 0.5;
    const big = t % major === 0, l = t % lab === 0;
    el('line', { x1: x, x2: x, y1: 0, y2: l ? 14 : big ? 10 : 5, 'stroke-width': 1 }, svg);
    if (l && t > 0 && x < width - 24) el('text', { x: x + 3, y: 25 }, svg).textContent = rulerLabel(t, unit);
  }
  return svg;
}

// A few gentle grain lines, the same for the same board every time.
function grain(svg, w, seed) {
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let k = 0; k < 4; k++) {
    const y = 8 + k * 10 + r() * 4, amp = 1.5 + r() * 3, waves = 1 + Math.floor(r() * 3);
    let d = `M0 ${y.toFixed(1)}`;
    for (let i = 1; i <= waves * 2; i++) {
      const x = (w * i) / (waves * 2), cx = x - w / (waves * 4);
      d += ` Q${cx.toFixed(1)} ${(y + (i % 2 ? amp : -amp)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    el('path', { class: 'grain', d }, svg);
  }
}

function fitText(g, x, w, lines) {
  const fits = (str) => str.length * CHAR <= w - 8;
  const [a, b] = lines;
  if (a && b && fits(a) && fits(b)) {
    el('text', { x: x + w / 2, y: 21, 'text-anchor': 'middle' }, g).textContent = a;
    el('text', { x: x + w / 2, y: 37, 'text-anchor': 'middle', class: 'len' }, g).textContent = b;
  } else if (b && fits(b)) {
    el('text', { x: x + w / 2, y: 29, 'text-anchor': 'middle', class: 'len' }, g).textContent = b;
  } else if (!b && a && fits(a)) {
    el('text', { x: x + w / 2, y: 29, 'text-anchor': 'middle' }, g).textContent = a;
  }
}

export function boardText(b, unit, P) {
  const L = (t) => formatLength(t, unit);
  const parts = b.cuts.map((c) => `${c.label ? c.label + ' ' : ''}${L(c.len)}`);
  if (b.offcut) parts.push(`offcut ${L(b.offcut)} ${b.keep ? 'to keep' : 'waste'}`);
  return parts.join(', ');
}

export function drawRack(root, r, prevKeys, animate) {
  const unit = r.unit;
  root.replaceChildren();
  const defs = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
  const pat = el('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, el('defs', {}, defs));
  el('rect', { width: 6, height: 6, style: 'fill: var(--pine)' }, pat);
  el('line', { x1: 0, y1: 0, x2: 0, y2: 6, style: 'stroke: var(--hatch); stroke-width: 1.6' }, pat);
  root.append(defs);

  const countW = root.clientWidth < 600 ? 52 : 76;
  const avail = Math.max(120, root.clientWidth - countW);
  const maxLen = Math.max(...r.groups.map((g) => g.board.len));
  const scale = avail / maxLen;

  const rulerRow = h('div', 'group');
  rulerRow.append(h('span'), drawRuler(maxLen, scale, unit));
  root.append(rulerRow);

  const keys = new Set();
  const entering = [];
  r.groups.slice(0, MAX_GROUPS).forEach((g, gi) => {
    const b = g.board, w = b.len * scale;
    keys.add(g.key);
    const row = h('div', 'group');
    const count = h('div', 'count');
    const x = h('small', null, '×');
    count.append(x, String(g.count));
    count.setAttribute('aria-hidden', 'true');
    const wrap = h('div');
    const svg = el('svg', { class: 'board', viewBox: `0 0 ${w.toFixed(1)} 48`, width: w.toFixed(1), height: 48, role: 'img' });
    const stockName = formatLength(b.len, unit, { stock: true });
    const label = `${g.count} × ${stockName} board${b.kind === 'shed' ? ' from the shed' : ''}: ${boardText(b, unit)}`;
    el('title', {}, svg).textContent = label;
    el('rect', { class: 'face', x: 0, y: 0, width: w, height: 48, rx: 2 }, svg);
    grain(svg, w, gi + b.len);
    const trimW = r.trim * scale;
    if (trimW > 0) {
      el('rect', { class: 'trim', x: 0, y: 0, width: trimW, height: 48 }, svg);
      el('rect', { class: 'trim', x: w - trimW, y: 0, width: trimW, height: 48 }, svg);
    }
    const kerfW = Math.max(r.kerf * scale, 1.5);
    b.cuts.forEach((c, i) => {
      const x0 = c.at * scale, cw = c.len * scale;
      const g2 = el('g', {}, svg);
      el('title', {}, g2).textContent = `${c.label ? c.label + ', ' : ''}${formatLength(c.len, unit)}`;
      el('rect', { x: x0, y: 0, width: cw, height: 48, fill: 'transparent' }, g2);
      fitText(g2, x0, cw, [c.label, formatLength(c.len, unit, { bare: true })]);
      const end = c.at + c.len;
      const last = i === b.cuts.length - 1;
      if (!last || b.len - r.trim - end > 0) el('rect', { class: 'cut', x: end * scale, y: 0, width: Math.min(kerfW, w - end * scale), height: 48 }, svg);
    });
    if (b.offcut > 0) {
      const ox = b.offcutAt * scale, ow = b.offcut * scale;
      if (b.keep) {
        el('rect', { class: 'keep', x: ox + 2, y: 2, width: Math.max(ow - 4, 0), height: 44, rx: 1 }, svg);
        fitText(svg, ox, ow, ['keep', formatLength(b.offcut, unit, { bare: true })]);
      } else {
        el('rect', { class: 'waste', x: ox, y: 0, width: ow, height: 48 }, svg);
      }
    }
    el('rect', { class: 'outline', x: 0.5, y: 0.5, width: Math.max(w - 1, 0), height: 47, rx: 2 }, svg);
    svg.setAttribute('aria-label', label);
    const cap = h('p', 'cap');
    const capB = h('b', null, stockName);
    const src = b.kind === 'shed' ? ' from the shed' : r.costMode === 'money' ? `, ${formatMoney(b.cost, r.cur)} each` : '';
    const off = b.offcut > 0 ? (b.keep ? `. Offcut of ${formatLength(b.offcut, unit)} to keep.` : `. ${formatLength(b.offcut, unit)} of waste.`) : '. No offcut.';
    cap.append(capB, `${src}${off}`);
    wrap.append(svg, cap);
    row.append(count, wrap);
    root.append(row);
    if (animate && !prevKeys.has(g.key)) entering.push(row);
  });
  if (r.groups.length > MAX_GROUPS) {
    root.append(h('p', 'more', `And ${r.groups.length - MAX_GROUPS} more board patterns. Every board is in the table below.`));
  }
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    entering.slice(0, 8).forEach((row, i) => row.animate(
      [{ opacity: 0, transform: 'translateX(-12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, delay: i * 25, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  }
  return keys;
}
