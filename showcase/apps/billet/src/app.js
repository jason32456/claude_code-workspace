import { solveHouse, roundCents, envyMatrix, envyStats, normaliseBids, maximinPrices } from './solve.js';
import { maxWelfare } from './hungarian.js';
import { walk, key, owner, vertexPrices, forcedLabel, freeRooms, proposal, simulatedAnswer, brokenAssumptions } from './harmony.js';
import { encodeState, decodeState } from './share.js';

const COLORS = ['#c0643c', '#4f6f9a', '#5f8f6d', '#9a5f8f', '#c49a2c', '#3f8f9a', '#8a6a4a', '#6a6fbf'];
const ROOMVAR = ['var(--r0)', 'var(--r1)', 'var(--r2)'];
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};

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

const fmt = (x) => {
  const neg = x < 0 ? '−' : '';
  return neg + state.sym + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const fmt0 = (x) => (x < 0 ? '−' : '') + state.sym + Math.round(Math.abs(x)).toLocaleString('en-US');
const pname = (i) => state.people[i]?.name || `Person ${i + 1}`;
const rname = (r) => state.rooms[r]?.name || `Room ${r + 1}`;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1800);
}

// ---------- Split view ----------
function buildHouse() {
  $('#sym').value = state.sym;
  $('#rent').value = state.rent;
  $('#nonneg').checked = state.nonneg;
  const rooms = $('#rooms'); rooms.replaceChildren();
  state.rooms.forEach((room, r) => {
    rooms.append(el('div', { class: 'room' },
      el('input', { class: 'name', value: room.name, 'aria-label': `Room ${r + 1} name`, oninput: (e) => { room.name = e.target.value; buildBidHeader(); update(); } }),
      el('label', { class: 'area' }, el('input', { type: 'number', min: 0, step: 0.5, value: room.area || '', 'aria-label': `Room ${r + 1} area`, oninput: (e) => { room.area = +e.target.value || 0; update(); } }), 'm²')));
  });
  buildBids();
}

function buildBidHeader() {
  const head = $('#bids thead tr');
  if (!head) return;
  [...head.children].slice(1, -1).forEach((th, r) => (th.textContent = rname(r)));
}

function buildBids() {
  const t = $('#bids'); t.replaceChildren();
  t.append(el('thead', {}, el('tr', {}, el('th', {}, 'Person'), state.rooms.map((_, r) => el('th', {}, rname(r))), el('th', {}, 'Total'))));
  const tb = el('tbody');
  state.people.forEach((p, i) => {
    tb.append(el('tr', { 'data-i': i },
      el('td', {}, el('span', { class: 'pname' }, el('span', { class: 'dot', style: `background:${COLORS[i]}` }),
        el('input', { value: p.name, 'aria-label': `Person ${i + 1} name`, oninput: (e) => { p.name = e.target.value; update(); } }))),
      state.rooms.map((_, r) => el('td', {}, el('input', { type: 'number', min: 0, step: 10, value: state.bids[i][r], 'aria-label': `${p.name} values ${rname(r)}`,
        oninput: (e) => { state.bids[i][r] = +e.target.value || 0; update(); } }))),
      el('td', {}, el('span', { class: 'sum' }))));
  });
  t.append(tb);
}

function refreshSums(res) {
  const rows = [...document.querySelectorAll('#bids tbody tr')];
  rows.forEach((tr, i) => {
    const s = state.bids[i].reduce((a, b) => a + (+b || 0), 0);
    const ok = Math.abs(s - state.rent) < 0.005;
    const chip = tr.lastChild.firstChild;
    chip.className = 'sum ' + (ok ? 'ok' : 'off');
    chip.textContent = ok ? fmt0(s) : `${fmt0(s)} → scaled`;
    [...tr.querySelectorAll('td')].slice(1, -1).forEach((td, r) => td.classList.toggle('best', res.billet.assign[i] === r));
  });
}

function update() {
  save();
  if (!(state.rent > 0)) { $('#verdict').textContent = 'Enter the rent'; return; }
  const res = solveHouse(state);
  refreshSums(res);
  renderResult(res);
  if (!$('#view-harmony').hidden) renderHarmony();
}

function renderResult(res) {
  const b = res.billet;
  const v = $('#verdict');
  v.className = 'verdict ' + (b.envious ? 'bad' : 'good');
  v.textContent = b.envious ? `${b.envious} would swap` : 'Nobody would swap';
  const worstI = b.surplus.indexOf(Math.min(...b.surplus));
  const cards = $('#cards'); cards.replaceChildren();
  state.people.forEach((_, i) => {
    const r = b.assign[i];
    cards.append(el('div', { class: 'pc' + (i === worstI ? ' worst' : ''), style: `--c:${COLORS[i]}` },
      el('div', { class: 'who' }, pname(i), el('span', { class: 'room-name' }, rname(r))),
      el('div', { class: 'price money' }, fmt(b.prices[r])),
      el('div', { class: 'meta' }, `worth ${fmt0(res.values[i][r])} to them · `, el('b', {}, `${b.surplus[i] >= 0 ? '+' : ''}${fmt0(b.surplus[i])} surplus`))));
  });
  const bits = [];
  bits.push(`Rooms go where they're worth the most in total (${fmt0(b.welfare)} of value for ${fmt0(res.rent)} of rent). Prices then lift the worst-off person, ${pname(worstI)}, as high as envy-freeness allows.`);
  if (res.nonnegFailed) bits.push('No envy-free split exists without a negative price here, so one room pays its tenant.');
  else if (b.prices.some((p) => p < 0)) bits.push('One room has a negative price: its tenant is paid to take it. Tick “No negative prices” to forbid that.');
  $('#note').textContent = bits.join(' ');

  const et = $('#envy'); et.replaceChildren();
  et.append(el('thead', {}, el('tr', {}, el('th', {}, 'would take →'), state.people.map((_, j) => el('th', {}, `${pname(j)}'s`)))));
  const scale = Math.max(1, ...b.envy.flat().map(Math.abs));
  et.append(el('tbody', {}, state.people.map((_, i) => el('tr', {}, el('td', {}, el('span', { class: 'pname' }, el('span', { class: 'dot', style: `background:${COLORS[i]}` }), ' ', pname(i))),
    state.people.map((_, j) => {
      if (i === j) return el('td', { class: 'cell self' }, '—');
      const e = b.envy[i][j];
      const pos = e > 0.005;
      return el('td', { class: 'cell ' + (pos ? 'pos' : 'neg'), style: `--a:${Math.min(1, Math.abs(e) / scale).toFixed(2)}`, title: `${pname(i)} taking ${rname(b.assign[j])} at ${fmt(b.prices[b.assign[j]])}` },
        Math.abs(e) < 0.005 ? '±0' : (pos ? '+' : '−') + fmt0(Math.abs(e)));
    })))));

  const ct = $('#compare'); ct.replaceChildren();
  ct.append(el('thead', {}, el('tr', {}, el('th', {}, 'Rule'), el('th', {}, 'Would swap'), el('th', {}, 'Worst envy'), el('th', {}, 'Worst-off surplus'))));
  const rowOf = (label, d, me) => d && el('tr', { class: me ? 'me' : '' }, el('td', {}, label),
    el('td', { class: d.envious ? 'bad' : 'good' }, `${d.envious} of ${state.people.length}`),
    el('td', { class: d.worst > 0.005 ? 'bad' : 'good' }, d.worst > 0.005 ? fmt0(d.worst) : 'none'),
    el('td', {}, fmt0(d.minSurplus)));
  ct.append(el('tbody', {}, rowOf('Billet (maximin envy-free)', b, true), rowOf('Equal split', res.equal), rowOf('By floor area', res.byArea)));
}

// ---------- Harmony view ----------
const H = { N: 6, labels: new Map(), simulate: false, revealed: false, stage: 'pass', timer: null };
const PT = { A: [60, 470], B: [540, 470], C: [300, 60] };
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

function harmonyReady() { return state.rooms.length === 3; }

function renderHarmony() {
  const setup = $('#h-setup'); setup.replaceChildren();
  const panel = $('#h-panel');
  const svg = $('#tri'); svg.replaceChildren();
  if (!harmonyReady()) {
    panel.replaceChildren(el('p', {}, `Harmony mode is for three people and three rooms. Your house has ${state.rooms.length}.`),
      el('button', { class: 'primary', onclick: () => { state = DEMO3(); buildHouse(); resetHarmony(); update(); } }, 'Load a three-room house'));
    return;
  }
  setup.append(el('p', { class: 'stat' }, `${pname(0)}, ${pname(1)} and ${pname(2)} share ${fmt0(state.rent)} for ${rname(0)}, ${rname(1)} and ${rname(2)}.`));
  const w = walk(H.N, H.labels);
  drawTriangle(svg, w);
  if (H.simulate && w.ask) {
    clearTimeout(H.timer);
    H.timer = setTimeout(() => {
      const [i, j] = w.ask;
      const free = freeRooms(i, j, H.N);
      const values = normaliseBids(state.bids, state.rent);
      H.labels.set(key(i, j), simulatedAnswer(values, owner(i, j), vertexPrices(i, j, H.N, state.rent), free.length ? free : [0, 1, 2]));
      renderHarmony();
    }, Math.max(40, 380 / Math.sqrt(H.N)));
  }
  renderPanel(panel, w);
}

function drawTriangle(svg, w) {
  const N = H.N;
  const ns = 'http://www.w3.org/2000/svg';
  const S = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  const pathSet = new Set(w.path || []);
  w.tris.forEach((t, ti) => {
    const cls = 'cell' + (w.done === ti ? ' done' : pathSet.has(ti) ? ' path' : '');
    svg.append(S('polygon', { class: cls, points: t.map((v) => pos(v[0], v[1], N).join(',')).join(' ') }));
  });
  svg.append(S('polygon', { class: 'outline', points: [PT.A, PT.B, PT.C].map((p) => p.join(',')).join(' ') }));
  const reveal = H.simulate || w.done !== undefined;
  const rad = Math.max(4, Math.min(11, 70 / N));
  for (let i = 0; i <= N; i++) for (let j = 0; i + j <= N; j++) {
    const [x, y] = pos(i, j, N);
    const l = hLabel([i, j]);
    const isAsk = w.ask && w.ask[0] === i && w.ask[1] === j;
    const o = owner(i, j);
    svg.append(S('circle', { cx: x, cy: y, r: rad + 2.5, fill: COLORS[o] }));
    let fill, cls = '';
    if (isAsk) cls = 'v-ask';
    else if (l === undefined) cls = 'v-unknown';
    else if (!reveal && forcedLabel(i, j, N) === null) cls = 'v-hidden';
    else fill = ROOMVAR[l];
    const c = S('circle', { cx: x, cy: y, r: rad, class: cls });
    if (fill) c.setAttribute('style', `fill:${fill}`);
    svg.append(c);
  }
  const corner = (p, r, dx, dy, anchor) => {
    svg.append(S('text', { x: p[0] + dx, y: p[1] + dy, 'text-anchor': anchor, class: 'corner-label' }, `${rname(r)} costs it all`));
    svg.append(S('text', { x: p[0] + dx, y: p[1] + dy + 15, 'text-anchor': anchor, class: 'sub' }, `${fmt0(state.rent)} · others free`));
  };
  corner(PT.A, 0, 0, 30, 'start');
  corner(PT.B, 1, 0, 30, 'end');
  corner(PT.C, 2, 0, -26, 'middle');
  $('#legend').replaceChildren(
    ...[0, 1, 2].map((r) => el('span', {}, el('span', { class: 'dot', style: `background:${ROOMVAR[r]}` }), `picked ${rname(r)}`)),
    ...[0, 1, 2].map((p) => el('span', {}, el('span', { class: 'dot', style: `background:transparent;box-shadow:0 0 0 2.5px ${COLORS[p]}` }), `${pname(p)}'s question`)));
}

function renderPanel(panel, w) {
  const asked = [...H.labels.keys()].length;
  const total = ((H.N + 1) * (H.N + 2)) / 2;
  panel.replaceChildren();
  if (w.failed) { panel.append(el('p', {}, 'No cell found. This should not happen; try another fineness.')); return; }
  if (w.ask) {
    const [i, j] = w.ask;
    const o = owner(i, j);
    const prices = roundCents(vertexPrices(i, j, H.N, state.rent), state.rent);
    const free = freeRooms(i, j, H.N);
    if (H.simulate) {
      panel.append(el('div', { class: 'ask' }, el('div', { class: 'to' }, 'Asking'), el('div', { class: 'whom', style: `color:${COLORS[o]}` }, pname(o))),
        el('p', { class: 'stat' }, `${asked} questions so far, out of ${total} points in the triangle.`));
      return;
    }
    if (H.stage === 'pass') {
      panel.append(el('div', { class: 'ask' }, el('div', { class: 'to' }, 'Pass the phone to'), el('div', { class: 'whom', style: `color:${COLORS[o]}` }, pname(o)),
        el('button', { class: 'primary', onclick: () => { H.stage = 'choose'; renderHarmony(); } }, `I'm ${pname(o)}, show me the prices`)),
        el('p', { class: 'stat' }, `${asked} questions so far, out of ${total} points. Other people's answers stay hidden until the end.`));
      return;
    }
    panel.append(el('div', { class: 'ask' }, el('div', { class: 'to' }, `${pname(o)}, at these prices which room would you take?`)),
      el('div', { class: 'choices' }, [0, 1, 2].map((r) => el('button', {
        class: 'choice', style: `--c:${ROOMVAR[r]}`, disabled: free.length && !free.includes(r) ? '' : false,
        onclick: () => { H.labels.set(key(i, j), r); H.stage = 'pass'; renderHarmony(); },
      }, el('span', {}, rname(r)), el('span', { class: 'p money' }, fmt(prices[r]))))),
      ...(free.length > 1 ? [el('p', { class: 'stat' }, 'Two rooms are free, so pick one of those.')] : []));
    return;
  }
  const tri = w.tris[w.done];
  const prop = proposal(H.N, state.rent, tri, hLabel);
  const prices = roundCents(prop.prices, state.rent);
  panel.append(el('div', { class: 'card-h' }, el('h2', {}, 'Harmony found a split'), el('span', { class: 'stat' }, `${asked} questions`)));
  panel.append(el('div', { class: 'person-cards' }, [0, 1, 2].map((p) => el('div', { class: 'pc', style: `--c:${COLORS[p]}` },
    el('div', { class: 'who' }, pname(p), el('span', { class: 'room-name' }, rname(prop.roomOf[p]))),
    el('div', { class: 'price money' }, fmt(prices[prop.roomOf[p]]))))));
  const step = state.rent / H.N;
  panel.append(el('p', { class: 'stat' }, `Each person picked a different room at prices within ${fmt0(step)} of these. A finer triangle narrows that.`));
  const values = normaliseBids(state.bids, state.rent);
  const st = envyStats(envyMatrix(values, prop.roomOf, prices), 0.005);
  if (H.simulate) {
    const broken = brokenAssumptions(H.N, state.rent, values, tri);
    if (broken.length) {
      const b = broken[0];
      panel.append(el('div', { class: 'warn' }, `This cell leans on the free-room rule, and ${pname(b.person)}'s bids break it: offered ${rname(b.forced)} free, they'd rather pay for ${rname(b.honest)}. Su's method assumes nobody does that, so trust the Split tab here.`));
    } else {
      panel.append(el('div', { class: st.envious ? 'warn' : 'ok' }, st.envious ? `Against the bids, the worst envy is ${fmt0(st.worst)}. That's within one step of the mesh; try “Twice as fine”.` : 'Against the bids, nobody would swap.'));
    }
    const a = maxWelfare(values);
    const lp = maximinPrices(values, a, state.rent, { nonneg: true }) || maximinPrices(values, a, state.rent);
    if (lp) {
      const lpP = roundCents(lp.prices, state.rent);
      panel.append(el('p', { class: 'stat' }, 'The bid solver gives: ' + [0, 1, 2].map((p) => `${pname(p)} ${rname(a[p])} ${fmt(lpP[a[p]])}`).join(' · ')));
    }
  }
}

function resetHarmony() { clearTimeout(H.timer); H.labels = new Map(); H.stage = 'pass'; }

// ---------- wiring ----------
function setView(v) {
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  for (const s of ['split', 'harmony', 'how']) $('#view-' + s).hidden = s !== v;
  if (v === 'harmony') renderHarmony(); else clearTimeout(H.timer);
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

$('#sym').addEventListener('input', (e) => { state.sym = e.target.value; update(); });
$('#rent').addEventListener('input', (e) => { state.rent = Math.max(0, +e.target.value || 0); update(); });
$('#nonneg').addEventListener('change', (e) => { state.nonneg = e.target.checked; update(); });
$('#demo').addEventListener('click', () => { state = DEMO(); buildHouse(); resetHarmony(); update(); });
$('#add').addEventListener('click', () => {
  const n = state.rooms.length;
  if (n >= 8) return toast('Eight rooms at most');
  state.rooms.push({ name: `Room ${n + 1}`, area: 10 });
  state.people.push({ name: `Person ${n + 1}` });
  state.bids = state.bids.map((row) => [...row.map((x) => (x * n) / (n + 1)), state.rent / (n + 1)].map((x) => Math.round(x)));
  state.bids.push(new Array(n + 1).fill(Math.round(state.rent / (n + 1))));
  buildHouse(); resetHarmony(); update();
});
$('#remove').addEventListener('click', () => {
  if (state.rooms.length <= 2) return toast('Two rooms at least');
  state.rooms.pop(); state.people.pop(); state.bids.pop();
  state.bids = state.bids.map((row) => row.slice(0, -1));
  buildHouse(); resetHarmony(); update();
});
$('#scaleAll').addEventListener('click', () => {
  const nb = normaliseBids(state.bids, state.rent).map((row) => row.map((x) => Math.round(x * 100) / 100));
  nb.forEach((row) => { const d = Math.round((state.rent - row.reduce((a, b) => a + b, 0)) * 100) / 100; row[row.indexOf(Math.max(...row))] = Math.round((Math.max(...row) + d) * 100) / 100; });
  state.bids = nb; buildBids(); update();
});
$('#fromArea').addEventListener('click', () => {
  const areas = state.rooms.map((r) => +r.area || 0);
  const tot = areas.reduce((a, b) => a + b, 0) || areas.length;
  const row = roundCents(areas.map((a) => (tot === areas.length && !a ? 1 : a) / tot * state.rent), state.rent);
  state.bids = state.people.map(() => row.slice()); buildBids(); update();
});
$('#mesh').addEventListener('input', (e) => { H.N = +e.target.value; $('#meshOut').textContent = H.N; resetHarmony(); renderHarmony(); });
$('#simulate').addEventListener('change', (e) => { H.simulate = e.target.checked; resetHarmony(); renderHarmony(); });
$('#restart').addEventListener('click', () => { resetHarmony(); renderHarmony(); });
$('#refine').addEventListener('click', () => { H.N = Math.min(16, H.N * 2); $('#mesh').value = H.N; $('#meshOut').textContent = H.N; resetHarmony(); renderHarmony(); });
$('#share').addEventListener('click', async () => { save(); try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch { toast('Copy the address bar'); } });
$('#summary').addEventListener('click', async () => {
  const res = solveHouse(state); const b = res.billet;
  const lines = [`Rent split for ${fmt(state.rent)}:`, ...state.people.map((_, i) => `${pname(i)}: ${rname(b.assign[i])}, ${fmt(b.prices[b.assign[i]])}`),
    b.envious ? `${b.envious} would still swap.` : 'Envy-free: at these prices nobody would rather have someone else\'s room.', location.href];
  try { await navigator.clipboard.writeText(lines.join('\n')); toast('Summary copied'); } catch { toast('Clipboard blocked'); }
});
const applyTheme = (t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
try { applyTheme(localStorage.getItem('billet-theme')); } catch {}
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const t = dark ? 'light' : 'dark'; applyTheme(t); try { localStorage.setItem('billet-theme', t); } catch {}
  if (!$('#view-harmony').hidden) renderHarmony();
});

const params = new URLSearchParams(location.search);
if (params.get('demo') === '3') state = DEMO3();
buildHouse();
update();
if (params.get('view')) setView(params.get('view'));
if (params.get('sim')) { H.simulate = true; $('#simulate').checked = true; }
if (params.get('n')) { H.N = +params.get('n'); $('#mesh').value = H.N; $('#meshOut').textContent = H.N; }
if (params.get('view') === 'harmony') renderHarmony();
window.__billet = { state: () => state, H };
