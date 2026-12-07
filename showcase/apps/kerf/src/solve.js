import { solveLP } from './simplex.js';

// A job, in integer ticks:
//   items:  [{ len, qty }]            piece lengths needed (merged by length)
//   stocks: [{ len, cost, supply }]   supply = Infinity at the yard, a count in the shed
//   kerf, trim                        blade width; length lost at each board end
// Kerf is folded in exactly: a piece counts as len + kerf, a board as
// len − 2·trim + kerf, so n pieces fit iff Σlen + (n − 1)·kerf ≤ len − 2·trim.

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

export function prepare(job) {
  const order = job.items.map((it, i) => i).sort((a, b) => job.items[b].len - job.items[a].len);
  const items = order.map((i) => ({ len: job.items[i].len, qty: job.items[i].qty, w: job.items[i].len + job.kerf, src: i }));
  const stocks = job.stocks.map((s, i) => ({ ...s, W: s.len - 2 * job.trim + job.kerf, src: i }));
  return { items, stocks, kerf: job.kerf, trim: job.trim };
}

// Bounded knapsack, exact: maximise Σ v_i a_i, Σ w_i a_i ≤ cap, 0 ≤ a_i ≤ d_i.
export function knapsack(v, w, d, cap, budget = 400000) {
  const idx = [];
  for (let i = 0; i < v.length; i++) if (v[i] > 1e-12 && d[i] > 0 && w[i] <= cap) idx.push(i);
  idx.sort((a, b) => v[b] / w[b] - v[a] / w[a]);
  const k = idx.length;
  const a = new Int32Array(v.length), best = { val: 0, a: new Int32Array(v.length) };
  let nodes = 0, exact = true;
  const bound = (p, capLeft) => {
    let ub = 0;
    for (let q = p; q < k && capLeft > 0; q++) {
      const i = idx[q], take = Math.min(d[i], capLeft / w[i]);
      ub += take * v[i]; capLeft -= take * w[i];
    }
    return ub;
  };
  const dfs = (p, capLeft, val) => {
    if (val > best.val + 1e-12) { best.val = val; best.a = a.slice(); }
    if (p === k) return;
    if (++nodes > budget) { exact = false; return; }
    if (val + bound(p, capLeft) <= best.val + 1e-12) return;
    const i = idx[p];
    for (let t = Math.min(d[i], Math.floor(capLeft / w[i])); t >= 0; t--) {
      a[i] = t;
      dfs(p + 1, capLeft - t * w[i], val + t * v[i]);
      if (!exact) break;
    }
    a[i] = 0;
  };
  dfs(0, cap, 0);
  return { val: best.val, a: best.a, exact };
}

// Gilmore–Gomory column generation for the LP relaxation, which bounds every plan.
export function lowerBound(P, opts = {}) {
  const { items, stocks } = P, T = items.length;
  const d = items.map((it) => it.qty), w = items.map((it) => it.w);
  const limited = stocks.map((s, i) => i).filter((i) => Number.isFinite(stocks[i].supply));
  const maxCost = Math.max(1, ...stocks.map((s) => s.cost));
  const M = maxCost * 1e4;
  const cols = [], seen = new Set();
  const add = (s, a) => {
    const key = s + ':' + a.join(',');
    if (seen.has(key)) return false;
    seen.add(key); cols.push({ s, a: Array.from(a) });
    return true;
  };
  for (let i = 0; i < T; i++) {
    const a = new Array(T).fill(0); a[i] = 1;
    cols.push({ s: -1, a }); // dummy: keeps the LP feasible; using it means "cannot be cut"
  }
  for (let i = 0; i < T; i++) for (let s = 0; s < stocks.length; s++) {
    if (stocks[s].W < w[i] || stocks[s].supply === 0) continue;
    const a = new Array(T).fill(0); a[i] = Math.min(d[i], Math.floor(stocks[s].W / w[i]));
    add(s, a);
  }
  let lp, converged = false, iters = 0;
  // Dummies for the demand rows and slacks for the shed rows: a feasible start.
  let warm = [...items.map((it, i) => i), ...limited.map((s, k) => -(T + k + 1))];
  const maxIters = opts.maxIters || 400;
  while (iters++ < maxIters) {
    const n = cols.length;
    const c = cols.map((col) => (col.s < 0 ? M : stocks[col.s].cost));
    const A = [], b = [], types = [];
    for (let i = 0; i < T; i++) { A.push(cols.map((col) => col.a[i])); b.push(d[i]); types.push('>='); }
    for (const s of limited) { A.push(cols.map((col) => (col.s === s ? 1 : 0))); b.push(stocks[s].supply); types.push('<='); }
    lp = solveLP(c, A, b, types, warm);
    if (lp.status !== 'optimal') return { ok: false, reason: lp.status };
    warm = lp.basis;
    const y = Array.from(lp.y.slice(0, T));
    let added = 0, exactPricing = true;
    for (let s = 0; s < stocks.length; s++) {
      if (stocks[s].supply === 0) continue;
      const li = limited.indexOf(s);
      const z = li >= 0 ? lp.y[T + li] : 0;
      const kp = knapsack(y, w, d, stocks[s].W);
      if (!kp.exact) exactPricing = false;
      const rc = stocks[s].cost - kp.val - z;
      if (rc < -1e-7 * Math.max(1, stocks[s].cost) && add(s, kp.a)) added++;
    }
    if (!added) { converged = exactPricing; break; }
    if (n === cols.length) break;
  }
  const x = Array.from(lp.x);
  const dummy = cols.reduce((acc, col, j) => acc + (col.s < 0 ? x[j] : 0), 0);
  const unreachable = cols.map((col, j) => (col.s < 0 && x[j] > 1e-7 ? col.a.indexOf(1) : -1)).filter((i) => i >= 0);
  const positive = stocks.map((s) => s.cost).filter((c) => c > 0);
  const g = positive.length ? positive.reduce(gcd) : 1;
  const value = lp.obj;
  const bound = dummy > 1e-7 || !converged ? null : g * Math.ceil(value / g - 1e-6);
  return { ok: true, value, bound, converged, cols, x, y: Array.from(lp.y), unreachable, iters };
}

const better = (a, b) => !b || a.cost < b.cost || (a.cost === b.cost && (a.len < b.len || (a.len === b.len && a.n < b.n)));

// Memoised exact search over remaining demand. The longest remaining piece is in
// some board, and that board may as well be full (nothing else that is still
// wanted fits in it), so only those patterns are tried.
export function exactPlan(P, demand, supply, budget = { states: 60000, work: 2e6 }) {
  const { items, stocks } = P, T = items.length, S = stocks.length;
  const w = items.map((it) => it.w);
  const lim = stocks.map((s, i) => i).filter((i) => Number.isFinite(supply[i]));
  const memo = new Map();
  let work = 0;
  const OVER = {};
  const f = (d, used) => {
    let anchor = -1;
    for (let i = 0; i < T; i++) if (d[i] > 0) { anchor = i; break; }
    if (anchor < 0) return { cost: 0, len: 0, n: 0, s: -1, p: null };
    const key = d.join(',') + '|' + lim.map((i) => used[i]).join(',');
    const hit = memo.get(key);
    if (hit) return hit;
    if (memo.size >= budget.states) throw OVER;
    let best = null;
    for (let s = 0; s < S; s++) {
      const st = stocks[s];
      if (used[s] >= supply[s] || st.W < w[anchor]) continue;
      const p = new Array(T).fill(0);
      const pats = [];
      const gen = (i, cap) => {
        if (++work > budget.work || ((work & 1023) === 0 && budget.deadline && now() > budget.deadline)) throw OVER;
        if (i === T) {
          if (p[anchor] < 1) return;
          for (let j = anchor; j < T; j++) if (p[j] < d[j] && w[j] <= cap) return;
          pats.push(p.slice());
          return;
        }
        if (i < anchor) { gen(i + 1, cap); return; }
        const max = Math.min(d[i], Math.floor(cap / w[i]));
        const min = i === anchor ? 1 : 0;
        for (let t = max; t >= min; t--) { p[i] = t; gen(i + 1, cap - t * w[i]); }
        p[i] = 0;
      };
      gen(0, st.W);
      for (const pat of pats) {
        const nd = d.map((x, i) => x - pat[i]);
        used[s]++;
        const sub = f(nd, used);
        used[s]--;
        const cand = { cost: sub.cost + st.cost, len: sub.len + st.len, n: sub.n + 1, s, p: pat };
        if (better(cand, best)) best = cand;
      }
    }
    if (!best) best = { cost: Infinity, len: Infinity, n: Infinity, s: -1, p: null };
    memo.set(key, best);
    return best;
  };
  try {
    const used = new Array(S).fill(0);
    const root = f(demand.slice(), used);
    if (!Number.isFinite(root.cost)) return { ok: true, feasible: false, states: memo.size };
    const boards = [];
    const d = demand.slice();
    let node = root;
    while (node.p) {
      boards.push({ s: node.s, a: node.p });
      used[node.s]++;
      for (let i = 0; i < T; i++) d[i] -= node.p[i];
      node = f(d, used);
    }
    return { ok: true, feasible: true, boards, states: memo.size };
  } catch (e) {
    if (e === OVER) return { ok: false, states: memo.size };
    throw e;
  }
}

const sumW = (P, a) => a.reduce((acc, x, i) => acc + x * P.items[i].w, 0);
export function planCost(P, boards) {
  let cost = 0, len = 0;
  for (const b of boards) { cost += P.stocks[b.s].cost; len += P.stocks[b.s].len; }
  return { cost, len, n: boards.length };
}

// Put each board on the cheapest stock its pieces fit, shed first.
function downsize(P, boards, supply) {
  const used = new Array(P.stocks.length).fill(0);
  const order = boards.map((b, i) => i).sort((a, b) => sumW(P, boards[b].a) - sumW(P, boards[a].a));
  const out = boards.map((b) => ({ s: b.s, a: b.a }));
  for (const bi of order) {
    const need = sumW(P, out[bi].a);
    let best = -1;
    for (let s = 0; s < P.stocks.length; s++) {
      const st = P.stocks[s];
      if (st.W < need || used[s] >= supply[s]) continue;
      if (best < 0 || st.cost < P.stocks[best].cost || (st.cost === P.stocks[best].cost && st.len < P.stocks[best].len)) best = s;
    }
    if (best < 0) return null;
    out[bi].s = best;
    used[best]++;
  }
  return out;
}

// First-fit decreasing. allowed: stock indices a new board may be opened from.
export function ffd(P, demand, supply, allowed) {
  const T = P.items.length, boards = [], used = new Array(P.stocks.length).fill(0);
  for (let i = 0; i < T; i++) {
    for (let q = 0; q < demand[i]; q++) {
      const w = P.items[i].w;
      let placed = false;
      for (const b of boards) if (b.cap >= w) { b.a[i]++; b.cap -= w; placed = true; break; }
      if (placed) continue;
      let best = -1;
      for (const s of allowed) {
        const st = P.stocks[s];
        if (st.W < w || used[s] >= supply[s]) continue;
        if (best < 0 || (supply[s] !== Infinity && supply[best] === Infinity) ||
            (Number.isFinite(supply[s]) === Number.isFinite(supply[best]) && st.W > P.stocks[best].W)) best = s;
      }
      if (best < 0) return null;
      used[best]++;
      const a = new Array(T).fill(0); a[i] = 1;
      boards.push({ s: best, a, cap: P.stocks[best].W - w });
    }
  }
  return boards.map((b) => ({ s: b.s, a: b.a }));
}

// Greedy with LP duals as piece values: each step buys the board whose best
// pattern is worth the most per unit of cost.
function dualGreedy(P, demand, supply, y) {
  const T = P.items.length, r = demand.slice(), used = new Array(P.stocks.length).fill(0), boards = [];
  const v = P.items.map((it, i) => Math.max(y[i] || 0, 0) + 1e-6 * it.w);
  while (r.some((x) => x > 0)) {
    let pick = null;
    for (let s = 0; s < P.stocks.length; s++) {
      const st = P.stocks[s];
      if (used[s] >= supply[s]) continue;
      const kp = knapsack(v, P.items.map((it) => it.w), r, st.W, 50000);
      if (kp.val <= 0) continue;
      const score = st.cost > 0 ? kp.val / st.cost : Infinity;
      if (!pick || score > pick.score || (score === pick.score && kp.val > pick.val)) pick = { s, a: Array.from(kp.a), score, val: kp.val };
    }
    if (!pick) return null;
    used[pick.s]++;
    for (let i = 0; i < T; i++) r[i] -= pick.a[i];
    boards.push({ s: pick.s, a: pick.a });
  }
  return boards;
}

function totalPieces(d) { return d.reduce((a, b) => a + b, 0); }

export function solve(job, opts = {}) {
  const t0 = now();
  const P = prepare(job);
  const T = P.items.length;
  const demand = P.items.map((it) => it.qty);
  const supply = P.stocks.map((s) => s.supply);
  const out = { P, method: null, optimal: false };

  const lb = lowerBound(P);
  if (!lb.ok) return { ...out, error: 'lp', ms: now() - t0 };
  out.lp = { value: lb.value, bound: lb.bound, converged: lb.converged, columns: lb.cols.length, iters: lb.iters };
  if (lb.unreachable.length) {
    out.infeasible = lb.unreachable.map((i) => P.items[i].src);
    return { ...out, ms: now() - t0 };
  }

  const candidates = [];
  const offer = (boards, method) => {
    if (!boards) return;
    candidates.push({ boards, method });
    const small = method === 'exact' ? null : downsize(P, boards, supply);
    if (small) candidates.push({ boards: small, method });
  };

  // LP rounding: copies of each pattern (rounded down, or to nearest), surplus
  // pieces dropped, then the remainder finished exactly or greedily.
  for (const round of [(v) => Math.floor(v + 1e-9), (v) => Math.round(v), (v) => Math.ceil(v - 0.25)]) {
    const boards = [];
    const usedS = new Array(P.stocks.length).fill(0);
    lb.cols.forEach((col, j) => {
      if (col.s < 0) return;
      for (let k = 0; k < round(lb.x[j]) && usedS[col.s] < supply[col.s]; k++) { boards.push({ s: col.s, a: col.a.slice() }); usedS[col.s]++; }
    });
    const r = demand.slice();
    for (const b of boards) for (let i = 0; i < T; i++) {
      const take = Math.min(b.a[i], Math.max(r[i], 0));
      b.a[i] = take; r[i] -= take;
    }
    const kept = boards.filter((b) => b.a.some((x) => x > 0));
    usedS.fill(0);
    for (const b of kept) usedS[b.s]++;
    const left = supply.map((u, s) => u - usedS[s]);
    const rex = exactPlan(P, r, left, { states: 20000, work: 4e5, deadline: now() + 30 });
    if (rex.ok && rex.feasible) offer(kept.concat(rex.boards), 'lp-round');
    else { const g = dualGreedy(P, r, left, lb.y); if (g) offer(kept.concat(g), 'lp-round'); }
  }
  {
    offer(dualGreedy(P, demand, supply, lb.y), 'greedy');
    offer(ffd(P, demand, supply, P.stocks.map((s, i) => i)), 'ffd');
  }

  let best = null;
  for (const c of candidates) { c.score = planCost(P, c.boards); if (!best || better(c.score, best.score)) best = c; }
  const atBound = () => best && lb.bound != null && best.score.cost <= lb.bound;

  // Not at the bound: search exactly, within a time budget.
  if (!atBound() && totalPieces(demand) <= (opts.exactPieces ?? 400)) {
    const ex = exactPlan(P, demand, supply, { states: 60000, work: 3e6, deadline: t0 + (opts.exactMs ?? 160), ...(opts.budget || {}) });
    if (ex.ok) {
      if (!ex.feasible) return { ...out, infeasible: [], ms: now() - t0 };
      best = { boards: ex.boards, score: planCost(P, ex.boards), method: 'exact' };
    }
  }
  if (!best) return { ...out, infeasible: [], ms: now() - t0 };

  // Repair: free the pieces of the most wasteful boards and re-cut them exactly.
  if (best.method !== 'exact' && lb.bound != null && best.score.cost > lb.bound) {
    const deadline = t0 + (opts.repairMs ?? 300);
    let seed = 12345;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const tryFree = (take) => {
      const rest = best.boards.filter((b, i) => !take.has(i));
      const d = new Array(T).fill(0);
      for (const i of take) best.boards[i].a.forEach((x, t) => { d[t] += x; });
      const usedS = new Array(P.stocks.length).fill(0);
      for (const b of rest) usedS[b.s]++;
      const left = supply.map((u, s) => u - usedS[s]);
      const rex = exactPlan(P, d, left, { states: 8000, work: 2e5, deadline });
      if (!rex.ok || !rex.feasible) return false;
      const boards = rest.concat(rex.boards);
      const score = planCost(P, boards);
      if (!better(score, best.score)) return false;
      best = { boards, score, method: best.method.replace(/\+repair$/, '') + '+repair' };
      return true;
    };
    while (now() < deadline && best.score.cost > lb.bound) {
      const waste = (b) => (P.stocks[b.s].W - sumW(P, b.a)) / P.stocks[b.s].W;
      const order = best.boards.map((b, i) => i).sort((a, b) => waste(best.boards[b]) - waste(best.boards[a]));
      let improved = false;
      // The most wasteful boards together, then the worst board with random partners.
      for (let k = 2; !improved && k <= Math.min(8, order.length) && now() < deadline; k++) improved = tryFree(new Set(order.slice(0, k)));
      for (let tries = 0; !improved && tries < 60 && now() < deadline; tries++) {
        const take = new Set([order[0]]);
        const k = 3 + Math.floor(rand() * 4);
        while (take.size < Math.min(k, order.length)) take.add(order[Math.floor(rand() * order.length)]);
        improved = tryFree(take);
      }
      if (!improved) break;
    }
  }

  out.boards = best.boards;
  out.cost = best.score.cost;
  out.len = best.score.len;
  out.method = best.method;
  out.optimal = best.method === 'exact' || (lb.converged && lb.bound != null && best.score.cost <= lb.bound);
  out.ms = now() - t0;
  return out;
}

// The way most people do it by hand: pick one length from the yard and first-fit.
export function baseline(job) {
  const P = prepare(job);
  const demand = P.items.map((it) => it.qty);
  const supply = P.stocks.map((s) => s.supply);
  let best = null;
  P.stocks.forEach((st, s) => {
    if (Number.isFinite(st.supply)) return;
    const boards = ffd(P, demand, supply, [s]);
    if (!boards) return;
    const sc = planCost(P, boards);
    if (!best || better(sc, best.score)) best = { boards, score: sc, s };
  });
  return best;
}

// Lay out a board in cutting order: longest piece first from the left.
export function layout(P, board) {
  const st = P.stocks[board.s];
  const pieces = [];
  board.a.forEach((x, i) => { for (let q = 0; q < x; q++) pieces.push(i); });
  let x = P.trim;
  const cuts = pieces.map((i) => {
    const seg = { item: i, at: x, len: P.items[i].len };
    x += P.items[i].len + P.kerf;
    return seg;
  });
  const end = cuts.length ? cuts[cuts.length - 1].at + cuts[cuts.length - 1].len : P.trim;
  const rest = st.len - P.trim - end;
  const offcut = rest > P.kerf ? rest - P.kerf : 0;
  return { stock: board.s, len: st.len, cuts, offcut, offcutAt: offcut ? end + P.kerf : null };
}
