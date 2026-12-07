import { plan, LIMITS } from './job.js';
import { formatLength, formatMoney, formatInput, parseLength, convertLength } from './units.js';
import { encodeState, decodeState } from './share.js';
import { EXAMPLES, EXAMPLE_NAMES } from './examples.js';
import { drawRack } from './rack.js';

const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: fine */ } },
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLS = {
  pieces: [['len', 'Length', 'len'], ['qty', 'How many', 'num'], ['label', 'Label', '']],
  yard: [['len', 'Length', 'len'], ['price', 'Price each', 'num']],
  shed: [['len', 'Length', 'len'], ['qty', 'How many', 'num']],
};
const NOUN = { pieces: 'piece', yard: 'yard length', shed: 'shed board' };
const blank = (kind) => Object.fromEntries(COLS[kind].map(([f]) => [f, '']));

let state = null;
let last = null, lastKeys = new Set(), shownTotal = null, timer = 0;

// ---------- input rows ----------
function renderRows(kind) {
  const body = $('#' + kind);
  body.replaceChildren();
  state[kind].forEach((row, r) => {
    const tr = document.createElement('tr');
    for (const [f, name, cls] of COLS[kind]) {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      const inp = document.createElement('input');
      inp.id = `${kind}-${r}-${f}`;
      inp.name = `${kind}-${f}`;
      inp.value = row[f];
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.dataset.kind = kind; inp.dataset.row = r; inp.dataset.field = f;
      inp.setAttribute('aria-label', `${name}, ${NOUN[kind]} ${r + 1}`);
      if (f === 'qty') { inp.inputMode = 'numeric'; inp.placeholder = '1'; }
      else if (f === 'price') { inp.inputMode = 'decimal'; inp.placeholder = '0.00'; }
      else if (f === 'len') { inp.inputMode = state.unit === 'mm' ? 'decimal' : 'text'; inp.placeholder = state.unit === 'mm' ? 'mm' : 'in'; }
      else { inp.maxLength = 40; inp.placeholder = 'optional'; }
      td.append(inp);
      tr.append(td);
    }
    const td = document.createElement('td');
    const del = h('button', 'del');
    del.type = 'button';
    del.dataset.del = kind; del.dataset.row = r;
    del.setAttribute('aria-label', `Remove ${NOUN[kind]} ${r + 1}`);
    del.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    td.append(del);
    tr.append(td);
    body.append(tr);
  });
  body.parentElement.tHead.hidden = !state[kind].length;
  const add = document.querySelector(`[data-add="${kind}"]`);
  add.disabled = state[kind].length >= LIMITS.rows;
}

function renderAll() {
  for (const k of Object.keys(COLS)) renderRows(k);
  for (const k of ['kerf', 'trim', 'keep', 'cur']) $('#' + k).value = state[k];
  const u = state.unit;
  for (const k of ['kerf', 'trim', 'keep']) $('#' + k).placeholder = u === 'mm' ? 'mm' : 'in';
  document.querySelectorAll('input[name="unit"]').forEach((r) => { r.checked = r.value === u; });
}

// ---------- errors ----------
function showErrors(errors) {
  document.querySelectorAll('.job input[aria-invalid]').forEach((i) => { i.removeAttribute('aria-invalid'); });
  const by = { pieces: [], yard: [], shed: [], saw: [] };
  for (const e of errors) {
    if (!by[e.where]) continue;
    if (e.where === 'saw') {
      $('#' + e.field)?.setAttribute('aria-invalid', 'true');
      by.saw.push(e.msg);
      continue;
    }
    if (e.row >= 0 && e.field) {
      const inp = $(`#${e.where}-${e.row}-${e.field}`);
      if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', `${e.where}-err`); }
      by[e.where].push(`Row ${e.row + 1}: ${e.msg}`);
    } else by[e.where].push(e.msg);
  }
  for (const k of Object.keys(by)) $(`#${k}-err`).textContent = by[k].join(' ');
}

// ---------- result ----------
const checkSvg = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', '16'); s.setAttribute('height', '16');
  s.setAttribute('aria-hidden', 'true'); s.classList.add('mark');
  s.innerHTML = '<rect x="0.75" y="0.75" width="14.5" height="14.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 8.2l2.6 2.6L12 5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  return s;
};

function list(parts) {
  if (parts.length < 2) return parts.join('');
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

function money(r, v) { return formatMoney(v, r.cur); }
function lengthTotal(r, t) {
  if (r.unit === 'mm') return `${(t / 10000).toLocaleString('en-US', { maximumFractionDigits: 2 })} m`;
  const ft = t / 384;
  return `${ft.toLocaleString('en-US', { maximumFractionDigits: 1 })}′`;
}

function view(p) {
  return { ...p, unit: state.unit, cur: state.cur || '$', kerf: p.job.kerf, trim: p.job.trim };
}

function tweenTotal(node, to, fmt) {
  const from = shownTotal;
  shownTotal = to;
  if (from == null || from === to || reduced()) { node.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    if (shownTotal !== to) return;
    const k = Math.min(1, (t - t0) / 400), e = 1 - Math.pow(1 - k, 3);
    node.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderProblem(msg, cls = 'problem') {
  const s = $('#summary');
  s.replaceChildren(h('p', cls, msg));
  $('#rack').replaceChildren();
  $('#after').replaceChildren();
  $('#how-stats').textContent = '';
  const j = $('#jump'); j.hidden = true;
  shownTotal = null; lastKeys = new Set();
}

function render(p, animate) {
  const errs = p.errors || [];
  // A job with nothing in it yet is not a mistake: invite, don't scold.
  if (!p.ok && errs.length && errs.every((e) => e.row === -1 && /^Add /.test(e.msg))) {
    showErrors([]);
    return renderProblem('Add the pieces you need and a length the yard sells. The plan appears here as you type.', 'empty');
  }
  showErrors(errs);
  if (!p.ok) {
    if (p.tooLong && p.tooLong.length) {
      const L = p.tooLong.map((it) => formatLength(it.len, state.unit));
      showErrors(p.tooLong.flatMap((it) => it.rows.map((row) => ({ where: 'pieces', row, field: 'len', msg: 'No board is long enough for this piece.' }))));
      return renderProblem(`No board is long enough for the ${list(L)} piece${L.length > 1 ? 's' : ''}, once trim is taken off. Add a longer length at the yard, or plan to join ${L.length > 1 ? 'them' : 'it'}.`);
    }
    if (p.res && p.res.infeasible) return renderProblem('There aren’t enough boards for all these pieces. Add a length at the yard, or more boards in the shed.');
    const where = (p.errors || []).find((e) => e.where === 'result');
    return renderProblem(where ? where.msg : 'Fix the marked fields to see a plan.');
  }
  const r = view(p);
  const money_ = r.costMode === 'money';
  const singleYard = r.job.stocks.filter((s) => s.kind === 'yard').length === 1;
  const boardsBought = r.buy.reduce((a, b) => a + b.n, 0);
  const lenBought = r.buy.reduce((a, b) => a + b.len * b.n, 0);
  const stockName = (t) => formatLength(t, r.unit, { stock: true });

  // Summary
  const s = $('#summary');
  s.replaceChildren();
  const total = h('p', 'total');
  if (money_) tweenTotal(total, r.cost, (v) => money(r, v));
  else { shownTotal = null; total.textContent = singleYard ? `${boardsBought} board${boardsBought === 1 ? '' : 's'}` : lengthTotal(r, lenBought); }
  const buyParts = r.buy.map((b) => `${b.n} × ${stockName(b.len)}`);
  const shedParts = r.shedUsed.map((b) => (b.n === 1 ? `the ${formatLength(b.len, r.unit)} board` : `${b.n} of the ${formatLength(b.len, r.unit)} boards`));
  let buy = buyParts.length ? `Buy ${list(buyParts)}` : 'Nothing to buy';
  if (shedParts.length) buy += buyParts.length ? `, and use ${list(shedParts)} from the shed.` : `: it all comes out of the shed, using ${list(shedParts)}.`;
  else buy += '.';
  const buyP = h('p', 'buy', buy);

  const proof = h('p', 'proof');
  const boundText = (v) => {
    if (money_) return money(r, v);
    const yl = r.job.stocks.find((st) => st.kind === 'yard');
    return singleYard ? `${Math.round(v / yl.len)} board${Math.round(v / yl.len) === 1 ? '' : 's'}` : `${lengthTotal(r, v)} of board`;
  };
  const costWord = money_ ? 'cost less than' : 'use less than';
  if (r.optimal) {
    proof.append(checkSvg());
    const st = h('strong', null, 'Proven cheapest. ');
    proof.append(st);
    if (r.bound != null && r.bound >= r.cost) proof.append(`No plan can ${costWord} ${boundText(r.bound)}, and this one ${money_ ? 'costs' : 'uses'} exactly that.`);
    else proof.append(`Kerf tried every way to cut these pieces. The fractional bound is ${boundText(r.bound ?? 0)}, which whole boards can’t reach here.`);
  } else if (r.bound != null) {
    const gap = r.cost - r.bound;
    proof.append(h('strong', null, `Within ${boundText(gap)} of the best. `), `No plan can ${costWord} ${boundText(r.bound)}. This one might be that much over, or the bound might be out of reach; Kerf couldn’t settle which in the time it gives itself.`);
  } else {
    proof.append('Kerf couldn’t finish the bound for this job, so it can’t say how close this plan is to the best.');
  }
  s.append(total, buyP, proof);

  // The rack
  const prev = lastKeys;
  lastKeys = drawRack($('#rack'), r, prev, animate);

  // After: numbers, comparison, table
  const after = $('#after');
  after.replaceChildren();
  const nPieces = r.boards.reduce((a, b) => a + b.cuts.length, 0);
  const keep = r.boards.filter((b) => b.keep);
  const keepT = keep.reduce((a, b) => a + b.offcut, 0);
  const wasteT = r.boards.reduce((a, b) => a + b.len - b.cuts.reduce((x, c) => x + c.len, 0), 0) - keepT;
  let tally = `${nPieces} piece${nPieces === 1 ? '' : 's'} from ${r.boards.length} board${r.boards.length === 1 ? '' : 's'}.`;
  if (keep.length) tally += ` ${keep.length === 1 ? 'One offcut is' : `${keep.length} offcuts are`} worth keeping (${formatLength(keepT, r.unit)} in all).`;
  tally += ` ${formatLength(wasteT, r.unit)} goes to waste, trim and sawdust.`;
  after.append(h('p', null, tally));

  if (r.baseline) {
    const b = r.baseline;
    const how = `Buying only ${stockName(b.len)} boards and cutting the longest piece first, as most people do,`;
    const cmp = h('p', 'compare');
    if (b.cost > r.cost) {
      cmp.textContent = money_
        ? `${how} would cost ${money(r, b.cost)} for ${b.n} boards. This plan saves ${money(r, b.cost - r.cost)}.`
        : `${how} would take ${b.n} boards. This plan saves ${singleYard ? `${b.n - boardsBought} board${b.n - boardsBought === 1 ? '' : 's'}` : lengthTotal(r, b.cost - r.cost)}.`;
    } else cmp.textContent = `${how} comes to the same here. The shortcut works for this job.`;
    after.append(cmp);
  }

  const det = h('details');
  det.append(h('summary', null, 'The cut list as a table'));
  const wrap = h('div', 'tablewrap');
  const tbl = h('table', 'cuts');
  const thead = h('thead'), hr = h('tr');
  for (const t of ['Boards', 'Cuts, from the left', 'Offcut']) { const th = h('th', null, t); th.scope = 'col'; hr.append(th); }
  thead.append(hr);
  const tb = h('tbody');
  for (const g of r.groups) {
    const tr = h('tr');
    const th = h('th', null, `${g.count} × ${stockName(g.board.len)}${g.board.kind === 'shed' ? ' (shed)' : ''}`);
    th.scope = 'row';
    tr.append(th, h('td', null, g.board.cuts.map((c) => `${c.label ? c.label + ' ' : ''}${formatLength(c.len, r.unit)}`).join(', ')),
      h('td', null, g.board.offcut ? `${formatLength(g.board.offcut, r.unit)}${g.board.keep ? ', keep' : ''}` : 'none'));
    tb.append(tr);
  }
  tbl.append(thead, tb);
  wrap.append(tbl);
  det.append(wrap);
  after.append(det);

  const methodWords = { exact: 'an exhaustive search', 'lp-round': 'rounding the LP', greedy: 'a greedy fill priced by the LP', ffd: 'first-fit decreasing' };
  const m = r.res.method.replace('+repair', '');
  $('#how-stats').textContent = `This job: the bound took ${r.res.lp.columns} patterns and ${r.res.lp.iters} rounds of column generation. The plan came from ${methodWords[m] || m}${r.res.method.endsWith('+repair') ? ', then re-cutting the most wasteful boards' : ''}. ${Math.max(1, Math.round(r.res.ms))} ms in all.`;

  const j = $('#jump');
  j.hidden = false;
  j.textContent = `See the plan: ${money_ ? money(r, r.cost) : total.textContent} for ${r.boards.length} board${r.boards.length === 1 ? '' : 's'}`;
}

// ---------- run ----------
function run(animate = true) {
  let p;
  try { p = plan(state); } catch (e) { console.warn(e); p = { ok: false, errors: [{ where: 'result', row: -1, msg: 'Something in this job tripped the solver. Try fewer distinct lengths.' }] }; }
  last = p;
  render(p, animate);
  const enc = encodeState(state);
  try { history.replaceState(null, '', '#' + enc); } catch { /* sandboxed */ }
  store.set('kerf:last', enc);
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(() => run(true), 220); };

// ---------- toast ----------
let toastTimer = 0;
function toast(msg, action) {
  const t = $('#toast');
  t.replaceChildren(h('span', null, msg));
  if (action) {
    const b = h('button', null, action.label);
    b.type = 'button';
    b.addEventListener('click', () => { action.run(); t.classList.remove('on'); });
    t.append(b);
  }
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), action ? 6000 : 2400);
}

// ---------- events ----------
function load(st, animate = false) {
  state = clone(st);
  for (const k of Object.keys(COLS)) if (!state[k].length && k !== 'shed') state[k].push(blank(k));
  renderAll();
  run(animate);
}

document.querySelector('.job').addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.kind) { state[t.dataset.kind][+t.dataset.row][t.dataset.field] = t.value; schedule(); }
  else if (['kerf', 'trim', 'keep', 'cur'].includes(t.id)) { state[t.id] = t.value; schedule(); }
});
document.querySelector('.job').addEventListener('change', (e) => {
  const t = e.target;
  if (t.name !== 'unit' || t.value === state.unit) return;
  const from = state.unit, to = t.value;
  const conv = (v) => { const x = parseLength(v, from); return x == null ? v : formatInput(convertLength(x, from, to), to); };
  for (const k of Object.keys(COLS)) state[k].forEach((row) => { row.len = conv(row.len); });
  for (const k of ['kerf', 'trim', 'keep']) state[k] = conv(state[k]);
  state.unit = to;
  renderAll();
  run(true);
});
document.querySelector('.job').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) {
    const kind = add.dataset.add;
    if (state[kind].length >= LIMITS.rows) return;
    state[kind].push(blank(kind));
    renderRows(kind);
    $(`#${kind}-${state[kind].length - 1}-len`).focus();
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    const kind = del.dataset.del, r = +del.dataset.row;
    const removed = state[kind].splice(r, 1)[0];
    renderRows(kind);
    const next = document.querySelector(`[data-del="${kind}"][data-row="${Math.min(r, state[kind].length - 1)}"]`);
    (next || document.querySelector(`[data-add="${kind}"]`)).focus();
    run(true);
    if (removed && Object.values(removed).some((v) => v.trim())) {
      toast(`Removed ${NOUN[kind]} ${r + 1}.`, { label: 'Undo', run: () => { state[kind].splice(r, 0, removed); renderRows(kind); run(true); } });
    }
  }
});

$('#clear').addEventListener('click', () => {
  const before = clone(state);
  load({ unit: state.unit, cur: state.cur, kerf: state.kerf, trim: state.trim, keep: state.keep, pieces: [], yard: [], shed: [] });
  $('#pieces-0-len').focus();
  toast('Started a new job.', { label: 'Undo', run: () => load(before) });
});

const exSel = $('#example');
for (const [k, name] of Object.entries(EXAMPLE_NAMES)) { const o = h('option', null, name); o.value = k; exSel.append(o); }
exSel.addEventListener('change', () => {
  const k = exSel.value;
  if (!k) return;
  const before = clone(state);
  load(EXAMPLES[k], true);
  exSel.value = '';
  toast(`Loaded “${EXAMPLE_NAMES[k]}”.`, { label: 'Undo', run: () => load(before) });
});

$('#share').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); toast('Link copied. It holds the whole job.'); }
  catch { toast('Couldn’t reach the clipboard. Copy the address bar instead.'); }
});
$('#print').addEventListener('click', () => window.print());
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach((d) => { d.dataset.wasOpen = d.open ? '1' : ''; d.open = true; }));
window.addEventListener('afterprint', () => document.querySelectorAll('details').forEach((d) => { d.open = d.dataset.wasOpen === '1'; }));

function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#15191b' : '#e6e9e4'));
}
applyTheme(store.get('kerf:theme'));
$('#theme').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  store.set('kerf:theme', next);
  applyTheme(next);
});

let rw = 0;
new ResizeObserver((entries) => {
  const w = Math.round(entries[0].contentRect.width);
  if (w === rw) return;
  rw = w;
  if (last && last.ok) lastKeys = drawRack($('#rack'), view(last), lastKeys, false);
}).observe($('#rack'));

window.addEventListener('hashchange', () => {
  const st = decodeState(location.hash.slice(1));
  if (st && encodeState(st) !== encodeState(state)) load(st, true);
});

const params = new URLSearchParams(location.search);
const fromHash = location.hash.length > 1 ? decodeState(location.hash.slice(1)) : null;
const ex = params.get('example');
const saved = store.get('kerf:last');
load(fromHash || (ex && EXAMPLES[ex]) || (saved && decodeState(saved)) || EXAMPLES.bookshelf);
