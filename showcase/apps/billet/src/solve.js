import { maxWelfare, hungarianMin } from './hungarian.js';
import { simplex } from './simplex.js';

// Each person's bids are rescaled to sum to the rent, so everyone has the same
// budget of "worth" to spread over the rooms.
export function normaliseBids(bids, rent) {
  return bids.map((row) => {
    const clean = row.map((x) => (Number.isFinite(+x) ? Math.max(0, +x) : 0));
    const s = clean.reduce((a, b) => a + b, 0);
    if (s <= 0) return clean.map(() => rent / row.length);
    return clean.map((x) => (x * rent) / s);
  });
}

// Maximin envy-free prices for a fixed assignment (Gal, Mash, Procaccia & Zick 2016).
export function maximinPrices(values, assign, rent, { nonneg = false } = {}) {
  const n = values.length;
  const vmax = Math.max(rent, ...values.flat().map(Math.abs));
  const M = 2 * n * (rent + vmax) + 1;
  // variables: q_0..q_{n-1} (q_r = p_r + M), s (= t + M)
  const A = [], b = [];
  const row = () => new Array(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const r = row(); r[assign[i]] = 1; r[n] = 1;
    A.push(r); b.push(values[i][assign[i]] + 2 * M);
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const e = row(); e[assign[i]] = 1; e[assign[j]] = -1;
      A.push(e); b.push(values[i][assign[i]] - values[i][assign[j]]);
    }
  }
  const sum = row(); for (let r = 0; r < n; r++) sum[r] = 1;
  A.push(sum); b.push(rent + n * M);
  A.push(sum.map((x) => -x)); b.push(-(rent + n * M));
  if (nonneg) for (let r = 0; r < n; r++) { const e = row(); e[r] = -1; A.push(e); b.push(-M); }
  const c = row(); c[n] = 1;
  const res = simplex(A, b, c);
  if (res.status !== 'optimal') return null;
  const prices = res.x.slice(0, n).map((q) => q - M);
  const drift = rent - prices.reduce((a, x) => a + x, 0);
  for (let r = 0; r < n; r++) prices[r] += drift / n;
  return { prices, minSurplus: res.x[n] - M };
}

// Floor to cents, hand out the leftover cents by largest remainder.
export function roundCents(prices, rent) {
  const total = Math.round(rent * 100);
  const exact = prices.map((p) => p * 100);
  const base = exact.map(Math.floor);
  let left = total - base.reduce((a, x) => a + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length * 4; k++, left--) base[order[k % order.length][1]] += 1;
  for (let k = 0; left < 0 && k < order.length * 4; k++, left++) base[order[order.length - 1 - (k % order.length)][1]] -= 1;
  return base.map((c) => c / 100);
}

// envy[i][j] > 0 means i would rather have j's room at j's price.
export function envyMatrix(values, assign, prices) {
  const n = values.length;
  return values.map((v, i) => {
    const own = v[assign[i]] - prices[assign[i]];
    return Array.from({ length: n }, (_, j) => (v[assign[j]] - prices[assign[j]]) - own);
  });
}

export function envyStats(envy, tol = 1e-6) {
  let worst = 0, envious = 0;
  envy.forEach((row, i) => {
    let any = false;
    row.forEach((e, j) => { if (i !== j) { worst = Math.max(worst, e); if (e > tol) any = true; } });
    if (any) envious++;
  });
  return { worst, envious };
}

// Given fixed prices, the assignment that maximises total surplus.
function bestForPrices(values, prices) {
  return hungarianMin(values.map((row) => row.map((v, r) => -(v - prices[r]))));
}

function describe(values, assign, prices) {
  const envy = envyMatrix(values, assign, prices);
  const surplus = values.map((v, i) => v[assign[i]] - prices[assign[i]]);
  return { assign, prices, envy, surplus, ...envyStats(envy, 0.005), minSurplus: Math.min(...surplus) };
}

export function solveHouse(state) {
  const n = state.rooms.length;
  const rent = +state.rent || 0;
  const values = normaliseBids(state.bids, rent);
  const assign = maxWelfare(values);
  let lp = maximinPrices(values, assign, rent, { nonneg: !!state.nonneg });
  let nonnegFailed = false;
  if (!lp && state.nonneg) { nonnegFailed = true; lp = maximinPrices(values, assign, rent); }
  const exact = lp ? lp.prices : new Array(n).fill(rent / n);
  const prices = roundCents(exact, rent);
  const billet = describe(values, assign, prices);
  billet.exactMinSurplus = lp ? lp.minSurplus : null;
  billet.welfare = assign.reduce((a, r, i) => a + values[i][r], 0);

  const equalP = new Array(n).fill(rent / n);
  const equal = describe(values, bestForPrices(values, equalP), roundCents(equalP, rent));

  const areas = state.rooms.map((r) => Math.max(0, +r.area || 0));
  const totalArea = areas.reduce((a, b) => a + b, 0);
  let byArea = null;
  if (totalArea > 0) {
    const ap = roundCents(areas.map((a) => (a / totalArea) * rent), rent);
    byArea = describe(values, bestForPrices(values, ap), ap);
  }
  return { values, billet, equal, byArea, nonnegFailed, rent };
}
