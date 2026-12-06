import { solveHouse, roundCents, envyMatrix, envyStats, normaliseBids, maximinPrices } from './solve.js';
import { maxWelfare } from './hungarian.js';
import { walk, key, owner, vertexPrices, forcedLabel, freeRooms, proposal, simulatedAnswer, brokenAssumptions } from './harmony.js';
import { encodeState, decodeState } from './share.js';
import { floorPlan } from './plan.js';

const PC = (i) => `var(--p${i % 8})`;
const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
function S(tag, attrs = {}, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  return e;
}

const DEMO = () => ({
  sym: '$', rent: 3000, nonneg: true,
  rooms: [{ name: 'Bay window', area: 16 }, { name: 'Ensuite', area: 14 }, { name: 'Garden room', area: 12 }, { name: 'Box room', area: 8 }],
  people: [{ name: 'Ana' }, { name: 'Ben' }, { name: 'Cleo' }, { name: 'Dev' }],
  bids: [[900, 1000, 700, 400], [1100, 800, 750, 350], [800, 1150, 650, 400], [850, 850, 900, 400]],
});
const DEMO3 = () => ({
  sym: '$', rent: 2100, nonneg: true,
  rooms: [{ name: 'Attic', area: 15 }, { name: 'Front', area: 13 }, { name: 'Back', area: 10 }],
  people: [{ name: 'Ana' }, { name: 'Ben' }, { name: 'Cleo' }],
  bids: [[900, 750, 450], [700, 900, 500], [800, 600, 700]],
});

let state = load() || DEMO();
const clone = (x) => JSON.parse(JSON.stringify(x));

function load() {
  const h = location.hash.slice(1);
  if (h.startsWith('h=')) { const s = decodeState(h.slice(2)); if (s) return s; }
  try { const s = decodeState(localStorage.getItem('billet') || ''); if (s) return s; } catch {}
  return null;
}
function save() {
  const enc = encodeState(state);
  try { localStorage.setItem('billet', enc); } catch {}
  history.replaceState(null, '', '#h=' + enc);
}

const money = (x, dp = 2) => {
  const neg = x < -0.0049 ? '−' : '';
  return neg + state.sym + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
};
const money0 = (x) => money(Math.round(x), 0);
const signed0 = (x) => (Math.round(x) > 0 ? '+' : '') + money0(x);
const pname = (i) => state.people[i]?.name.trim() || `Person ${i + 1}`;
const rname = (r) => state.rooms[r]?.name.trim() || `Room ${r + 1}`;

let toastTimer;
function toast(msg, action) {
  const t = $('#toast'), b = $('#toast-act');
  $('#toast-msg').textContent = msg;
  b.textContent = action ? action.label : '';
  b.onclick = action ? () => { action.run(); t.classList.remove('on'); } : null;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), action ? 6000 : 1800);
}
function replaceHouse(next, msg) {
  const prev = clone(state);
  state = next;
  buildHouse(); resetHarmony(); update();
  toast(msg, { label: 'Undo', run: () => { state = prev; buildHouse(); resetHarmony(); update(); } });
}

// ---------- Split view: inputs ----------
function buildHouse() {
  $('#sym').value = state.sym;
  $('#rent').value = state.rent;
  $('#nonneg').checked = state.nonneg;
  const t = $('#rooms'); t.replaceChildren();
  t.append(el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Room'), el('th', { scope: 'col' }, 'Floor area, m²'))));
  t.append(el('tbody', {}, state.rooms.map((room, r) => el('tr', {},
    el('td', {}, el('input', { class: 'cell-in name', name: `room-${r}`, value: room.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': `Room ${r + 1} name`,
      oninput: (e) => { room.name = e.target.value; buildBidHeader(); update(); } })),
    el('td', {}, el('input', { class: 'cell-in area', name: `area-${r}`, type: 'number', min: 0, step: 0.5, inputmode: 'decimal', value: room.area || '', autocomplete: 'off', 'aria-label': `${rname(r)} floor area in square metres`,
      oninput: (e) => { room.area = +e.target.value || 0; update(); } }))))));
  buildBids();
}

function buildBidHeader() {
  document.querySelectorAll('#bids thead th[data-r]').forEach((th) => (th.textContent = rname(+th.dataset.r)));
}

function buildBids() {
  const t = $('#bids'); t.replaceChildren();
  t.append(el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Person'), state.rooms.map((_, r) => el('th', { scope: 'col', 'data-r': r }, rname(r))), el('th', { scope: 'col' }, 'Total'))));
  t.append(el('tbody', {}, state.people.map((p, i) => el('tr', { style: `--c:${PC(i)}` },
    el('th', { scope: 'row' }, el('span', { class: 'pname' }, el('span', { class: 'swatch', 'aria-hidden': 'true' }),
      el('input', { name: `person-${i}`, value: p.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': `Person ${i + 1} name`, oninput: (e) => { p.name = e.target.value; update(); } }))),
    state.rooms.map((_, r) => el('td', {}, el('input', { class: 'cell-in', name: `bid-${i}-${r}`, type: 'number', min: 0, step: 10, inputmode: 'decimal', autocomplete: 'off', value: state.bids[i][r],
      'aria-label': `What ${rname(r)} is worth to ${pname(i)}`,
      oninput: (e) => { state.bids[i][r] = +e.target.value || 0; update(); } }))),
    el('td', {}, el('span', { class: 'sum' }))))));
}

function refreshSums(res) {
  document.querySelectorAll('#bids tbody tr').forEach((tr, i) => {
    const s = state.bids[i].reduce((a, b) => a + (+b || 0), 0);
    const ok = Math.abs(s - state.rent) < 0.005;
    const chip = tr.querySelector('.sum');
    chip.className = 'sum ' + (ok ? 'ok' : 'off');
    chip.textContent = ok ? money0(s) : `${money0(s)}, scaled`;
    [...tr.querySelectorAll('td')].slice(0, -1).forEach((td, r) => td.classList.toggle('gets', res.billet.assign[i] === r));
  });
}

// ---------- Split view: results ----------
let lastRes = null;
function update() {
  save();
  if (!(state.rent > 0)) { $('#title-block').replaceChildren(el('div', {}, el('dt', {}, 'Rent'), el('dd', {}, 'Enter the total rent to see a split'))); return; }
  const res = solveHouse(state);
  lastRes = res;
  refreshSums(res);
  renderPlan(res);
  renderTables(res);
  if (!$('#view-harmony').hidden) renderHarmony();
}

const shownPrice = new Map();
function tweenText(node, roomKey, target) {
  const from = shownPrice.has(roomKey) ? shownPrice.get(roomKey) : target;
  shownPrice.set(roomKey, target);
  if (reduceMotion.matches || Math.abs(from - target) < 0.005) { node.textContent = money(target); return; }
  const t0 = performance.now(), dur = 420;
  const step = (now) => {
    if (!node.isConnected) return;
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    node.textContent = money(from + (target - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderPlan(res) {
  const b = res.billet;
  const svg = $('#plan');
  [...svg.children].forEach((c) => { if (c.tagName !== 'title') c.remove(); });
  const n = state.rooms.length;
  const tenantOf = new Array(n);
  b.assign.forEach((r, i) => (tenantOf[r] = i));
  const narrow = (svg.clientWidth || 800) < 560;
  const W = narrow ? 420 : 800, H = narrow ? 620 : 500, pad = 10;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const rects = floorPlan(state.rooms.map((r) => Math.max(0.5, +r.area || 0) || 1), pad, pad, W - 2 * pad, H - 2 * pad);
  const defs = S('defs');
  state.people.forEach((_, i) => {
    const pat = S('pattern', { id: `hatch-${i}`, width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.append(S('rect', { width: 9, height: 9, style: `fill:color-mix(in srgb, ${PC(i)} 7%, transparent)` }));
    pat.append(S('line', { x1: 0, y1: 0, x2: 0, y2: 9, style: `stroke:${PC(i)};stroke-width:1.4;opacity:.38` }));
    defs.append(pat);
  });
  svg.append(defs);
  const outerEdge = (v, lo) => Math.abs(v - lo) < 0.5;
  rects.forEach((q, r) => {
    const i = tenantOf[r];
    const g = S('g');
    g.append(S('rect', { x: q.x, y: q.y, width: q.w, height: q.h, fill: `url(#hatch-${i})` }));
    if (b.envy[i].some((e, j) => j !== i && e > 0.005)) g.append(S('rect', { x: q.x + 6, y: q.y + 6, width: q.w - 12, height: q.h - 12, style: 'fill:none;stroke:var(--redline);stroke-width:2;stroke-dasharray:6 4' }));
    // A door on the first interior wall, drawn as a gap and a quarter swing.
    const D = Math.min(40, q.w / 3, q.h / 3), off = 14;
    const sides = [
      ['left', !outerEdge(q.x, pad)], ['top', !outerEdge(q.y, pad)],
      ['right', !outerEdge(q.x + q.w, W - pad)], ['bottom', !outerEdge(q.y + q.h, H - pad)],
    ].filter((s) => s[1]).map((s) => s[0]);
    const side = sides[0];
    if (side) {
      let gap, arc;
      if (side === 'left') { const y0 = q.y + q.h - off - D; gap = [q.x, y0, q.x, y0 + D]; arc = `M${q.x},${y0} L${q.x + D},${y0} A${D},${D} 0 0 1 ${q.x},${y0 + D}`; }
      if (side === 'top') { const x0 = q.x + q.w - off - D; gap = [x0, q.y, x0 + D, q.y]; arc = `M${x0},${q.y} L${x0},${q.y + D} A${D},${D} 0 0 0 ${x0 + D},${q.y}`; }
      if (side === 'right') { const y0 = q.y + off; gap = [q.x + q.w, y0, q.x + q.w, y0 + D]; arc = `M${q.x + q.w},${y0 + D} L${q.x + q.w - D},${y0 + D} A${D},${D} 0 0 1 ${q.x + q.w},${y0}`; }
      if (side === 'bottom') { const x0 = q.x + q.w - off - D; gap = [x0, q.y + q.h, x0 + D, q.y + q.h]; arc = `M${x0 + D},${q.y + q.h} L${x0 + D},${q.y + q.h - D} A${D},${D} 0 0 0 ${x0},${q.y + q.h}`; }
      g.dataset.gap = gap.join(',');
      g.append(S('path', { class: 'door', d: arc }));
    }
    // Fit the price to the room: wide-stretch digits run about 0.68 em each.
    const fs = Math.max(14, Math.min(40, q.h / 3.6, (q.w - 34) / (money(b.prices[r]).length * 0.68)));
    const tx = q.x + 18;
    let ty = q.y + 30;
    g.append(S('text', { class: 'room-name', x: tx, y: ty }, `${rname(r)}${state.rooms[r].area ? `, ${state.rooms[r].area} m²` : ''}`));
    ty += 26;
    g.append(S('rect', { x: tx, y: ty - 11, width: 11, height: 11, rx: 2, style: `fill:${PC(i)}` }));
    g.append(S('text', { class: 'tenant', x: tx + 17, y: ty }, pname(i)));
    ty += fs + 6;
    const price = S('text', { class: 'price fig', x: tx, y: ty, 'font-size': fs });
    tweenText(price, `${r}`, b.prices[r]);
    g.append(price);
    ty += 20;
    const line = `Worth ${money0(res.values[i][r])} to ${pname(i)}, ${money0(Math.abs(b.surplus[i]))} ${b.surplus[i] >= 0 ? 'more' : 'less'} than the price`;
    if (ty < q.y + q.h - 6 && line.length * 6.4 < q.w - 34) g.append(S('text', { class: 'surplus', x: tx, y: ty }, line));
    svg.append(g);
  });
  // Partitions, then gaps for doors, then the outer wall on top.
  const seen = new Set();
  rects.forEach((q) => {
    [[q.x, q.y, q.x + q.w, q.y], [q.x + q.w, q.y, q.x + q.w, q.y + q.h], [q.x, q.y + q.h, q.x + q.w, q.y + q.h], [q.x, q.y, q.x, q.y + q.h]].forEach((ln) => {
      const k = ln.map((v) => v.toFixed(1)).join();
      if (seen.has(k)) return; seen.add(k);
      svg.append(S('line', { class: 'part', x1: ln[0], y1: ln[1], x2: ln[2], y2: ln[3] }));
    });
  });
  svg.querySelectorAll('g[data-gap]').forEach((g) => {
    const [x1, y1, x2, y2] = g.dataset.gap.split(',').map(Number);
    svg.append(S('line', { class: 'gap', x1, y1, x2, y2 }));
  });
  svg.append(S('rect', { class: 'wall', x: pad, y: pad, width: W - 2 * pad, height: H - 2 * pad }));

  const worstI = b.surplus.indexOf(Math.min(...b.surplus));
  const rule = res.nonnegFailed ? 'Envy-free, one room pays its tenant' : b.prices.some((p) => p < 0) ? 'Envy-free, with a negative price' : 'Envy-free, best for the worst-off';
  $('#title-block').replaceChildren(
    el('div', {}, el('dt', {}, 'Rent'), el('dd', { class: 'fig' }, money(res.rent))),
    el('div', {}, el('dt', {}, 'Worst-off'), el('dd', { class: 'fig' }, `${pname(worstI)}, ${signed0(b.surplus[worstI])}`)),
    el('div', { class: b.envious ? 'bad' : '' }, el('dt', {}, 'Would swap'), el('dd', {}, b.envious ? `${b.envious} of ${n}` : 'Nobody')),
    el('div', {}, el('dt', {}, 'Rule'), el('dd', { style: 'font-size:14px;font-weight:600' }, rule)));

  const bits = [`Rooms go where they’re worth the most in total: ${money0(b.welfare)} of value for ${money0(res.rent)} of rent. Then the prices lift the worst-off person, ${pname(worstI)}, as high as they can go without anyone wanting to swap.`];
  if (res.nonnegFailed) bits.push('No envy-free split exists here without a negative price, so one room pays its tenant.');
  else if (b.prices.some((p) => p < 0)) bits.push('One room has a negative price, so its tenant is paid to take it. Tick “No negative prices” to forbid that.');
  $('#note').textContent = bits.join(' ');
}

function renderTables(res) {
  const b = res.billet;
  const et = $('#envy'); et.replaceChildren();
  et.append(el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Would take'), state.people.map((_, j) => el('th', { scope: 'col' }, rname(b.assign[j]))))));
  et.append(el('tbody', {}, state.people.map((_, i) => el('tr', { style: `--c:${PC(i)}` },
    el('th', { scope: 'row' }, el('span', { class: 'pname' }, el('span', { class: 'swatch', 'aria-hidden': 'true' }), pname(i))),
    state.people.map((_, j) => {
      if (i === j) return el('td', { class: 'cell self', 'aria-label': 'Their own room' }, '—');
      const e = b.envy[i][j];
      const cls = e > 0.005 ? 'pos' : Math.abs(e) <= 0.005 ? 'zero' : 'neg';
      return el('td', { class: `cell ${cls} fig`, title: `${pname(i)} taking ${rname(b.assign[j])} at ${money(b.prices[b.assign[j]])}` },
        cls === 'zero' ? '±0' : signed0(e));
    })))));

  const ct = $('#compare'); ct.replaceChildren();
  ct.append(el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Rule'), el('th', { scope: 'col' }, 'Would swap'), el('th', { scope: 'col' }, 'Worst envy'), el('th', { scope: 'col' }, 'Worst-off is'))));
  const row = (label, d, me) => d && el('tr', { class: me ? 'me' : '' }, el('th', { scope: 'row' }, label),
    el('td', { class: d.envious ? 'bad' : '' }, d.envious ? `${d.envious} of ${state.people.length}` : 'Nobody'),
    el('td', { class: `fig ${d.worst > 0.005 ? 'bad' : ''}` }, d.worst > 0.005 ? money0(d.worst) : 'None'),
    el('td', { class: 'fig' }, signed0(d.minSurplus)));
  ct.append(el('tbody', {}, row('Billet', b, true), row('Equal split', res.equal), row('By floor area', res.byArea)));
}

let wasNarrow = null;
addEventListener('resize', () => { const n = $('#plan').clientWidth < 560; if (n !== wasNarrow && lastRes) { wasNarrow = n; renderPlan(lastRes); } });

// ---------- Harmony ----------
const H = { N: 6, labels: new Map(), simulate: false, stage: 'pass', timer: null, lastAsked: null };
const PT = { A: [64, 468], B: [536, 468], C: [300, 64] };
const pos = (i, j, N) => {
  const k = N - i - j;
  return [(i * PT.A[0] + j * PT.B[0] + k * PT.C[0]) / N, (i * PT.A[1] + j * PT.B[1] + k * PT.C[1]) / N];
};
const hLabel = (v) => {
  const f = forcedLabel(v[0], v[1], H.N);
  if (f !== null) return f;
  const k = key(...v);
  return H.labels.has(k) ? H.labels.get(k) : undefined;
};
// Rooms are told apart by shape, people by ring colour, so neither relies on colour alone.
function glyph(r, x, y, s, cls = 'glyph') {
  if (r === 0) return S('rect', { class: cls, x: x - s * 0.8, y: y - s * 0.8, width: s * 1.6, height: s * 1.6 });
  if (r === 1) return S('circle', { class: cls, cx: x, cy: y, r: s * 0.9 });
  return S('path', { class: cls, d: `M${x},${y - s} L${x + s * 1.05},${y + s * 0.8} L${x - s * 1.05},${y + s * 0.8} Z` });
}
const glyphIcon = (r) => { const svg = S('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }); svg.append(glyph(r, 8, 8.5, 6, '')); return svg; };

function renderHarmony() {
  const setup = $('#h-setup'); setup.replaceChildren();
  const panel = $('#h-panel');
  const svg = $('#tri'); svg.replaceChildren();
  if (state.rooms.length !== 3) {
    $('#legend').replaceChildren();
    panel.replaceChildren(el('p', {}, `Harmony mode is for three people and three rooms. This house has ${state.rooms.length}.`),
      el('button', { class: 'btn primary', onclick: () => replaceHouse(DEMO3(), 'Loaded a three-room house') }, 'Load a three-room house'));
    return;
  }
  setup.append(el('p', { class: 'stat' }, `${pname(0)}, ${pname(1)} and ${pname(2)} share ${money0(state.rent)} for ${rname(0)}, ${rname(1)} and ${rname(2)}.`));
  const w = walk(H.N, H.labels);
  drawTriangle(svg, w);
  clearTimeout(H.timer);
  if (H.simulate && w.ask) {
    H.timer = setTimeout(() => {
      const [i, j] = w.ask;
      const free = freeRooms(i, j, H.N);
      const values = normaliseBids(state.bids, state.rent);
      H.labels.set(key(i, j), simulatedAnswer(values, owner(i, j), vertexPrices(i, j, H.N, state.rent), free.length ? free : [0, 1, 2]));
      H.lastAsked = key(i, j);
      renderHarmony();
    }, reduceMotion.matches ? 0 : Math.max(40, 380 / Math.sqrt(H.N)));
  }
  renderPanel(panel, w);
}

function drawTriangle(svg, w) {
  const N = H.N;
  const pathSet = new Set(w.path || []);
  w.tris.forEach((t, ti) => svg.append(S('polygon', { class: 'cell' + (w.done === ti ? ' done' : pathSet.has(ti) ? ' path' : ''), points: t.map((v) => pos(v[0], v[1], N).join(',')).join(' ') })));
  svg.append(S('polygon', { class: 'outline', points: [PT.A, PT.B, PT.C].map((p) => p.join(',')).join(' ') }));
  const reveal = H.simulate || w.done !== undefined;
  const rad = Math.max(5, Math.min(12, 72 / N));
  for (let i = 0; i <= N; i++) for (let j = 0; i + j <= N; j++) {
    const [x, y] = pos(i, j, N);
    const l = hLabel([i, j]);
    const isAsk = w.ask && w.ask[0] === i && w.ask[1] === j;
    svg.append(S('circle', { class: 'ring' + (isAsk ? ' ask' : ''), cx: x, cy: y, r: rad, style: `stroke:${PC(owner(i, j))}` }));
    if (l === undefined) continue;
    const secret = !reveal && forcedLabel(i, j, N) === null;
    const g = secret ? S('circle', { class: 'glyph secret', cx: x, cy: y, r: rad * 0.45 }) : glyph(l, x, y, rad * 0.5);
    if (H.lastAsked === key(i, j) && !reduceMotion.matches) g.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    g.style.transformOrigin = `${x}px ${y}px`;
    svg.append(g);
  }
  const corner = (p, r, anchor, dy) => {
    svg.append(S('text', { x: p[0], y: p[1] + dy, 'text-anchor': anchor, class: 'corner-label' }, `${rname(r)} costs it all`));
    svg.append(S('text', { x: p[0], y: p[1] + dy + 16, 'text-anchor': anchor, class: 'sub' }, `${money0(state.rent)}, the others free`));
  };
  corner(PT.A, 0, 'start', 34);
  corner(PT.B, 1, 'end', 34);
  corner(PT.C, 2, 'middle', -30);
  $('#legend').replaceChildren(
    ...[0, 1, 2].map((r) => el('span', {}, glyphIcon(r), `Picked ${rname(r)}`)),
    ...[0, 1, 2].map((p) => el('span', {}, el('span', { class: 'ringkey', style: `--c:${PC(p)}` }), `${pname(p)}’s question`)));
}

function renderPanel(panel, w) {
  const asked = H.labels.size;
  const total = ((H.N + 1) * (H.N + 2)) / 2;
  panel.replaceChildren();
  if (w.failed) { panel.append(el('p', {}, 'No cell was found. Try another fineness.')); return; }
  if (w.ask) {
    const [i, j] = w.ask;
    const o = owner(i, j);
    const prices = roundCents(vertexPrices(i, j, H.N, state.rent), state.rent);
    const free = freeRooms(i, j, H.N);
    const progress = el('p', { class: 'stat' }, `${asked} question${asked === 1 ? '' : 's'} so far, out of ${total} points in the triangle.`);
    if (H.simulate) {
      panel.append(el('p', { class: 'ask-who' }, 'Answering for'), el('p', { class: 'ask-name', style: `--c:${PC(o)}` }, pname(o)), progress);
      return;
    }
    if (H.stage === 'pass') {
      panel.append(el('p', { class: 'ask-who' }, 'Pass the phone to'), el('p', { class: 'ask-name', style: `--c:${PC(o)}` }, pname(o)),
        el('button', { class: 'btn primary', onclick: () => { H.stage = 'choose'; renderHarmony(); $('#h-panel .choice:not([disabled])')?.focus(); } }, `I’m ${pname(o)}, show me the prices`),
        el('p', { class: 'stat' }, `${asked} question${asked === 1 ? '' : 's'} so far. Other people’s answers stay hidden until the end.`));
      return;
    }
    panel.append(el('p', { class: 'ask-who' }, `${pname(o)}, at these prices, which room would you take?`),
      el('div', { class: 'choices' }, [0, 1, 2].map((r) => el('button', {
        class: 'choice', disabled: free.length && !free.includes(r) ? '' : false,
        onclick: () => { H.labels.set(key(i, j), r); H.lastAsked = key(i, j); H.stage = 'pass'; renderHarmony(); },
      }, glyphIcon(r), el('span', {}, `Take ${rname(r)}`), el('span', { class: 'p fig' }, money(prices[r]))))),
      ...(free.length > 1 ? [el('p', { class: 'stat' }, 'Two rooms are free here, so pick one of those.')] : []));
    return;
  }
  const tri = w.tris[w.done];
  const prop = proposal(H.N, state.rent, tri, hLabel);
  const prices = roundCents(prop.prices, state.rent);
  panel.append(el('div', { class: 'sec-h' }, el('h2', {}, 'Harmony found a split'), el('span', { class: 'stat' }, `${asked} questions`)));
  panel.append(el('div', { class: 'result-list' }, [0, 1, 2].map((p) => el('div', {},
    el('span', {}, el('span', { class: 'swatch', style: `--c:${PC(p)};margin-right:8px`, 'aria-hidden': 'true' }), pname(p), el('span', {}, ` takes ${rname(prop.roomOf[p])}`)),
    el('b', { class: 'fig' }, money(prices[prop.roomOf[p]]))))));
  panel.append(el('p', { class: 'stat' }, `Each person picked a different room at prices within ${money0(state.rent / H.N)} of these. A finer triangle narrows that.`));
  const values = normaliseBids(state.bids, state.rent);
  const st = envyStats(envyMatrix(values, prop.roomOf, prices), 0.005);
  if (!H.simulate) return;
  const broken = brokenAssumptions(H.N, state.rent, values, tri);
  if (broken.length) {
    const b = broken[0];
    panel.append(el('p', { class: 'callout warn' }, `This cell leans on the free-room rule, and ${pname(b.person)}’s bids break it: offered ${rname(b.forced)} for free, they’d rather pay for ${rname(b.honest)}. Su’s method assumes nobody does that, so use the Split tab for this house.`));
  } else {
    panel.append(el('p', { class: 'callout' + (st.envious ? ' warn' : '') }, st.envious ? `Against the bids, the worst envy is ${money0(st.worst)}, within one step of the triangle. Make it twice as fine to shrink it.` : 'Against the bids, nobody would swap.'));
  }
  const a = maxWelfare(values);
  const lp = maximinPrices(values, a, state.rent, { nonneg: true }) || maximinPrices(values, a, state.rent);
  if (lp) {
    const lpP = roundCents(lp.prices, state.rent);
    panel.append(el('p', { class: 'stat' }, `For comparison, the Split tab gives ${[0, 1, 2].map((p) => `${pname(p)} ${rname(a[p])} for ${money(lpP[a[p]])}`).join(', ')}.`));
  }
}

function resetHarmony() { clearTimeout(H.timer); H.labels = new Map(); H.stage = 'pass'; H.lastAsked = null; }
function setMesh(n) { H.N = n; $('#mesh').value = n; $('#meshOut').textContent = n; resetHarmony(); renderHarmony(); }

// ---------- Wiring ----------
const tabs = [...document.querySelectorAll('[role=tab]')];
function setView(v, focus) {
  tabs.forEach((b) => { const on = b.dataset.view === v; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  for (const s of ['split', 'harmony', 'how']) $('#view-' + s).hidden = s !== v;
  if (v === 'harmony') renderHarmony(); else clearTimeout(H.timer);
}
tabs.forEach((b, k) => {
  b.addEventListener('click', () => setView(b.dataset.view));
  b.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); setView(tabs[(k + d + tabs.length) % tabs.length].dataset.view, true); }
    if (e.key === 'Home') { e.preventDefault(); setView(tabs[0].dataset.view, true); }
    if (e.key === 'End') { e.preventDefault(); setView(tabs[tabs.length - 1].dataset.view, true); }
  });
});

$('#sym').addEventListener('input', (e) => { state.sym = e.target.value; update(); });
$('#rent').addEventListener('input', (e) => { state.rent = Math.max(0, +e.target.value || 0); update(); });
$('#nonneg').addEventListener('change', (e) => { state.nonneg = e.target.checked; update(); });
$('#demo').addEventListener('click', () => replaceHouse(DEMO(), 'Loaded the demo house'));
$('#add').addEventListener('click', () => {
  const n = state.rooms.length;
  if (n >= 8) return toast('Billet handles up to eight rooms');
  const next = clone(state);
  next.rooms.push({ name: `Room ${n + 1}`, area: 10 });
  next.people.push({ name: `Person ${n + 1}` });
  next.bids = next.bids.map((row) => [...row.map((x) => (x * n) / (n + 1)), next.rent / (n + 1)].map((x) => Math.round(x)));
  next.bids.push(new Array(n + 1).fill(Math.round(next.rent / (n + 1))));
  replaceHouse(next, `Added ${next.rooms[n].name} and ${next.people[n].name}`);
});
$('#remove').addEventListener('click', () => {
  if (state.rooms.length <= 2) return toast('A split needs at least two rooms');
  const next = clone(state);
  const gone = next.rooms.pop(); const who = next.people.pop(); next.bids.pop();
  next.bids = next.bids.map((row) => row.slice(0, -1));
  replaceHouse(next, `Removed ${gone.name || 'the last room'} and ${who.name || 'the last person'}`);
});
$('#scaleAll').addEventListener('click', () => {
  const nb = normaliseBids(state.bids, state.rent).map((row) => roundCents(row, state.rent));
  replaceHouse({ ...clone(state), bids: nb }, 'Scaled every row to the rent');
});
$('#fromArea').addEventListener('click', () => {
  const areas = state.rooms.map((r) => +r.area || 0);
  const tot = areas.reduce((a, b) => a + b, 0);
  const row = roundCents(areas.map((a) => (tot ? a / tot : 1 / areas.length) * state.rent), state.rent);
  replaceHouse({ ...clone(state), bids: state.people.map(() => row.slice()) }, 'Reset every row to floor area');
});
$('#mesh').addEventListener('input', (e) => setMesh(+e.target.value));
$('#simulate').addEventListener('change', (e) => { H.simulate = e.target.checked; resetHarmony(); renderHarmony(); });
$('#restart').addEventListener('click', () => { resetHarmony(); renderHarmony(); });
$('#refine').addEventListener('click', () => setMesh(Math.min(16, H.N * 2)));
$('#share').addEventListener('click', async () => {
  save();
  try { await navigator.clipboard.writeText(location.href); toast('Copied the link'); } catch { toast('Copy the link from the address bar'); }
});
$('#summary').addEventListener('click', async () => {
  const b = (lastRes || solveHouse(state)).billet;
  const lines = [`Rent split for ${money(state.rent)}`, ...state.people.map((_, i) => `${pname(i)}: ${rname(b.assign[i])}, ${money(b.prices[b.assign[i]])}`),
    b.envious ? `${b.envious} would still swap.` : 'Envy-free: at these prices nobody would rather have someone else’s room.', location.href];
  try { await navigator.clipboard.writeText(lines.join('\n')); toast('Copied the summary'); } catch { toast('The browser blocked the clipboard'); }
});
const applyTheme = (t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
try { applyTheme(localStorage.getItem('billet-theme')); } catch {}
$('#theme').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme;
  const dark = cur ? cur === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const t = dark ? 'light' : 'dark';
  applyTheme(t);
  try { localStorage.setItem('billet-theme', t); } catch {}
});

const params = new URLSearchParams(location.search);
if (params.get('demo') === '3') state = DEMO3();
if (params.get('sim')) { H.simulate = true; $('#simulate').checked = true; }
if (params.get('n')) { H.N = +params.get('n'); $('#mesh').value = H.N; $('#meshOut').textContent = H.N; }
buildHouse();
update();
if (params.get('view')) setView(params.get('view'));
