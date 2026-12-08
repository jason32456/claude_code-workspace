import { MONTHS, MONTH_NAMES, dayOfYear, daylight, sunPosition, leafOn, growingMonths, formatSunTime } from './sun.js';
import { CELL, gridSize, rectCorners, shadowShapes, yearHours } from './shadow.js';
import { contours } from './contour.js';
import { PLANTS, suits, category } from './plants.js';
import { CITIES, EXAMPLES, newId, sanitize, encode, decode } from './scene.js';

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const svg = $('#plan');
const G = { map: $('#g-map'), contours: $('#g-contours'), fit: $('#g-fit'), shadows: $('#g-shadows'), objects: $('#g-objects'), draft: $('#g-draft'), chrome: $('#g-chrome') };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const snap = (v) => Math.round(v / 0.25) * 0.25;
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const fmtM = (v) => `${+fmt(v, 2)} m`;
const LEVELS = [2, 4, 6, 8, 10];

const state = {
  scene: null, sel: null, tool: 'select', view: 'season', months: null, shadows: false, time: 10,
  plant: '', probe: null, mask: null,
};

// ---------- colour ----------
const RAMP = [[0, '#2E5A4C'], [3, '#6F9369'], [6, '#C9CF8A'], [9, '#F6DA78'], [12, '#F4B33D']];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RAMP_RGB = RAMP.map(([v, h]) => [v, hex(h)]);
function ramp(h) {
  if (h <= 0) return RAMP_RGB[0][1];
  for (let i = 1; i < RAMP_RGB.length; i++) {
    const [v1, c1] = RAMP_RGB[i], [v0, c0] = RAMP_RGB[i - 1];
    if (h <= v1) { const f = (h - v0) / (v1 - v0); return c0.map((c, k) => Math.round(c + (c1[k] - c) * f)); }
  }
  return RAMP_RGB[RAMP_RGB.length - 1][1];
}
const rgb = (c) => `rgb(${c.join(' ')})`;

// ---------- svg helpers ----------
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
const pts = (p) => p.map(([x, y]) => `${fmt(x, 3)},${fmt(y, 3)}`).join(' ');
const unit = () => Math.max(state.scene.site.w, state.scene.site.d) / 12;

function toPlan(ev) {
  const p = svg.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse());
  return [q.x, q.y];
}

// ---------- persistence and history ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: the URL still holds the plan */ } },
};
const past = [], future = [];
const snapshot = () => JSON.stringify(state.scene);
let lastSaved = null;

function commit() {
  const now = snapshot();
  if (now === lastSaved) return;
  if (lastSaved) past.push(lastSaved);
  if (past.length > 100) past.shift();
  future.length = 0;
  lastSaved = now;
  persist();
  syncUndo();
}
function persist() {
  const code = encode(state.scene);
  history.replaceState(null, '', `#s=${code}`);
  store.set('adret-scene', code);
}
function restore(json) {
  state.scene = JSON.parse(json);
  lastSaved = json;
  if (state.sel && !state.scene.objects.some((o) => o.id === state.sel)) state.sel = null;
  persist();
  syncSite(); renderAll(); compute(); syncUndo();
}
function undo() { if (!past.length) return; future.push(lastSaved); restore(past.pop()); announce('Undone'); }
function redo() { if (!future.length) return; past.push(lastSaved); restore(future.pop()); announce('Redone'); }
function syncUndo() { $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; }

function load(scene, resetHistory = true) {
  state.scene = sanitize(scene);
  state.sel = null; state.probe = null;
  if (resetHistory) { past.length = 0; future.length = 0; lastSaved = null; }
  commit();
  syncSite(); renderAll(); compute();
}

// ---------- compute ----------
let worker = null, jobId = 0, timer = 0;
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { if (e.data.id === jobId) { state.months = e.data.months; onResult(); } };
  worker.onerror = () => { worker = null; compute(); };
} catch { worker = null; }

function compute() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    jobId++;
    const scene = JSON.parse(snapshot());
    if (worker) worker.postMessage({ id: jobId, scene });
    else { state.months = yearHours(scene); onResult(); }
  }, 70);
}

function buildMask() {
  const { nx, ny } = gridSize(state.scene.site);
  const mask = new Uint8Array(nx * ny);
  for (const o of state.scene.objects) {
    if (o.kind !== 'building') continue;
    for (const c of cellsIn(rectCorners(o))) mask[c] = 1;
  }
  return mask;
}
function cellsIn(poly) {
  const { nx, ny } = gridSize(state.scene.site);
  const out = [];
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const i0 = Math.max(0, Math.floor(Math.min(...xs) / CELL)), i1 = Math.min(nx - 1, Math.ceil(Math.max(...xs) / CELL));
  const j0 = Math.max(0, Math.floor(Math.min(...ys) / CELL)), j1 = Math.min(ny - 1, Math.ceil(Math.max(...ys) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inPoly(poly, (i + 0.5) * CELL, (j + 0.5) * CELL)) out.push(j * nx + i);
  return out;
}
function inPoly(p, x, y) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function average(list) {
  const out = new Float32Array(state.months[0].length);
  for (const m of list) { const a = state.months[m]; for (let i = 0; i < out.length; i++) out[i] += a[i] / list.length; }
  return out;
}
const seasonHours = () => average(growingMonths(state.scene.site.lat));
function viewHours() {
  if (!state.months) return null;
  if (state.view === 'season') return seasonHours();
  if (state.view === 'year') return average([...Array(12).keys()]);
  return state.months[+state.view.slice(1)];
}
function viewName() {
  if (state.view === 'season') return 'the growing season';
  if (state.view === 'year') return 'the whole year';
  return MONTH_NAMES[+state.view.slice(1)];
}

function onResult() {
  if (state.months[0].length !== gridSize(state.scene.site).nx * gridSize(state.scene.site).ny) return compute();
  state.mask = buildMask();
  renderMap(); renderBeds(); renderSpot(); renderFit(); renderStatus();
}

// ---------- render: plan ----------
function setViewBox() {
  const { w, d } = state.scene.site, k = unit(), m = 1.5 * k, top = 1.9 * k;
  svg.setAttribute('viewBox', `${-m} ${-top} ${w + 2 * m} ${d + m + top}`);
  svg.style.aspectRatio = `${w + 2 * m} / ${d + m + top}`;
  svg.style.setProperty('--u', k);
}

function renderMap() {
  const hours = viewHours();
  if (!hours) return;
  const { nx, ny } = gridSize(state.scene.site);
  const cv = document.createElement('canvas');
  cv.width = nx; cv.height = ny;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(nx, ny);
  for (let c = 0; c < hours.length; c++) {
    const [r, g, b] = ramp(hours[c]);
    img.data.set([r, g, b, state.mask[c] ? 0 : 255], c * 4);
  }
  ctx.putImageData(img, 0, 0);
  const { w, d } = state.scene.site;
  const old = [...G.map.children];
  const im = el('image', { href: cv.toDataURL(), x: 0, y: 0, width: w, height: d, preserveAspectRatio: 'none', class: 'heat' }, G.map);
  if (!reduceMotion.matches && old.length) {
    im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => old.forEach((o) => o.remove()), () => {});
  } else old.forEach((o) => o.remove());

  G.contours.replaceChildren();
  const vals = Float32Array.from(hours, (v, i) => (state.mask[i] ? NaN : v));
  const k = unit();
  const avoid = state.scene.objects.map((o) => (o.kind === 'wall' ? [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2] : [o.x, o.y]));
  const placed = [];
  const clear = ([x, y]) => avoid.every(([ax, ay]) => Math.hypot(ax - x, ay - y) > 1.6 * k) && placed.every(([ax, ay]) => Math.hypot(ax - x, ay - y) > 1.4 * k)
    && x > 0.8 * k && x < state.scene.site.w - 0.8 * k && y > 0.3 * k && y < state.scene.site.d - 0.3 * k;
  for (const level of LEVELS) {
    for (const line of contours(vals, nx, ny, level, CELL)) {
      if (line.some((p) => !Number.isFinite(p[0] + p[1]))) continue;
      el('polyline', { points: pts(line), class: 'contour' }, G.contours);
      let len = 0;
      for (let i = 1; i < line.length; i++) len += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (len < 2.2 * k) continue;
      const spot = [0.5, 0.3, 0.7, 0.15, 0.85].map((f) => line[Math.floor(line.length * f)]).find(clear);
      if (!spot) continue;
      placed.push(spot);
      const [x, y] = spot;
      const t = el('text', { x: fmt(x, 3), y: fmt(y, 3), class: 'clabel', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, G.contours);
      t.textContent = `${level} h`;
    }
  }
}

function scallop(o) {
  const n = Math.max(9, Math.round(o.r * 4.5)), path = [];
  if (o.leaf === 'evergreen') {
    for (let i = 0; i <= 2 * n; i++) {
      const a = (i / (2 * n)) * Math.PI * 2, rr = i % 2 ? o.r * 0.82 : o.r;
      path.push(`${i ? 'L' : 'M'}${fmt(o.x + Math.cos(a) * rr, 3)} ${fmt(o.y + Math.sin(a) * rr, 3)}`);
    }
    return path.join('') + 'Z';
  }
  const lobe = o.r * Math.sin(Math.PI / n) * 1.05;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = o.x + Math.cos(a) * (o.r - lobe * 0.6), y = o.y + Math.sin(a) * (o.r - lobe * 0.6);
    path.push(i ? `A${fmt(lobe, 3)} ${fmt(lobe, 3)} 0 0 1 ${fmt(x, 3)} ${fmt(y, 3)}` : `M${fmt(x, 3)} ${fmt(y, 3)}`);
  }
  return path.join('') + 'Z';
}

function label(text, x, y, cls, parent, turn = 0) {
  const lines = text.split('\n');
  const t = el('text', { x: fmt(x, 3), y: fmt(y, 3), class: cls, 'text-anchor': 'middle', transform: turn ? `rotate(${fmt(turn, 1)} ${fmt(x, 3)} ${fmt(y, 3)})` : null }, parent);
  lines.forEach((ln, i) => { const s = el('tspan', { x: fmt(x, 3), dy: i ? '1.1em' : `${-(lines.length - 1) * 0.55 + 0.35}em` }, t); s.textContent = ln; });
  return t;
}

// Long thin things get their label along their length, as on a drawn plan.
const labelTurn = (o) => (o.d > o.w * 1.6 ? (o.rot || 0) - 90 : o.rot || 0);

function renderObjects() {
  G.objects.replaceChildren();
  const order = { bed: 0, wall: 1, building: 2, tree: 3 };
  const objs = [...state.scene.objects].sort((a, b) => order[a.kind] - order[b.kind]);
  for (const o of objs) {
    const g = el('g', { 'data-id': o.id, class: `obj ${o.kind}${o.id === state.sel ? ' sel' : ''}` }, G.objects);
    if (o.kind === 'building') {
      const c = rectCorners(o);
      el('polygon', { points: pts(c), class: 'body' }, g);
      label(`${o.name || 'Building'}\n${fmtM(o.h)}`, o.x, o.y, 'hand', g, labelTurn(o));
    } else if (o.kind === 'bed') {
      el('polygon', { points: pts(rectCorners(o)), class: 'body' }, g);
      label(o.name || 'Bed', o.x, o.y, 'hand bedname', g, labelTurn(o));
    } else if (o.kind === 'wall') {
      el('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, class: 'hit' }, g);
      el('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, class: 'body' }, g);
      if (o.id === state.sel) label(`${o.name || 'Wall'} ${fmtM(o.h)}`, (o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2 - 0.45 * unit(), 'hand small', g);
    } else if (o.kind === 'tree') {
      el('path', { d: scallop(o), class: 'body' }, g);
      el('circle', { cx: o.x, cy: o.y, r: Math.min(0.15, o.r / 4), class: 'trunk' }, g);
      label(`${o.name || 'Tree'}\n${fmtM(o.top)}`, o.x, o.y + o.r * 0.42, 'hand', g);
    }
  }
}

function renderChrome() {
  G.chrome.replaceChildren();
  const { w, d, north } = state.scene.site, k = unit();
  el('rect', { x: 0, y: 0, width: w, height: d, class: 'plot' }, G.chrome);
  // north arrow in the top-right margin
  const ax = w + 0.7 * k, ay = -0.95 * k, r = 0.42 * k;
  const g = el('g', { transform: `translate(${fmt(ax, 3)} ${fmt(ay, 3)}) rotate(${-north})`, class: 'north' }, G.chrome);
  el('circle', { r, class: 'ring' }, g);
  el('path', { d: `M0 ${-r * 0.9} L${r * 0.32} ${r * 0.5} L0 ${r * 0.25} L${-r * 0.32} ${r * 0.5}Z`, class: 'needle' }, g);
  const n = el('text', { x: fmt(ax, 3), y: fmt(ay - r * 1.3, 3), class: 'hand', 'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(${-north} ${fmt(ax, 3)} ${fmt(ay, 3)})` }, G.chrome);
  n.textContent = 'N';
  // scale bar
  const len = [1, 2, 5, 10][[1, 2, 5, 10].findIndex((v) => v >= w / 5)] || 10;
  const sy = d + 0.75 * k;
  el('rect', { x: 0, y: sy - 0.08 * k, width: len / 2, height: 0.16 * k, class: 'bar-a' }, G.chrome);
  el('rect', { x: len / 2, y: sy - 0.08 * k, width: len / 2, height: 0.16 * k, class: 'bar-b' }, G.chrome);
  const t = el('text', { x: len + 0.25 * k, y: sy, class: 'hand small', 'dominant-baseline': 'central' }, G.chrome);
  t.textContent = `${len} m`;
  const dim = el('text', { x: w, y: sy, class: 'hand small', 'text-anchor': 'end', 'dominant-baseline': 'central' }, G.chrome);
  dim.textContent = `${+fmt(w, 2)} × ${+fmt(d, 2)} m`;
  if (state.probe) {
    const [px, py] = state.probe, s = 0.3 * k;
    el('path', { d: `M${px - s} ${py}H${px + s}M${px} ${py - s}V${py + s}`, class: 'probe' }, G.chrome);
    el('circle', { cx: px, cy: py, r: s * 0.55, class: 'probe' }, G.chrome);
  }
}

// ---------- scrubber ----------
function scrubDay() {
  const lat = state.scene.site.lat;
  if (state.view.startsWith('m')) return +state.view.slice(1);
  return lat >= 0 ? 5 : 11;
}
function syncScrub() {
  const m = scrubDay(), day = daylight(state.scene.site.lat, dayOfYear(m));
  const range = $('#time');
  if (day.length === 0) {
    range.disabled = true;
    $('#time-out').textContent = '—';
    $('#scrub-note').textContent = `The sun does not rise on ${MONTHS[m]} 21 here.`;
    G.shadows.replaceChildren();
    return;
  }
  range.disabled = false;
  range.min = fmt(day.rise, 2); range.max = fmt(day.set, 2);
  state.time = Math.min(day.set, Math.max(day.rise, state.time));
  range.value = state.time;
  $('#time-out').textContent = formatSunTime(state.time);
  renderShadows();
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function renderShadows() {
  G.shadows.replaceChildren();
  const m = scrubDay(), { lat, north, w, d } = state.scene.site;
  const sun = sunPosition(lat, dayOfYear(m), state.time);
  const where = `${MONTHS[m]} 21, ${formatSunTime(state.time)} sun time: the sun is ${fmt(Math.max(0, sun.alt), 0)}° up in the ${COMPASS[Math.round(sun.az / 45) % 8]}.`;
  $('#scrub-note').textContent = state.shadows ? where : 'Sun time: noon is when the sun is highest, not the clock.';
  if (!state.shadows || sun.alt <= 0.3) return;
  const shapes = shadowShapes(state.scene.objects, sun, north, leafOn(lat, m));
  const clip = el('clipPath', { id: 'plot-clip' }, G.shadows);
  el('rect', { x: 0, y: 0, width: w, height: d }, clip);
  const g = el('g', { 'clip-path': 'url(#plot-clip)' }, G.shadows);
  for (const s of shapes) {
    const op = fmt(0.35 + 0.65 * s.block, 2);
    if (s.type === 'poly') el('polygon', { points: pts(s.pts), class: 'shadow', 'fill-opacity': op }, g);
    else el('ellipse', { cx: fmt(s.cx, 3), cy: fmt(s.cy, 3), rx: fmt(s.a, 3), ry: fmt(s.b, 3), transform: `rotate(${fmt(Math.atan2(s.dy, s.dx) * 180 / Math.PI, 2)} ${fmt(s.cx, 3)} ${fmt(s.cy, 3)})`, class: 'shadow', 'fill-opacity': op }, g);
  }
  // the sun, on a ring around the plot, in the direction the light comes from
  const k = unit(), b = (sun.az - north) * Math.PI / 180;
  const R = Math.hypot(w, d) / 2 + 0.2 * k, cx = w / 2, cy = d / 2;
  let sx = cx + Math.sin(b) * R, sy = cy - Math.cos(b) * R;
  const m2 = 1.1 * k;
  sx = Math.min(w + m2, Math.max(-m2, sx)); sy = Math.min(d + m2, Math.max(-m2, sy));
  const sg = el('g', { class: 'sun' }, G.shadows);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    el('line', { x1: sx + Math.cos(a) * 0.32 * k, y1: sy + Math.sin(a) * 0.32 * k, x2: sx + Math.cos(a) * 0.48 * k, y2: sy + Math.sin(a) * 0.48 * k }, sg);
  }
  el('circle', { cx: sx, cy: sy, r: 0.22 * k }, sg);
}

// ---------- fit overlay ----------
function renderFit() {
  G.fit.replaceChildren();
  const out = $('#fit-out');
  const p = PLANTS.find((x) => x.name === state.plant);
  if (!p || !state.months) { out.textContent = 'Outlines the ground that gets enough sun over the growing season.'; return; }
  const hours = seasonHours(), { nx, ny } = gridSize(state.scene.site);
  const cv = document.createElement('canvas');
  cv.width = nx; cv.height = ny;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(nx, ny);
  let good = 0, open = 0;
  const veil = getComputedStyle(document.documentElement).getPropertyValue('--vellum').trim() || '#E7ECEA';
  const [vr, vg, vb] = hex(veil);
  for (let c = 0; c < hours.length; c++) {
    if (state.mask[c]) continue;
    open++;
    if (suits(p, hours[c])) good++;
    else img.data.set([vr, vg, vb, 170], c * 4);
  }
  ctx.putImageData(img, 0, 0);
  const { w, d } = state.scene.site;
  el('image', { href: cv.toDataURL(), x: 0, y: 0, width: w, height: d, preserveAspectRatio: 'none', class: 'fitmask' }, G.fit);
  const vals = Float32Array.from(hours, (v, i) => (state.mask[i] ? NaN : v));
  for (const lv of [p.need, p.max].filter((v) => v > 0 && v !== undefined)) {
    for (const line of contours(vals, nx, ny, lv, CELL)) el('polyline', { points: pts(line), class: 'fitline' }, G.fit);
  }
  const area = good * CELL * CELL;
  const need = p.max !== undefined ? `${p.need ? `${p.need} to ` : 'at most '}${p.max} h` : `${p.need} h or more`;
  out.textContent = good
    ? `${p.name} want ${need} of direct sun. About ${fmt(area, 1)} m² of open ground gets that (${Math.round((100 * good) / Math.max(1, open))}%): it is outlined in purple, and the rest is faded.`
    : `${p.name} want ${need} of direct sun. Nowhere on this plot gets that over the growing season.`;
}

// ---------- report ----------
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };

function renderBeds() {
  const tb = $('#beds tbody');
  tb.replaceChildren();
  const beds = state.scene.objects.filter((o) => o.kind === 'bed');
  $('#beds-empty').hidden = beds.length > 0;
  $('#beds').hidden = beds.length === 0;
  if (!state.months) return;
  const hours = seasonHours();
  for (const b of beds) {
    const cells = cellsIn(rectCorners(b)).filter((c) => !state.mask[c]);
    const tr = document.createElement('tr');
    tr.dataset.id = b.id;
    const th = document.createElement('th');
    th.scope = 'row';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'linkish'; btn.textContent = b.name || 'Bed';
    btn.addEventListener('click', () => select(b.id));
    th.append(btn);
    tr.append(th);
    if (!cells.length) {
      const td = document.createElement('td'); td.colSpan = 3; td.textContent = 'Outside the plot or under a building.'; tr.append(td);
      tb.append(tr); continue;
    }
    const vals = cells.map((c) => hours[c]);
    const med = median(vals), lo = Math.min(...vals), hi = Math.max(...vals), cat = category(med);
    const td1 = document.createElement('td');
    td1.innerHTML = `<span class="num">${fmt(med)} h</span> <span class="range">${fmt(lo)}–${fmt(hi)}</span>`;
    const td2 = document.createElement('td');
    td2.innerHTML = `<span class="sw-chip" style="background:${rgb(ramp(med))}"></span>${cat.label}`;
    const td3 = document.createElement('td');
    const fits = PLANTS.filter((p) => suits(p, lo + (med - lo) * 0.5)).sort((a, b2) => b2.need - a.need);
    td3.textContent = fits.length ? fits.slice(0, 6).map((p) => p.name).join(', ') : 'Nothing on the list';
    td3.className = 'plants';
    tr.append(td1, td2, td3);
    tb.append(tr);
  }
}

function renderSpot() {
  const box = $('#spot');
  if (!state.probe || !state.months) return;
  const { nx, ny } = gridSize(state.scene.site);
  const [x, y] = state.probe;
  const i = Math.min(nx - 1, Math.max(0, Math.floor(x / CELL))), j = Math.min(ny - 1, Math.max(0, Math.floor(y / CELL)));
  const c = j * nx + i;
  const vals = state.months.map((m) => m[c]);
  const season = seasonHours()[c];
  const max = Math.max(12, ...vals);
  const W = 360, H = 110, bw = W / 12;
  const cur = state.view.startsWith('m') ? +state.view.slice(1) : -1;
  let bars = '';
  vals.forEach((v, m) => {
    const h = (v / max) * (H - 34);
    bars += `<rect x="${m * bw + 3}" y="${H - 16 - h}" width="${bw - 6}" height="${Math.max(0.5, h)}" fill="${rgb(ramp(v))}" class="${m === cur ? 'cur' : ''}"/>`
      + `<text x="${m * bw + bw / 2}" y="${H - 20 - h}" class="bv">${fmt(v)}</text>`
      + `<text x="${m * bw + bw / 2}" y="${H - 3}" class="bm${m === cur ? ' cur' : ''}">${MONTHS[m][0]}</text>`;
  });
  const cat = category(season);
  const inside = state.mask[c] ? ' This spot is inside a building.' : '';
  box.innerHTML = `<p class="spot-line">At ${fmtM(x)} across, ${fmtM(y)} down: <strong>${fmt(season)} h</strong> a day over the growing season, ${cat.label.toLowerCase()}. Best month ${MONTH_NAMES[vals.indexOf(Math.max(...vals))]}, ${fmt(Math.max(...vals))} h; worst ${fmt(Math.min(...vals))} h.${inside}</p>`
    + `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hours of direct sun at this spot on the 21st of each month: ${vals.map((v, m) => `${MONTHS[m]} ${fmt(v)}`).join(', ')}">${bars}</svg>`;
}

function renderStatus() {
  const hours = viewHours();
  if (!hours) return;
  let lo = Infinity, hi = -Infinity;
  hours.forEach((v, i) => { if (!state.mask[i]) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
  const lat = state.scene.site.lat;
  const len = state.view.startsWith('m') ? daylight(lat, dayOfYear(+state.view.slice(1))).length : null;
  $('#status').textContent = lo === Infinity
    ? 'Every square of the plot is under a building.'
    : `In ${viewName()} open ground gets ${fmt(lo)} to ${fmt(hi)} hours of direct sun a day${len !== null ? `; the day is ${fmt(len)} hours long` : ''}.`;
}

function renderAll() {
  setViewBox(); renderObjects(); renderChrome(); syncScrub(); renderInspector();
  if (state.months) { state.mask = buildMask(); }
}

// ---------- inspector ----------
const FIELDS = {
  building: [['name', 'Name', 'text'], ['w', 'Width', 'm', 0.25, 0.25, 40], ['d', 'Depth', 'm', 0.25, 0.25, 40], ['h', 'Height', 'm', 0.1, 0.1, 100], ['rot', 'Turned', '°', 5, -180, 180], ['x', 'Centre across', 'm', 0.25, -50, 80], ['y', 'Centre down', 'm', 0.25, -50, 80]],
  bed: [['name', 'Name', 'text'], ['w', 'Width', 'm', 0.25, 0.25, 40], ['d', 'Depth', 'm', 0.25, 0.25, 40], ['rot', 'Turned', '°', 5, -180, 180], ['x', 'Centre across', 'm', 0.25, -50, 80], ['y', 'Centre down', 'm', 0.25, -50, 80]],
  wall: [['name', 'Name', 'text'], ['h', 'Height', 'm', 0.1, 0.1, 50], ['x1', 'Start across', 'm', 0.25, -50, 80], ['y1', 'Start down', 'm', 0.25, -50, 80], ['x2', 'End across', 'm', 0.25, -50, 80], ['y2', 'End down', 'm', 0.25, -50, 80]],
  tree: [['name', 'Name', 'text'], ['leaf', 'Leaves', 'leaf'], ['r', 'Canopy radius', 'm', 0.25, 0.25, 20], ['base', 'Lowest branches', 'm', 0.1, 0, 60], ['top', 'Top', 'm', 0.1, 0.25, 80], ['density', 'Blocks in leaf', '%', 5, 5, 100], ['x', 'Trunk across', 'm', 0.25, -50, 80], ['y', 'Trunk down', 'm', 0.25, -50, 80]],
};
const KIND_NAME = { building: 'Building', bed: 'Bed', wall: 'Wall or fence', tree: 'Tree' };

function renderInspector() {
  const box = $('#insp-fields'), sec = $('#inspector');
  const o = state.scene.objects.find((x) => x.id === state.sel);
  sec.hidden = !o;
  if (!o) return;
  if (box.dataset.for === o.id && box.contains(document.activeElement)) { syncInspectorValues(o); return; }
  box.dataset.for = o.id;
  box.replaceChildren();
  $('#insp-h').textContent = `Selected: ${KIND_NAME[o.kind].toLowerCase()}`;
  const wrap = document.createElement('div');
  wrap.className = 'fields';
  for (const [key, lab, type, step, min, max] of FIELDS[o.kind]) {
    const l = document.createElement('label');
    l.className = 'f' + (type === 'text' || type === 'leaf' ? ' wide' : '');
    const s = document.createElement('span'); s.textContent = lab; l.append(s);
    let inp;
    if (type === 'leaf') {
      inp = document.createElement('select');
      inp.innerHTML = '<option value="deciduous">Deciduous: bare in winter</option><option value="evergreen">Evergreen</option>';
    } else {
      inp = document.createElement('input');
      inp.type = type === 'text' ? 'text' : 'number';
      if (type === 'text') { inp.maxLength = 40; inp.spellcheck = false; }
      else { inp.step = step; inp.min = min; inp.max = max; inp.inputMode = 'decimal'; }
    }
    inp.name = `obj-${key}`; inp.autocomplete = 'off'; inp.dataset.key = key;
    l.append(inp);
    if (type !== 'text' && type !== 'leaf') { const em = document.createElement('em'); em.textContent = type; l.append(em); }
    wrap.append(l);
    inp.addEventListener('input', () => {
      const ob = state.scene.objects.find((x) => x.id === state.sel);
      if (!ob) return;
      if (type === 'text') ob.name = inp.value;
      else if (type === 'leaf') ob.leaf = inp.value;
      else {
        const v = parseFloat(inp.value);
        if (!Number.isFinite(v)) return;
        ob[key] = Math.min(max, Math.max(min, key === 'density' ? v / 100 : v));
        if (ob.kind === 'tree' && ob.top <= ob.base) ob.top = ob.base + 0.25;
      }
      renderObjects(); renderChrome(); syncScrub(); compute();
      if (o.kind === 'wall') syncLen(ob);
    });
    inp.addEventListener('change', () => { syncInspectorValues(state.scene.objects.find((x) => x.id === state.sel)); commit(); });
  }
  box.append(wrap);
  if (o.kind === 'wall') { const p = document.createElement('p'); p.className = 'hint'; p.id = 'wall-len'; box.append(p); syncLen(o); }
  syncInspectorValues(o);
}
function syncLen(o) { const p = $('#wall-len'); if (p) p.textContent = `${fmtM(Math.hypot(o.x2 - o.x1, o.y2 - o.y1))} long.`; }
function syncInspectorValues(o) {
  if (!o) return;
  for (const inp of $('#insp-fields').querySelectorAll('[data-key]')) {
    if (inp === document.activeElement) continue;
    const k = inp.dataset.key, v = o[k];
    inp.value = k === 'density' ? Math.round(v * 100) : typeof v === 'number' ? +fmt(v, 2) : v ?? '';
  }
}

function select(id) {
  state.sel = id;
  renderObjects(); renderInspector();
  const o = state.scene.objects.find((x) => x.id === id);
  if (o) announce(`${o.name || KIND_NAME[o.kind]} selected`);
}
function removeSelected() {
  const o = state.scene.objects.find((x) => x.id === state.sel);
  if (!o) return;
  state.scene.objects = state.scene.objects.filter((x) => x.id !== state.sel);
  state.sel = null;
  commit(); renderAll(); compute();
  announce(`${o.name || KIND_NAME[o.kind]} deleted. Undo with Ctrl+Z.`);
}
let announceT = 0;
function announce(msg) {
  const s = $('#status');
  s.textContent = msg;
  clearTimeout(announceT);
  announceT = setTimeout(renderStatus, 2500);
}

// ---------- site ----------
function syncSite() {
  const s = state.scene.site;
  for (const [id, k] of [['#lat', 'lat'], ['#north', 'north'], ['#pw', 'w'], ['#pd', 'd']]) if (document.activeElement !== $(id)) $(id).value = +fmt(s[k], 2);
  const city = CITIES.find(([, l]) => Math.abs(l - s.lat) < 0.01);
  $('#city').value = city ? city[0] : '';
}
function bindSite() {
  const lim = { lat: [-89.9, 89.9], north: [-720, 720], w: [2, 30], d: [2, 30] };
  for (const [id, k] of [['#lat', 'lat'], ['#north', 'north'], ['#pw', 'w'], ['#pd', 'd']]) {
    const inp = $(id);
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (!Number.isFinite(v)) return;
      const val = Math.min(lim[k][1], Math.max(lim[k][0], v));
      state.scene.site[k] = k === 'north' ? ((val % 360) + 360) % 360 : val;
      state.probe = null;
      renderAll(); buildMonths(); compute();
    });
    inp.addEventListener('change', () => { syncSite(); commit(); });
  }
  for (const [name] of CITIES) $('#city').append(new Option(name, name));
  $('#city').addEventListener('change', () => {
    const c = CITIES.find(([n]) => n === $('#city').value);
    if (!c) return;
    state.scene.site.lat = c[1];
    syncSite(); renderAll(); buildMonths(); compute(); commit();
  });
}

// ---------- months ----------
function buildMonths() {
  const box = $('#months');
  const grow = growingMonths(state.scene.site.lat);
  const opts = [['season', `Growing season (${MONTHS[grow[0]]}–${MONTHS[grow[5]]})`], ...MONTHS.map((m, i) => [`m${i}`, m]), ['year', 'Whole year']];
  box.replaceChildren();
  for (const [v, t] of opts) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.view = v; b.textContent = t;
    if (v.startsWith('m')) b.setAttribute('aria-label', MONTH_NAMES[+v.slice(1)]);
    const on = v === state.view;
    b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1;
    box.append(b);
  }
}
function setView(v, focus) {
  state.view = v;
  for (const b of $('#months').children) { const on = b.dataset.view === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; if (on && focus) { b.focus(); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  renderMap(); renderSpot(); renderStatus(); syncScrub();
}
$('#months').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
$('#months').addEventListener('keydown', (e) => {
  const list = [...$('#months').children], i = list.findIndex((b) => b.dataset.view === state.view);
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  setView(list[(to + list.length) % list.length].dataset.view, true);
});

// ---------- tools and pointer ----------
const HINTS = {
  select: 'Drag a thing to move it. Click open ground to read that spot.',
  building: 'Drag out the footprint. Set its height under Selected.',
  wall: 'Drag from one end of the wall to the other.',
  tree: 'Press on the trunk and drag out to the edge of the canopy.',
  bed: 'Drag out the bed. Adret reports how much sun it gets.',
};
function setTool(t) {
  state.tool = t;
  for (const b of $('#tools').children) { const on = b.dataset.tool === t; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
  $('#tool-hint').textContent = HINTS[t];
  svg.dataset.tool = t;
}
$('#tools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
$('#tools').addEventListener('keydown', (e) => {
  const list = [...$('#tools').children], i = list.findIndex((b) => b.dataset.tool === state.tool);
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const b = list[(to + list.length) % list.length];
  setTool(b.dataset.tool); b.focus();
});

let drag = null;
svg.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const p = toPlan(e);
  const hit = e.target.closest('[data-id]');
  if (state.tool === 'select') {
    if (hit) {
      select(hit.dataset.id);
      const o = state.scene.objects.find((x) => x.id === hit.dataset.id);
      drag = { kind: 'move', start: p, orig: { ...o }, moved: false };
    } else {
      state.sel = null; renderObjects(); renderInspector();
      setProbe(p);
      drag = { kind: 'probe' };
    }
  } else {
    drag = { kind: 'draw', start: [snap(p[0]), snap(p[1])], cur: [snap(p[0]), snap(p[1])] };
    renderDraft();
  }
  svg.setPointerCapture(e.pointerId);
  e.preventDefault();
});
svg.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toPlan(e);
  if (drag.kind === 'move') {
    const dx = snap(p[0] - drag.start[0]), dy = snap(p[1] - drag.start[1]);
    if (!dx && !dy && !drag.moved) return;
    drag.moved = true;
    const o = state.scene.objects.find((x) => x.id === state.sel), q = drag.orig;
    if (!o) return;
    if (o.kind === 'wall') Object.assign(o, { x1: q.x1 + dx, y1: q.y1 + dy, x2: q.x2 + dx, y2: q.y2 + dy });
    else Object.assign(o, { x: q.x + dx, y: q.y + dy });
    renderObjects(); syncInspectorValues(o); if (state.shadows) renderShadows();
    compute();
  } else if (drag.kind === 'probe') {
    setProbe(p);
  } else if (drag.kind === 'draw') {
    drag.cur = [snap(p[0]), snap(p[1])];
    renderDraft();
  }
});
const endDrag = () => {
  if (!drag) return;
  if (drag.kind === 'move' && drag.moved) commit();
  if (drag.kind === 'draw') finishDraw();
  drag = null;
  G.draft.replaceChildren();
};
svg.addEventListener('pointerup', endDrag);
svg.addEventListener('pointercancel', () => { drag = null; G.draft.replaceChildren(); });

function draftObject() {
  const [x0, y0] = drag.start, [x1, y1] = drag.cur;
  const t = state.tool, count = state.scene.objects.filter((o) => o.kind === t).length + 1;
  if (t === 'building' || t === 'bed') {
    let w = Math.abs(x1 - x0), d = Math.abs(y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (w < 0.5 || d < 0.5) { w = t === 'bed' ? 2.5 : 3; d = t === 'bed' ? 1.25 : 2.5; cx = x0; cy = y0; }
    return t === 'building'
      ? { kind: t, name: count > 1 ? `Building ${count}` : 'Shed', x: cx, y: cy, w, d, rot: 0, h: 2.4 }
      : { kind: t, name: `Bed ${count}`, x: cx, y: cy, w, d, rot: 0 };
  }
  if (t === 'wall') {
    if (Math.hypot(x1 - x0, y1 - y0) < 0.5) return { kind: t, name: `Fence ${count}`, x1: x0, y1: y0, x2: x0 + 3, y2: y0, h: 1.8 };
    return { kind: t, name: `Fence ${count}`, x1: x0, y1: y0, x2: x1, y2: y1, h: 1.8 };
  }
  const r = Math.max(0.5, snap(Math.hypot(x1 - x0, y1 - y0)));
  const rr = Math.hypot(x1 - x0, y1 - y0) < 0.5 ? 2 : r;
  return { kind: 'tree', name: `Tree ${count}`, x: x0, y: y0, r: rr, base: Math.max(0.5, +fmt(rr * 0.6, 1)), top: +fmt(rr * 2.6, 1), leaf: 'deciduous', density: 0.85 };
}
function renderDraft() {
  G.draft.replaceChildren();
  const o = { ...draftObject(), id: 'draft' };
  const g = el('g', { class: `obj ${o.kind} draft` }, G.draft);
  if (o.kind === 'wall') el('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, class: 'body' }, g);
  else if (o.kind === 'tree') el('path', { d: scallop(o), class: 'body' }, g);
  else el('polygon', { points: pts(rectCorners(o)), class: 'body' }, g);
}
function finishDraw() {
  const o = { id: newId(), ...draftObject() };
  state.scene.objects.push(o);
  setTool('select');
  state.sel = o.id;
  commit(); renderObjects(); renderInspector(); syncScrub(); compute();
  announce(`${o.name} added`);
}
function setProbe(p) {
  const { w, d } = state.scene.site;
  if (p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > d) return;
  state.probe = p;
  renderChrome(); renderSpot();
}

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  const typing = e.target.closest('input, select, textarea');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
  if (typing || mod || e.altKey) return;
  const tool = { v: 'select', b: 'building', w: 'wall', t: 'tree', g: 'bed' }[e.key.toLowerCase()];
  if (tool) { setTool(tool); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.sel) { e.preventDefault(); removeSelected(); return; }
  if (e.key === 'Escape') { if (drag) { drag = null; G.draft.replaceChildren(); } else if (state.sel) { state.sel = null; renderObjects(); renderInspector(); } return; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (arrows && state.sel && !e.target.closest('[role=radiogroup], input[type=range]')) {
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.25, o = state.scene.objects.find((x) => x.id === state.sel);
    const [dx, dy] = arrows.map((v) => v * step);
    if (o.kind === 'wall') { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy; } else { o.x += dx; o.y += dy; }
    renderObjects(); syncInspectorValues(o); compute(); commit();
  }
});

// ---------- misc controls ----------
$('#delete').addEventListener('click', removeSelected);
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#time').addEventListener('input', () => {
  state.time = parseFloat($('#time').value);
  if (!state.shadows) { state.shadows = true; $('#show-shadows').checked = true; }
  $('#time-out').textContent = formatSunTime(state.time);
  renderShadows();
});
$('#show-shadows').addEventListener('change', () => { state.shadows = $('#show-shadows').checked; renderShadows(); });
for (const [k, ex] of Object.entries(EXAMPLES)) $('#example').append(new Option(ex.label, k));
$('#example').addEventListener('change', () => {
  const ex = EXAMPLES[$('#example').value];
  if (!ex) return;
  const before = lastSaved;
  load(ex.make(), false);
  if (before) { past.push(before); syncUndo(); }
  buildMonths();
  announce(`Loaded ${ex.label}. Undo with Ctrl+Z to get your plan back.`);
  $('#example').value = '';
});
for (const p of PLANTS) $('#plant').append(new Option(`${p.name}: ${p.max !== undefined ? `up to ${p.max}` : p.need} h`, p.name));
$('#plant').addEventListener('change', () => { state.plant = $('#plant').value; renderFit(); });
$('#share').addEventListener('click', async () => {
  persist();
  const btn = $('#share');
  try { await navigator.clipboard.writeText(location.href); btn.textContent = 'Link copied'; }
  catch { btn.textContent = 'Copy from the address bar'; }
  setTimeout(() => { btn.textContent = 'Copy link'; }, 2200);
});
$('#ramp').style.background = `linear-gradient(90deg, ${RAMP.map(([v, h]) => `${h} ${(v / 12) * 100}%`).join(', ')})`;
$('#ramp').setAttribute('data-ticks', '');
for (const v of [0, 2, 4, 6, 8, 10, 12]) { const s = document.createElement('i'); s.style.left = `${(v / 12) * 100}%`; s.textContent = v === 12 ? '12+ h' : v; $('#ramp').append(s); }
addEventListener('hashchange', () => {
  const m = location.hash.match(/^#s=(.+)$/), s = m && decode(m[1]);
  if (s && m[1] !== encode(state.scene)) { load(s); buildMonths(); }
});

// ---------- start ----------
bindSite();
setTool('select');
{
  const params = new URLSearchParams(location.search);
  const m = location.hash.match(/^#s=(.+)$/);
  const fromHash = m && decode(m[1]);
  const saved = store.get('adret-scene');
  const ex = EXAMPLES[params.get('example')];
  const start = ex ? ex.make() : fromHash || (saved && decode(saved)) || EXAMPLES.london.make();
  if (params.get('view')) state.view = params.get('view');
  if (params.get('plant')) state.plant = params.get('plant');
  if (params.get('time')) { state.time = +params.get('time'); state.shadows = true; $('#show-shadows').checked = true; }
  state.scene = sanitize(start);
  buildMonths();
  load(start);
  if (state.plant) $('#plant').value = state.plant;
  if (params.get('probe')) { state.probe = params.get('probe').split(',').map(Number); renderChrome(); }
}
