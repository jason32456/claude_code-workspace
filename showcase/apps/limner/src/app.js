import { TUBES, grade } from './mix.js';
import { hex, inkOn } from './color.js';
import { DEMOS } from './demos.js';

const $ = (id) => document.getElementById(id);
const LONG = 560;
const SCALE = 3;
const PRIMED = [252, 252, 250];
const FADED = [237, 239, 234];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const store = {
  get() { try { return JSON.parse(localStorage.getItem('limner:v1')) || {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem('limner:v1', JSON.stringify(v)); } catch { /* storage blocked: settings just aren't remembered */ } },
};

const saved = store.get();
const params = new URLSearchParams(location.search);
const state = {
  k: clampInt(params.get('k') ?? saved.k, 4, 30, 14),
  detail: clampInt(saved.detail, 1, 10, 5),
  smooth: clampInt(saved.smooth, 0, 3, 2),
  size: saved.size || '40x50',
  cw: +saved.cw || 40,
  ch: +saved.ch || 50,
  cover: +saved.cover || 1.2,
  mixed: params.has('mixed') ? params.get('mixed') === '1' : !!saved.mixed,
  tubes: loadTubes(saved),
  view: ['colour', 'template', 'paint'].includes(params.get('view')) ? params.get('view') : 'colour',
  demo: params.get('demo') ?? (params.has('demo') ? '' : 'dusk'),
  source: null,
  work: null,
  res: null,
  sel: -1,
  filled: new Set(),
  zoom: 1, tx: 0, ty: 0,
};

function clampInt(v, lo, hi, d) { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
function loadTubes(s) {
  const on = s.on || {};
  const base = TUBES.map((t) => ({ ...t, on: t.id in on ? !!on[t.id] : t.on }));
  const custom = Array.isArray(s.custom) ? s.custom.filter((t) => t && /^#[0-9a-f]{6}$/i.test(t.hex)).map((t) => ({ ...t, custom: true, strength: 1, on: t.id in on ? !!on[t.id] : true })) : [];
  return [...base, ...custom];
}
function save() {
  store.set({
    k: state.k, detail: state.detail, smooth: state.smooth, size: state.size, cw: state.cw, ch: state.ch,
    cover: state.cover, mixed: state.mixed,
    on: Object.fromEntries(state.tubes.map((t) => [t.id, t.on])),
    custom: state.tubes.filter((t) => t.custom).map(({ id, name, short, hex }) => ({ id, name, short, hex })),
  });
}

// ---------- canvas size and the working image ----------

function canvasCm() {
  let a, b;
  if (state.size === 'custom') { a = state.cw; b = state.ch; } else [a, b] = state.size.split('x').map(Number);
  const src = state.source;
  const landscape = src ? src.width >= src.height : true;
  if (state.size === 'custom') return { wcm: a, hcm: b };
  return landscape ? { wcm: Math.max(a, b), hcm: Math.min(a, b) } : { wcm: Math.min(a, b), hcm: Math.max(a, b) };
}

function prepareWork() {
  const src = state.source;
  if (!src) return;
  const { wcm, hcm } = canvasCm();
  const ar = wcm / hcm;
  let sw = src.width, sh = src.height, sx = 0, sy = 0;
  if (sw / sh > ar) { const nw = sh * ar; sx = (sw - nw) / 2; sw = nw; } else { const nh = sw / ar; sy = (sh - nh) / 2; sh = nh; }
  const w = ar >= 1 ? LONG : Math.round(LONG * ar);
  const h = ar >= 1 ? Math.round(LONG / ar) : LONG;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h).data;
  const pw = Math.min(1400, Math.round(sw)), ph = Math.round(pw / ar);
  const pc = document.createElement('canvas');
  pc.width = pw; pc.height = ph;
  pc.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, pw, ph);
  $('photo').src = pc.toDataURL('image/jpeg', 0.86);
  const cropped = Math.abs(src.width / src.height - ar) > 0.01;
  $('cropNote').textContent = cropped ? `The photo is cropped to ${fmtCm(wcm)} × ${fmtCm(hcm)}\u00a0cm from the middle.` : '';
  state.work = { w, h, data, wcm, hcm };
}
const fmtCm = (v) => (Math.round(v * 10) / 10).toString();

function scaleOpts() {
  const { w, wcm } = state.work;
  const pxPerMm = w / (wcm * 10);
  const minFont = 2.6 * pxPerMm;
  const mm2 = 300 * Math.pow(20 / 300, (state.detail - 1) / 9);
  return {
    pxPerMm, minFont,
    maxFont: 7 * pxPerMm,
    minRadius: Math.max(1.5, (1.15 * minFont + 1) / 2),
    minArea: Math.max(6, Math.round(mm2 * pxPerMm * pxPerMm)),
    mm2,
  };
}

// ---------- the worker ----------

let worker = null, reqId = 0, busy = false, debounce = 0;
function schedule(delay = 180) { clearTimeout(debounce); debounce = setTimeout(compute, delay); }
function compute() {
  if (!state.work) return;
  const id = ++reqId;
  if (busy && worker) { worker.terminate(); worker = null; }
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = onMessage;
    worker.onerror = (e) => { busy = false; setProgress(null); status(`<span class="warn">Something went wrong while working on the picture (${escapeHtml(e.message || 'worker error')}). Try a smaller photo or reload the page.</span>`); };
  }
  busy = true;
  const s = scaleOpts();
  const { w, h, data } = state.work;
  worker.postMessage({
    id, w, h, rgba: data.slice(),
    opts: { k: state.k, minArea: s.minArea, minRadius: s.minRadius, smooth: state.smooth, scale: SCALE, mixed: state.mixed, seed: 7,
      tubes: state.tubes.filter((t) => t.on).map(({ id, name, short, hex, strength }) => ({ id, name, short, hex, strength })) },
  });
  setProgress(0.02);
}
function onMessage(e) {
  const m = e.data;
  if (m.id !== reqId) return;
  if (m.type === 'progress') { setProgress(m.p); return; }
  busy = false;
  setProgress(null);
  if (m.type === 'error') { status(`<span class="warn">Couldn’t make a kit from this picture: ${escapeHtml(m.message)}.</span>`); return; }
  state.res = m.res;
  state.res.tubes = state.tubes.filter((t) => t.on);
  state.filled = new Set();
  if (state.sel >= state.res.palette.length) state.sel = -1;
  renderAll();
}
function setProgress(p) {
  const el = $('progress');
  if (p == null) { el.hidden = true; return; }
  el.hidden = false;
  el.firstElementChild.style.transform = `scaleX(${p})`;
}

// ---------- rendering ----------

function renderAll() {
  sizeBoard();
  drawFill();
  drawLines();
  renderPots();
  updateStatus();
}

function sizeBoard() {
  const r = state.res || state.work;
  if (!r) return;
  const easel = document.querySelector('.easel');
  const pad = parseFloat(getComputedStyle($('board')).paddingLeft) * 2;
  const maxW = easel.clientWidth - pad;
  const maxH = Math.min(innerHeight * 0.74, 820) - pad;
  const ar = r.w / r.h;
  let bw = maxW, bh = bw / ar;
  if (bh > maxH) { bh = Math.max(220, maxH); bw = bh * ar; }
  if (bw > maxW) { bw = maxW; bh = bw / ar; }
  $('board').style.width = `${bw + pad}px`;
  $('board').style.height = `${bh + pad}px`;
  state.bw = bw; state.bh = bh;
  applyZoom();
}

function facetColours(mode) {
  const { facets, palette } = state.res;
  const lut = new Uint8Array(facets.length * 3);
  facets.forEach((f, i) => {
    let c = palette[f.cls].rgb;
    if (mode === 'paint' && !state.filled.has(i)) c = PRIMED;
    else if (mode === 'colour' && state.sel >= 0 && f.cls !== state.sel) c = c.map((v, j) => Math.round(v * 0.22 + FADED[j] * 0.78));
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  });
  return lut;
}

function paintCanvas(canvas, mode) {
  const { w, h, S, hi } = state.res;
  const W = w * S, H = h * S;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const img = g.createImageData(W, H);
  const d = img.data, lut = facetColours(mode);
  for (let i = 0, n = W * H; i < n; i++) {
    const f = hi[i] * 3;
    d[i * 4] = lut[f]; d[i * 4 + 1] = lut[f + 1]; d[i * 4 + 2] = lut[f + 2]; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

function drawFill() {
  if (!state.res) return;
  paintCanvas($('fill'), state.view === 'template' ? 'colour' : state.view);
}

function pathData(chains) {
  const r = (v) => Math.round(v * 100) / 100;
  let d = '';
  for (const { pts, closed } of chains) {
    if (pts.length < 4) continue;
    d += `M${r(pts[0])} ${r(pts[1])}`;
    for (let i = 2; i < pts.length; i += 2) d += `L${r(pts[i])} ${r(pts[i + 1])}`;
    if (closed) d += 'Z';
  }
  return d;
}

function labelSize(f, s) { return Math.max(s.minFont, Math.min(s.maxFont, (2 * f.r - 1) / 1.15)); }

let textEls = [];
function drawLines() {
  const { w, h, chains, facets } = state.res;
  const s = scaleOpts();
  const svg = $('lines');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  state.pathD = pathData(chains);
  const texts = facets.map((f, i) =>
    `<text x="${f.lx.toFixed(1)}" y="${f.ly.toFixed(1)}" font-size="${labelSize(f, s).toFixed(2)}" data-f="${i}">${f.cls + 1}</text>`).join('');
  svg.innerHTML = `<path d="${state.pathD}" vector-effect="non-scaling-stroke" stroke-width="1"/>${texts}`;
  textEls = [...svg.querySelectorAll('text')];
  markHot();
}

function markHot() {
  if (!state.res) return;
  const { facets } = state.res;
  textEls.forEach((t, i) => {
    t.classList.toggle('hot', facets[i].cls === state.sel && state.view !== 'colour');
    t.classList.toggle('done', state.view === 'paint' && state.filled.has(i));
  });
}

const PART = (n) => (n === 1 ? '1 part' : `${n} parts`);
function recipeText(rec, tubes) {
  if (!rec) return 'No tubes ticked, so no recipe.';
  const name = (id) => (tubes.find((t) => t.id === id) || {}).short || id;
  if (rec.items.length === 1) return `${cap(name(rec.items[0].tube))}, straight from the tube`;
  return rec.items.map((it) => `${it.parts} ${name(it.tube)}`).join(', ');
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const GRADE_TEXT = { close: 'close match', near: 'near enough', off: 'can’t quite mix' };

function mlFor(share) {
  const { wcm, hcm } = state.work;
  return share * wcm * hcm / 100 * state.cover;
}
const fmtMl = (v) => (v < 1 ? 'under 1\u00a0ml' : v < 10 ? `${(Math.round(v * 2) / 2).toString()}\u00a0ml` : `${Math.round(v)}\u00a0ml`);
const pct = (v) => (v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`);

function renderPots() {
  const { palette, tubes } = state.res;
  const counts = new Array(palette.length).fill(0), done = new Array(palette.length).fill(0);
  state.res.facets.forEach((f, i) => { counts[f.cls]++; if (state.filled.has(i)) done[f.cls]++; });
  $('pots').innerHTML = palette.map((p, i) => {
    const rec = p.recipe;
    const total = rec ? rec.items.reduce((s, it) => s + it.parts, 0) : 0;
    const bar = rec ? rec.items.map((it) => `<i style="flex:${it.parts};background:${(tubes.find((t) => t.id === it.tube) || {}).hex}"></i>`).join('') : '';
    const g = rec ? grade(rec.err) : null;
    const isDone = state.view === 'paint' && counts[i] && done[i] === counts[i];
    return `<li><button class="pot${isDone ? ' done' : ''}" data-i="${i}" aria-pressed="${state.sel === i}">
      <span class="lid" style="background:${hex(p.rgb)};color:${inkOn(p.rgb)}">${i + 1}</span>
      <span class="meta">
        ${rec ? `<span class="bar" aria-hidden="true">${bar}</span>` : ''}
        <span>${escapeHtml(recipeText(rec, tubes))}${total > 1 && rec.items.length > 1 ? '' : ''}</span>
        ${rec ? `<span class="match" data-g="${g}"><span class="pair" aria-hidden="true"><i style="background:${hex(p.rgb)}"></i><i style="background:${hex(rec.rgb)}"></i></span><b>${GRADE_TEXT[g]}</b></span>` : ''}
        <span class="q">${pct(p.share)} of the canvas, ${fmtMl(mlFor(p.share))}${state.view === 'paint' ? `. ${done[i]} of ${counts[i]} painted` : ''}</span>
      </span></button></li>`;
  }).join('');
  const hint = { colour: 'Pick a pot to see where it goes on the canvas.', template: 'Pick a pot to pick out its numbers.', paint: 'Pick up a pot, then click the regions with its number.' };
  $('potsHint').textContent = hint[state.view];
}

function updateStatus() {
  if (!state.res) return;
  const { palette, facets, ms } = state.res;
  const { wcm, hcm } = state.work;
  const fill = $('fillAll');
  if (state.view === 'paint') {
    const n = state.filled.size;
    if (n === facets.length) status(`<strong>Finished.</strong> All ${facets.length} regions are painted.`);
    else status(`<strong>${n} of ${facets.length}</strong> regions painted.${state.sel < 0 ? ' Pick up a pot below to start.' : ` Holding number ${state.sel + 1}.`}`);
    const left = state.sel >= 0 ? facets.filter((f, i) => f.cls === state.sel && !state.filled.has(i)).length : 0;
    fill.hidden = !left;
    fill.textContent = `Fill every ${state.sel + 1}`;
  } else {
    fill.hidden = true;
    const offs = palette.filter((p) => p.recipe && grade(p.recipe.err) === 'off').length;
    status(`<strong>${palette.length} colours, ${facets.length} regions</strong> on a ${fmtCm(wcm)} × ${fmtCm(hcm)}\u00a0cm canvas, worked out in ${(ms / 1000).toFixed(1)} s.` +
      (offs && !state.mixed ? ` ${offs} ${offs === 1 ? 'colour is' : 'colours are'} hard to mix from your tubes. Tick <em>Paint as mixed</em> to see what you’d get.` : ''));
  }
}
function status(html) { $('status').innerHTML = html; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

// ---------- views ----------

function setView(v, focus) {
  state.view = v;
  document.querySelectorAll('#tabs [role=tab]').forEach((b) => {
    const on = b.dataset.view === v;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  });
  $('board').dataset.view = v;
  $('board').setAttribute('aria-labelledby', `tab-${v}`);
  syncUrl();
  if (!state.res) return;
  drawFill();
  markHot();
  renderPots();
  updateStatus();
}

function selectPot(i) {
  state.sel = state.sel === i ? -1 : i;
  document.querySelectorAll('.pot').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.i === state.sel));
  if (state.view === 'colour') drawFill();
  markHot();
  updateStatus();
}

// ---------- zoom, pan and clicks on the board ----------

function applyZoom() {
  const z = state.zoom;
  const W = state.bw || 0, H = state.bh || 0;
  state.tx = Math.min(0, Math.max(W - W * z, state.tx));
  state.ty = Math.min(0, Math.max(H - H * z, state.ty));
  $('surface').style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${z})`;
  $('zoomLevel').textContent = `${Math.round(z * 100)}%`;
  $('zoomOut').disabled = z <= 1;
  $('zoomIn').disabled = z >= 8;
  $('board').classList.toggle('zoomed', z > 1);
}
function zoomAt(z2, px = state.bw / 2, py = state.bh / 2) {
  z2 = Math.min(8, Math.max(1, z2));
  const k = z2 / state.zoom;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.zoom = z2;
  applyZoom();
}
const STEPS = [1, 1.5, 2, 3, 4, 6, 8];
const stepZoom = (dir) => {
  const z = state.zoom;
  const next = dir > 0 ? STEPS.find((s) => s > z + 1e-6) : [...STEPS].reverse().find((s) => s < z - 1e-6);
  zoomAt(next ?? z);
};

function facetAt(clientX, clientY) {
  const r = $('window').getBoundingClientRect();
  const fx = (clientX - r.left - state.tx) / (state.bw * state.zoom);
  const fy = (clientY - r.top - state.ty) / (state.bh * state.zoom);
  if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return -1;
  const { w, h, S, hi } = state.res;
  return hi[Math.floor(fy * h * S) * w * S + Math.floor(fx * w * S)];
}

function boardClick(x, y) {
  if (!state.res) return;
  const f = facetAt(x, y);
  if (f < 0) return;
  const c = state.res.facets[f].cls;
  if (state.view !== 'paint') { selectPot(state.sel === c ? -1 : c); revealPot(c); return; }
  if (state.filled.has(f)) return;
  if (state.sel < 0) { status(`That region is number ${c + 1}. Pick up pot ${c + 1} below first.`); shakePot(c); return; }
  if (c !== state.sel) { status(`That region is a ${c + 1}. You’re holding ${state.sel + 1}.`); shakePot(state.sel); return; }
  fillFacet(f);
}

function revealPot(i) {
  const b = document.querySelector(`.pot[data-i="${i}"]`);
  if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
}
function shakePot(i) {
  const b = document.querySelector(`.pot[data-i="${i}"]`);
  if (!b) return;
  b.classList.remove('shake');
  void b.offsetWidth;
  b.classList.add('shake');
}

function fillFacet(f) {
  const { w, h, S, hi, palette, facets } = state.res;
  const W = w * S, H = h * S;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) if (hi[row + x] === f) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const cv = document.createElement('canvas');
  cv.width = bw; cv.height = bh;
  const g = cv.getContext('2d');
  const img = g.createImageData(bw, bh);
  const rgb = palette[facets[f].cls].rgb;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (hi[(y + y0) * W + x + x0] !== f) continue;
    const k = (y * bw + x) * 4;
    img.data[k] = rgb[0]; img.data[k + 1] = rgb[1]; img.data[k + 2] = rgb[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  state.filled.add(f);
  const commit = () => { $('fill').getContext('2d').drawImage(cv, x0, y0); cv.remove(); };
  if (reduceMotion()) commit();
  else {
    Object.assign(cv.style, { left: `${(x0 / W) * 100}%`, top: `${(y0 / H) * 100}%`, width: `${(bw / W) * 100}%`, height: `${(bh / H) * 100}%` });
    $('flash').appendChild(cv);
    cv.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(commit, commit);
  }
  textEls[f]?.classList.add('done');
  afterFill();
}

function afterFill() {
  renderPots();
  updateStatus();
}

// ---------- pots, tubes and settings ----------

function renderTubes() {
  $('tubes').innerHTML = state.tubes.map((t, i) => `<li><label>
      <input type="checkbox" name="tube-${escapeHtml(t.id)}" data-i="${i}" ${t.on ? 'checked' : ''}>
      <span class="tube-chip" style="background:${t.hex}"></span><span>${escapeHtml(t.name)}</span></label>
      ${t.custom ? `<button class="rm" type="button" data-rm="${i}" aria-label="Remove ${escapeHtml(t.name)}">×</button>` : ''}</li>`).join('');
}

function syncOutputs() {
  $('k').value = state.k; $('kOut').textContent = state.k;
  $('detail').value = state.detail;
  $('smooth').value = state.smooth;
  $('smoothOut').textContent = ['none', 'light', 'medium', 'strong'][state.smooth];
  $('size').value = state.size;
  $('customSize').hidden = state.size !== 'custom';
  $('cw').value = state.cw; $('ch').value = state.ch;
  $('cover').value = state.cover;
  $('mixed').checked = state.mixed;
  const mm2 = 300 * Math.pow(20 / 300, (state.detail - 1) / 9);
  $('detailOut').textContent = `about ${Math.round(Math.sqrt(mm2))} mm across`;
}

function syncUrl() {
  const q = new URLSearchParams();
  if (state.demo) q.set('demo', state.demo);
  if (state.view !== 'colour') q.set('view', state.view);
  const s = q.toString();
  history.replaceState(null, '', s ? `?${s}` : location.pathname);
}

async function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) { status(`<span class="warn">“${escapeHtml(file.name)}” isn’t a picture. Open a JPEG, PNG or WebP photo.</span>`); return; }
  try {
    const bmp = await createImageBitmap(file);
    if (bmp.width < 48 || bmp.height < 48) { status('<span class="warn">That picture is too small to make a kit from. Try one at least a few hundred pixels across.</span>'); return; }
    state.demo = '';
    $('demo').value = '';
    useSource(bmp);
  } catch {
    status(`<span class="warn">This browser couldn’t read “${escapeHtml(file.name)}”. Try saving it as a JPEG or PNG first.</span>`);
  }
}

function loadDemo(key) {
  const d = DEMOS[key];
  if (!d) return;
  state.demo = key;
  $('demo').value = key;
  useSource(d.draw(document.createElement('canvas')));
}

function useSource(src) {
  state.source = src;
  state.zoom = 1; state.tx = state.ty = 0;
  state.sel = -1;
  prepareWork();
  syncUrl();
  sizeBoard();
  status('Working out the kit…');
  compute();
}

function bind() {
  $('file').addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
  $('demo').addEventListener('change', (e) => loadDemo(e.target.value));

  const tabs = [...document.querySelectorAll('#tabs [role=tab]')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => setView(b.dataset.view));
    b.addEventListener('keydown', (e) => {
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j == null) return;
      e.preventDefault();
      setView(tabs[(j + tabs.length) % tabs.length].dataset.view, true);
    });
  });

  $('pots').addEventListener('click', (e) => {
    const b = e.target.closest('.pot');
    if (b) selectPot(+b.dataset.i);
  });
  $('fillAll').addEventListener('click', () => {
    const { facets } = state.res;
    facets.forEach((f, i) => { if (f.cls === state.sel) state.filled.add(i); });
    drawFill(); markHot(); afterFill();
  });

  const slider = (id, key, recompute = true) => $(id).addEventListener('input', (e) => {
    state[key] = +e.target.value; syncOutputs(); save(); if (recompute) schedule();
  });
  slider('k', 'k'); slider('detail', 'detail'); slider('smooth', 'smooth');
  $('size').addEventListener('change', (e) => { state.size = e.target.value; syncOutputs(); save(); prepareWork(); sizeBoard(); compute(); });
  for (const id of ['cw', 'ch']) $(id).addEventListener('change', (e) => {
    const v = Math.min(200, Math.max(10, +e.target.value || 0));
    state[id] = v; e.target.value = v; save(); prepareWork(); sizeBoard(); compute();
  });
  $('cover').addEventListener('input', (e) => { const v = +e.target.value; if (v > 0) { state.cover = v; save(); if (state.res) renderPots(); } });
  $('mixed').addEventListener('change', (e) => { state.mixed = e.target.checked; save(); compute(); });

  $('tubes').addEventListener('change', (e) => {
    const i = e.target.dataset.i;
    if (i == null) return;
    state.tubes[i].on = e.target.checked; save(); schedule(300);
  });
  $('tubes').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (!rm) return;
    state.tubes.splice(+rm.dataset.rm, 1); renderTubes(); save(); compute();
    $('tubeName').focus();
  });
  $('addTube').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('tubeName').value.trim();
    if (!name) { $('tubeName').focus(); $('tubeName').placeholder = 'Give the tube a name first'; return; }
    state.tubes.push({ id: `c${Date.now().toString(36)}`, name, short: name.toLowerCase(), hex: $('tubeColor').value.toUpperCase(), strength: 1, on: true, custom: true });
    $('tubeName').value = '';
    renderTubes(); save(); compute();
  });

  $('zoomIn').addEventListener('click', () => stepZoom(1));
  $('zoomOut').addEventListener('click', () => stepZoom(-1));
  const photo = $('photo');
  const showPhoto = (on) => { photo.hidden = !on; $('photoBtn').setAttribute('aria-pressed', on); };
  $('photoBtn').addEventListener('pointerdown', () => showPhoto(true));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('photoBtn').addEventListener(ev, () => showPhoto(false));
  $('photoBtn').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); showPhoto(true); } });
  $('photoBtn').addEventListener('keyup', () => showPhoto(false));
  $('photoBtn').addEventListener('blur', () => showPhoto(false));

  const win = $('window');
  const pointers = new Map();
  let drag = null, pinch = null;
  win.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    win.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: state.zoom };
      drag = null;
    } else drag = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
  });
  win.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const r = win.getBoundingClientRect();
      zoomAt(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; if (state.zoom > 1) $('board').classList.add('panning'); }
    if (drag.moved && state.zoom > 1) { state.tx = drag.tx + dx; state.ty = drag.ty + dy; applyZoom(); }
  });
  const end = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    $('board').classList.remove('panning');
    if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
    if (drag && !drag.moved && e.type === 'pointerup') boardClick(e.clientX, e.clientY);
    drag = null;
  };
  win.addEventListener('pointerup', end);
  win.addEventListener('pointercancel', end);
  win.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey && state.zoom === 1) return;
    e.preventDefault();
    const r = win.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(state.zoom * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    else { state.tx -= e.deltaX; state.ty -= e.deltaY; applyZoom(); }
  }, { passive: false });
  $('board').addEventListener('keydown', (e) => {
    const pan = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (e.key === '+' || e.key === '=') { stepZoom(1); e.preventDefault(); }
    else if (e.key === '-') { stepZoom(-1); e.preventDefault(); }
    else if (pan && state.zoom > 1) { state.tx += pan[0]; state.ty += pan[1]; applyZoom(); e.preventDefault(); }
  });

  const board = $('board'), drop = $('drop');
  let depth = 0;
  board.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { depth++; drop.hidden = false; } });
  board.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.hidden = true; } });
  board.addEventListener('dragover', (e) => e.preventDefault());
  board.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.hidden = true; loadFile(e.dataTransfer.files[0]); });
  window.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });

  $('dlSvg').addEventListener('click', () => { if (state.res) download(new Blob([templateSvg()], { type: 'image/svg+xml' }), 'limner-template.svg'); });
  $('dlPng').addEventListener('click', () => {
    if (!state.res) return;
    paintCanvas(document.createElement('canvas'), 'full').toBlob((b) => download(b, 'limner-colour.png'), 'image/png');
  });
  $('print').addEventListener('click', printKit);

  new ResizeObserver(() => sizeBoard()).observe(document.querySelector('.easel'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { $('photo').hidden = true; } });
}

// ---------- export ----------

function templateSvg() {
  const { w, h, facets } = state.res;
  const { wcm, hcm } = state.work;
  const s = scaleOpts();
  const stroke = (0.3 * s.pxPerMm).toFixed(3);
  const texts = facets.map((f) => `<text x="${f.lx.toFixed(1)}" y="${f.ly.toFixed(1)}" font-size="${labelSize(f, s).toFixed(2)}">${f.cls + 1}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="tpl" width="${wcm * 10}mm" height="${hcm * 10}mm" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#fff"/>` +
    `<path d="${state.pathD}" fill="none" stroke="#8FA6C2" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<g font-family="'Atkinson Hyperlegible Next','Atkinson Next',Arial,sans-serif" font-weight="600" fill="#5B7493" text-anchor="middle" dominant-baseline="central">${texts}</g>` +
    `<rect width="${w}" height="${h}" fill="none" stroke="#8FA6C2" stroke-width="${stroke}"/></svg>`;
}

function printKit() {
  if (!state.res) return;
  const { palette, tubes } = state.res;
  const { wcm, hcm } = state.work;
  const name = (id) => (tubes.find((t) => t.id === id) || {}).name || id;
  const rows = palette.map((p, i) => {
    const ml = mlFor(p.share);
    const rec = p.recipe;
    const total = rec ? rec.items.reduce((s, it) => s + it.parts, 0) : 1;
    const parts = rec ? rec.items.map((it) => `${PART(it.parts)} ${escapeHtml(name(it.tube))} (${fmtMl(ml * it.parts / total)})`).join('<br>') : '—';
    return `<tr><td><span class="sw" style="background:${hex(p.rgb)};color:${inkOn(p.rgb)}">${i + 1}</span></td><td>${parts}</td><td>${rec ? GRADE_TEXT[grade(rec.err)] : ''}</td><td>${pct(p.share)}</td><td>${fmtMl(ml)}</td></tr>`;
  }).join('');
  $('printArea').innerHTML =
    `<section class="page"><h2>Limner template, ${fmtCm(wcm)} × ${fmtCm(hcm)}\u00a0cm</h2>${templateSvg()}</section>` +
    `<section class="page"><h2>Colour key</h2><table><thead><tr><th scope="col">No.</th><th scope="col">Mix</th><th scope="col">Match</th><th scope="col">Area</th><th scope="col">Paint</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p style="margin-top:4mm;font-size:9pt">Amounts assume ${state.cover} ml per 100 cm² for two coats. Mixes are modelled, so test a dab against the colour first.</p></section>`;
  window.print();
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- start ----------

bind();
renderTubes();
syncOutputs();
setView(state.view);
if (state.demo && DEMOS[state.demo]) loadDemo(state.demo);
else if (!state.source) loadDemo('dusk');
