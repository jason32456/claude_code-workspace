import { parseLength, parseCount, parsePrice } from './units.js';
import { solve, baseline, layout } from './solve.js';

export const LIMITS = { rows: 40, pieces: 5000 };

// UI state (strings as typed) → a job in integer ticks, plus errors keyed to fields.
export function buildJob(state) {
  const u = state.unit, errors = [];
  const err = (where, row, field, msg) => errors.push({ where, row, field, msg });
  const kerf = state.kerf.trim() === '' ? 0 : parseLength(state.kerf, u);
  if (kerf == null) err('saw', 0, 'kerf', 'Kerf should be a length, like 3 or 1/8.');
  const trim = state.trim.trim() === '' ? 0 : parseLength(state.trim, u);
  if (trim == null) err('saw', 0, 'trim', 'Trim should be a length, or leave it empty for none.');
  const keep = state.keep.trim() === '' ? 0 : parseLength(state.keep, u);
  if (keep == null) err('saw', 0, 'keep', 'Keep should be a length, or leave it empty to keep nothing.');

  const byLen = new Map();
  let total = 0;
  state.pieces.forEach((p, r) => {
    if (!p.len.trim() && !p.qty.trim()) return;
    const len = parseLength(p.len, u);
    const qty = p.qty.trim() === '' ? 1 : parseCount(p.qty);
    if (len == null || len <= 0) return err('pieces', r, 'len', 'Type a length, like ' + (u === 'mm' ? '720 or 1.2m.' : '23 1/2 or 2′ 6.'));
    if (qty == null) return err('pieces', r, 'qty', 'Quantity should be a whole number.');
    if (qty === 0) return;
    total += qty;
    if (!byLen.has(len)) byLen.set(len, { len, qty: 0, labels: [], rows: [] });
    const it = byLen.get(len);
    it.qty += qty; it.rows.push(r);
    it.labels.push({ label: p.label.trim(), qty });
  });
  if (total > LIMITS.pieces) err('pieces', -1, null, `That is ${total.toLocaleString('en-US')} pieces. Kerf plans up to ${LIMITS.pieces.toLocaleString('en-US')} at a time.`);

  const priced = state.yard.filter((y) => y.len.trim() && y.price.trim()).length;
  const costMode = priced ? 'money' : 'length';
  const stocks = [];
  state.yard.forEach((y, r) => {
    if (!y.len.trim() && !y.price.trim()) return;
    const len = parseLength(y.len, u);
    if (len == null || len <= 0) return err('yard', r, 'len', 'Type the board length the yard sells.');
    const price = parsePrice(y.price);
    if (Number.isNaN(price)) return err('yard', r, 'price', 'Price should be a number, like 12.40.');
    if (costMode === 'money' && price == null) return err('yard', r, 'price', 'Add a price, or clear every price to save length instead.');
    stocks.push({ len, cost: costMode === 'money' ? price : len, supply: Infinity, kind: 'yard', row: r });
  });
  state.shed.forEach((s, r) => {
    if (!s.len.trim() && !s.qty.trim()) return;
    const len = parseLength(s.len, u);
    if (len == null || len <= 0) return err('shed', r, 'len', 'Type the length of the board you have.');
    const qty = s.qty.trim() === '' ? 1 : parseCount(s.qty);
    if (qty == null) return err('shed', r, 'qty', 'How many: a whole number.');
    if (qty === 0) return;
    stocks.push({ len, cost: 0, supply: qty, kind: 'shed', row: r });
  });
  const items = [...byLen.values()];
  if (!items.length) err('pieces', -1, null, 'Add the pieces you need to cut.');
  if (!stocks.length) err('yard', -1, null, 'Add a board length the yard sells, or one you already have.');
  if (stocks.length && kerf != null && trim != null) {
    stocks.forEach((s) => {
      if (s.len - 2 * trim <= 0) err(s.kind, s.row, 'len', 'The trim at both ends uses up this whole board.');
    });
  }
  return { job: { items, stocks, kerf: kerf ?? 0, trim: trim ?? 0 }, keep: keep ?? 0, costMode, errors };
}

// Solve and turn the result into boards with labels, grouped when identical.
export function plan(state, opts) {
  const built = buildJob(state);
  if (built.errors.length) return { ...built, ok: false };
  const { job } = built;
  const res = solve(job, opts);
  if (res.error) return { ...built, ok: false, errors: [{ where: 'result', row: -1, msg: 'The solver could not finish this one. Try fewer distinct lengths.' }] };
  if (res.infeasible) {
    const tooLong = res.infeasible.map((i) => job.items[i]);
    return { ...built, ok: false, res, tooLong };
  }
  const P = res.P;
  const queues = P.items.map((it) => {
    const q = [];
    for (const l of job.items[it.src].labels) for (let k = 0; k < l.qty; k++) q.push(l.label);
    return q;
  });
  const boards = res.boards.map((b) => {
    const lay = layout(P, b);
    lay.cuts.forEach((c) => { c.label = queues[c.item].shift() || ''; });
    lay.kind = P.stocks[b.s].kind;
    lay.cost = P.stocks[b.s].cost;
    lay.keep = lay.offcut > 0 && built.keep > 0 && lay.offcut >= built.keep;
    return lay;
  });
  // Shed boards first, then longest stock, then fullest.
  boards.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'shed' ? -1 : 1) || b.len - a.len || a.offcut - b.offcut);
  const groups = [];
  const keyOf = (b) => `${b.stock}|${b.cuts.map((c) => c.len + ':' + c.label).join(',')}`;
  for (const b of boards) {
    const k = keyOf(b), g = groups.find((x) => x.key === k);
    if (g) g.count++; else groups.push({ key: k, count: 1, board: b });
  }
  const buy = new Map(), shed = new Map();
  for (const b of boards) {
    const m = b.kind === 'shed' ? shed : buy;
    const e = m.get(b.len) || { n: 0, cost: 0 };
    e.n++; e.cost += b.cost;
    m.set(b.len, e);
  }
  const base = baseline(job);
  return {
    ...built, ok: true, res, boards, groups,
    buy: [...buy].sort((a, b) => b[0] - a[0]).map(([len, e]) => ({ len, ...e })),
    shedUsed: [...shed].sort((a, b) => b[0] - a[0]).map(([len, e]) => ({ len, n: e.n })),
    cost: res.cost, bound: res.lp.bound, lpValue: res.lp.value, optimal: res.optimal,
    baseline: base ? { cost: base.score.cost, n: base.score.n, len: P.stocks[base.s].len } : null,
  };
}
